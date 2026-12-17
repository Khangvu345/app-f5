package com.example.backend.gift;

import static com.example.backend.gift.GiftDtos.*;

import java.math.BigDecimal;
import java.net.URI;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;

import com.example.backend.common.ApiException;
import com.example.backend.gift.GiftRepository.ExpenseIdempotencyRecord;
import com.example.backend.user.UserService;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mobile-cloud")
public class GiftService {

    private static final BigDecimal MAX_AMOUNT = new BigDecimal("9999999999999999.99");
    private static final Map<GiftStatus, EnumSet<GiftStatus>> ALLOWED_TRANSITIONS = Map.of(
            GiftStatus.IDEA, EnumSet.of(GiftStatus.CONSIDERING, GiftStatus.SELECTED, GiftStatus.CANCELLED),
            GiftStatus.CONSIDERING, EnumSet.of(GiftStatus.IDEA, GiftStatus.SELECTED, GiftStatus.CANCELLED),
            GiftStatus.SELECTED, EnumSet.of(GiftStatus.CONSIDERING, GiftStatus.PURCHASED, GiftStatus.CANCELLED),
            GiftStatus.PURCHASED, EnumSet.of(GiftStatus.GIVEN, GiftStatus.RETURNED, GiftStatus.CANCELLED),
            GiftStatus.GIVEN, EnumSet.of(GiftStatus.RETURNED),
            GiftStatus.RETURNED, EnumSet.noneOf(GiftStatus.class),
            GiftStatus.CANCELLED, EnumSet.noneOf(GiftStatus.class));

    private final GiftRepository gifts;
    private final UserService users;

    public GiftService(GiftRepository gifts, UserService users) {
        this.gifts = gifts;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public GiftPageResponse list(
            long userId, String recipientId, String occurrenceId, GiftStatus status, GiftSource source,
            int page, int size) {
        users.assertActive(userId);
        validatePage(page, size);
        MapSqlParameterSource params = new MapSqlParameterSource().addValue("userId", userId);
        StringBuilder filters = new StringBuilder();
        if (recipientId != null) {
            long parsedRecipientId = parseId(recipientId, "người nhận");
            requireRecipient(userId, parsedRecipientId);
            filters.append(" AND g.recipient_id = :recipientId");
            params.addValue("recipientId", parsedRecipientId);
        }
        if (occurrenceId != null) {
            long parsedOccurrenceId = parseId(occurrenceId, "lần diễn ra");
            requireOccurrence(userId, parsedOccurrenceId);
            filters.append(" AND g.occurrence_id = :occurrenceId");
            params.addValue("occurrenceId", parsedOccurrenceId);
        }
        if (status != null) {
            filters.append(" AND g.status = :status");
            params.addValue("status", status.name());
        }
        if (source != null) {
            filters.append(" AND g.source = :source");
            params.addValue("source", source.name());
        }
        List<GiftResponse> items = gifts.findGifts(userId, filters.toString(), params, page, size);
        long total = gifts.countGifts(filters.toString(), params);
        return new GiftPageResponse(items, page, size, total);
    }

    @Transactional
    public GiftResponse create(long userId, GiftCreateRequest request) {
        users.assertActive(userId);
        long recipientId = parseId(request.recipientId(), "người nhận");
        requireRecipient(userId, recipientId);
        Long occurrenceId = optionalId(request.occurrenceId(), "lần diễn ra");
        if (occurrenceId != null) {
            requireOccurrence(userId, occurrenceId);
        }
        Long suggestionId = optionalId(request.suggestionId(), "gợi ý");
        if (suggestionId != null) {
            if (!gifts.suggestionExists(userId, suggestionId)) {
                throw notFound();
            }
        }
        validateAmount(request.estimatedAmount(), "Giá dự kiến");
        validateUrl(request.productUrl());
        long id = gifts.insertGift(userId, request, recipientId, occurrenceId, suggestionId);
        return findGift(userId, id);
    }

    @Transactional(readOnly = true)
    public GiftResponse get(long userId, long giftId) {
        users.assertActive(userId);
        return findGift(userId, giftId);
    }

    @Transactional
    public GiftResponse update(long userId, long giftId, GiftUpdateRequest request) {
        users.assertActive(userId);
        GiftResponse current = findGiftForUpdate(userId, giftId);
        if (isEmpty(request)) {
            return current;
        }
        validateAmount(request.estimatedAmount(), "Giá dự kiến");
        validateUrl(request.productUrl());
        GiftResponse updated = new GiftResponse(
                current.id(),
                current.recipientId(),
                current.occurrenceId(),
                current.suggestionId(),
                request.name() == null ? current.name() : request.name().trim(),
                request.category() == null ? current.category() : trimToNull(request.category()),
                current.source(),
                current.status(),
                current.statusChangedAt(),
                current.canonicalKey(),
                request.productUrl() == null ? current.productUrl() : trimToNull(request.productUrl()),
                request.imageUrl() == null ? current.imageUrl() : trimToNull(request.imageUrl()),
                request.estimatedAmount() == null ? current.estimatedAmount() : request.estimatedAmount(),
                request.purchasedOn() == null ? current.purchasedOn() : request.purchasedOn(),
                request.givenOn() == null ? current.givenOn() : request.givenOn(),
                current.followUpPromptedAt(),
                current.followUpDismissedAt(),
                request.note() == null ? current.note() : request.note(),
                request.reaction() == null ? current.reaction() : request.reaction(),
                current.actualSpendByCurrency(),
                current.version() + 1,
                current.createdAt(),
                current.updatedAt());
        gifts.updateGift(userId, giftId, updated);
        return findGift(userId, giftId);
    }

    @Transactional
    public GiftResponse updateStatus(long userId, long giftId, GiftStatusUpdateRequest request) {
        users.assertActive(userId);
        GiftResponse current = findGiftForUpdate(userId, giftId);
        if (current.status() == request.toStatus()) {
            return current;
        }
        if (!ALLOWED_TRANSITIONS.get(current.status()).contains(request.toStatus())) {
            throw ApiException.conflict("INVALID_GIFT_STATUS_TRANSITION",
                    "Không thể chuyển trạng thái quà theo bước này.");
        }
        if (request.toStatus() == GiftStatus.PURCHASED && request.purchasedOn() == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "PURCHASE_DATE_REQUIRED",
                    "Vui lòng nhập ngày mua khi chuyển sang đã mua.");
        }
        gifts.updateGiftStatus(userId, giftId, request);
        return findGift(userId, giftId);
    }

    @Transactional
    public void delete(long userId, long giftId) {
        users.assertActive(userId);
        findGiftForUpdate(userId, giftId);
        gifts.softDeleteGift(userId, giftId);
    }

    @Transactional(readOnly = true)
    public DuplicateCheckResponse checkDuplicate(long userId, String recipientId, String name, String category) {
        users.assertActive(userId);
        long parsedRecipientId = parseId(recipientId, "người nhận");
        requireRecipient(userId, parsedRecipientId);
        List<DuplicateMatchResponse> matches = gifts.findDuplicateGifts(
                userId, parsedRecipientId, name.trim(), trimToNull(category));
        return new DuplicateCheckResponse(!matches.isEmpty(), matches);
    }

    @Transactional(readOnly = true)
    public ExpensePageResponse listExpenses(long userId, long giftId, int page, int size) {
        users.assertActive(userId);
        validatePage(page, size);
        findGift(userId, giftId);
        List<ExpenseResponse> items = gifts.findExpenses(userId, giftId, page, size);
        long total = gifts.countExpenses(userId, giftId);
        return new ExpensePageResponse(items, page, size, total);
    }

    @Transactional
    public ExpenseResponse createExpense(
            long userId, long giftId, String idempotencyKey, ExpenseCreateRequest request) {
        users.assertActive(userId);
        GiftResponse gift = findGiftForUpdate(userId, giftId);
        String key = idempotencyKey.trim();
        if (key.isEmpty() || key.length() > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_IDEMPOTENCY_KEY",
                    "Khóa chống ghi trùng không hợp lệ.");
        }
        String currency = request.currency() == null ? "VND" : request.currency();
        validateAmount(request.amount(), "Số tiền");
        Long requestedOccurrence = optionalId(request.occurrenceId(), "lần diễn ra");
        Long occurrenceId = requestedOccurrence == null
                ? parseNullableId(gift.occurrenceId())
                : requestedOccurrence;
        if (occurrenceId != null) {
            requireOccurrence(userId, occurrenceId);
        }
        if (requestedOccurrence != null && gift.occurrenceId() != null
                && requestedOccurrence.longValue() != parseId(gift.occurrenceId(), "lần diễn ra")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "OCCURRENCE_MISMATCH",
                    "Khoản chi phải thuộc cùng lần diễn ra với món quà.");
        }
        ExpenseIdempotencyRecord existing = gifts.findExpenseByIdempotencyKey(userId, key).orElse(null);
        if (existing != null) {
            return replayOrReject(existing, giftId, occurrenceId, request, currency);
        }

        Long expenseId = gifts.insertExpense(userId, giftId, occurrenceId, key, request, currency);
        if (expenseId == null) {
            ExpenseIdempotencyRecord concurrent = gifts.findExpenseByIdempotencyKey(userId, key).orElse(null);
            if (concurrent == null) {
                throw new IllegalStateException("Idempotency key conflict completed without a matching expense.");
            }
            return replayOrReject(concurrent, giftId, occurrenceId, request, currency);
        }
        return gifts.findExpense(userId, giftId, expenseId, false).orElseThrow(GiftService::notFound);
    }

    @Transactional(readOnly = true)
    public ExpenseResponse getExpense(long userId, long giftId, long expenseId) {
        users.assertActive(userId);
        findGift(userId, giftId);
        return gifts.findExpense(userId, giftId, expenseId, false).orElseThrow(GiftService::notFound);
    }

    @Transactional
    public ExpenseResponse updateExpense(
            long userId, long giftId, long expenseId, ExpenseUpdateRequest request) {
        users.assertActive(userId);
        ExpenseResponse current = gifts.findExpense(userId, giftId, expenseId, true)
                .orElseThrow(GiftService::notFound);
        if (request.amount() == null && request.occurredAt() == null && request.description() == null
                && request.isCountedInActualSpend() == null) {
            return current;
        }
        validateAmount(request.amount(), "Số tiền");
        ExpenseResponse updated = new ExpenseResponse(
                current.id(),
                current.giftId(),
                current.occurrenceId(),
                current.expenseType(),
                request.amount() == null ? current.amount() : request.amount(),
                current.currency(),
                request.occurredAt() == null ? current.occurredAt() : request.occurredAt(),
                request.description() == null ? current.description() : request.description(),
                request.isCountedInActualSpend() == null
                        ? current.isCountedInActualSpend() : request.isCountedInActualSpend(),
                current.createdAt(),
                current.updatedAt());
        gifts.updateExpense(userId, giftId, expenseId, updated);
        return gifts.findExpense(userId, giftId, expenseId, false).orElseThrow(GiftService::notFound);
    }

    @Transactional
    public void deleteExpense(long userId, long giftId, long expenseId) {
        users.assertActive(userId);
        gifts.findExpense(userId, giftId, expenseId, true).orElseThrow(GiftService::notFound);
        gifts.softDeleteExpense(userId, giftId, expenseId);
    }

    private ExpenseResponse replayOrReject(
            ExpenseIdempotencyRecord existing, long giftId, Long occurrenceId,
            ExpenseCreateRequest request, String currency) {
        ExpenseResponse expense = existing.expense();
        boolean matches = !existing.deleted()
                && expense.giftId().equals(Long.toString(giftId))
                && equalsNullable(expense.occurrenceId(), occurrenceId == null ? null : occurrenceId.toString())
                && expense.expenseType() == request.expenseType()
                && expense.amount().compareTo(request.amount()) == 0
                && expense.currency().equals(currency)
                && expense.occurredAt().equals(request.occurredAt())
                && equalsNullable(expense.description(), request.description())
                && expense.isCountedInActualSpend()
                        == (request.isCountedInActualSpend() == null || request.isCountedInActualSpend());
        if (!matches) {
            throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED",
                    "Khóa chống ghi trùng đã được dùng cho một yêu cầu khác.");
        }
        return expense;
    }

    private GiftResponse findGift(long userId, long giftId) {
        return gifts.findGift(userId, giftId, false).orElseThrow(GiftService::notFound);
    }

    private GiftResponse findGiftForUpdate(long userId, long giftId) {
        return gifts.findGift(userId, giftId, true).orElseThrow(GiftService::notFound);
    }

    private void requireRecipient(long userId, long recipientId) {
        if (!gifts.recipientExists(userId, recipientId)) {
            throw notFound();
        }
    }

    private void requireOccurrence(long userId, long occurrenceId) {
        if (!gifts.occurrenceExists(userId, occurrenceId)) {
            throw notFound();
        }
    }

    private static boolean isEmpty(GiftUpdateRequest request) {
        return request.name() == null && request.category() == null && request.estimatedAmount() == null
                && request.productUrl() == null && request.imageUrl() == null && request.note() == null
                && request.purchasedOn() == null && request.givenOn() == null && request.reaction() == null;
    }

    private static void validatePage(int page, int size) {
        if (page < 0 || size < 1 || size > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PAGE",
                    "Trang phải từ 0 trở lên và số mục mỗi trang từ 1 đến 100.");
        }
    }

    private static long parseId(String value, String label) {
        try {
            long id = Long.parseLong(value);
            if (id > 0) {
                return id;
            }
        } catch (NumberFormatException ignored) {
            // Report malformed and out-of-range IDs as the same client error.
        }
        throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ID", "ID " + label + " không hợp lệ.");
    }

    private static Long optionalId(String value, String label) {
        return value == null ? null : parseId(value, label);
    }

    private static Long parseNullableId(String value) {
        return value == null ? null : Long.parseLong(value);
    }

    private static void validateAmount(BigDecimal amount, String label) {
        if (amount != null && (amount.signum() < 0 || amount.compareTo(MAX_AMOUNT) > 0
                || Math.max(0, amount.stripTrailingZeros().scale()) > 2)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_AMOUNT",
                    label + " phải nằm trong giới hạn tối đa 16 chữ số nguyên và 2 chữ số thập phân.");
        }
    }

    private static void validateUrl(String value) {
        if (value == null || value.isBlank()) {
            return;
        }
        try {
            URI uri = URI.create(value.trim());
            if (!("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                    || uri.getHost() == null) {
                throw new IllegalArgumentException();
            }
        } catch (IllegalArgumentException exception) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PRODUCT_URL",
                    "Đường dẫn sản phẩm phải là URL http hoặc https hợp lệ.");
        }
    }

    private static String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private static boolean equalsNullable(String left, String right) {
        return left == null ? right == null : left.equals(right);
    }

    private static ApiException notFound() {
        return ApiException.notFound("NOT_FOUND", "Không tìm thấy dữ liệu yêu cầu.");
    }
}
