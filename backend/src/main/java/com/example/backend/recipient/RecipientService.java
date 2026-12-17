package com.example.backend.recipient;

import static com.example.backend.recipient.RecipientDtos.*;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.List;

import com.example.backend.common.ApiException;
import com.example.backend.user.UserService;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!mobile-cloud")
public class RecipientService {

    private final RecipientRepository recipients;
    private final UserService users;

    public RecipientService(RecipientRepository recipients, UserService users) {
        this.recipients = recipients;
        this.users = users;
    }

    @Transactional(readOnly = true)
    public RecipientPageResponse list(long userId, String search, Relationship relationship, int page, int size) {
        users.assertActive(userId);
        validatePage(page, size);
        List<RecipientResponse> items = recipients.findRecipients(userId, search, relationship, page, size);
        long total = recipients.countRecipients(userId, search, relationship);
        return new RecipientPageResponse(items, page, size, total);
    }

    @Transactional
    public RecipientResponse create(long userId, RecipientCreateRequest request) {
        users.assertActive(userId);
        validateBirthDate(request.birthDay(), request.birthMonth(), request.birthYear());
        String name = request.name().trim();
        long id = recipients.insertRecipient(userId, request, name);
        return recipients.findRecipient(userId, id).orElseThrow(RecipientService::notFound);
    }

    @Transactional(readOnly = true)
    public RecipientResponse get(long userId, long id) {
        users.assertActive(userId);
        return recipients.findRecipient(userId, id).orElseThrow(RecipientService::notFound);
    }

    @Transactional
    public RecipientResponse update(long userId, long id, RecipientUpdateRequest request) {
        users.assertActive(userId);
        RecipientResponse current = recipients.findRecipientForUpdate(userId, id)
                .orElseThrow(RecipientService::notFound);
        if (request.name() == null && request.relationship() == null && request.relationshipDetail() == null
                && request.ageGroup() == null && request.birthDay() == null && request.birthMonth() == null
                && request.birthYear() == null && request.notes() == null && request.isFavourite() == null) {
            return current;
        }
        Integer birthDay = coalesce(request.birthDay(), current.birthDay());
        Integer birthMonth = coalesce(request.birthMonth(), current.birthMonth());
        Integer birthYear = coalesce(request.birthYear(), current.birthYear());
        validateBirthDate(birthDay, birthMonth, birthYear);
        String name = request.name() == null ? current.name() : request.name().trim();
        RecipientResponse updated = new RecipientResponse(
                current.id(),
                name,
                coalesce(request.relationship(), current.relationship()),
                coalesce(request.relationshipDetail(), current.relationshipDetail()),
                coalesce(request.ageGroup(), current.ageGroup()),
                birthDay,
                birthMonth,
                birthYear,
                coalesce(request.notes(), current.notes()),
                request.isFavourite() == null ? current.isFavourite() : request.isFavourite(),
                current.version() + 1,
                current.createdAt(),
                current.updatedAt());
        recipients.updateRecipient(userId, id, updated);
        return recipients.findRecipient(userId, id).orElseThrow(RecipientService::notFound);
    }

    @Transactional
    public void delete(long userId, long id) {
        users.assertActive(userId);
        if (recipients.findRecipientForUpdate(userId, id).isEmpty()) {
            throw notFound();
        }
        recipients.softDeleteRecipient(userId, id);
    }

    @Transactional(readOnly = true)
    public PreferencePageResponse listPreferences(
            long userId, long recipientId, Polarity polarity, boolean includeInactive, int page, int size) {
        users.assertActive(userId);
        validatePage(page, size);
        getRecipient(userId, recipientId);
        List<PreferenceResponse> items = recipients.findPreferences(
                userId, recipientId, polarity, includeInactive, page, size);
        long total = recipients.countPreferences(userId, recipientId, polarity, includeInactive);
        return new PreferencePageResponse(items, page, size, total);
    }

    @Transactional
    public PreferenceResponse createPreference(long userId, long recipientId, PreferenceCreateRequest request) {
        users.assertActive(userId);
        getRecipientForUpdate(userId, recipientId);
        try {
            long id = recipients.insertPreference(recipientId, request);
            return recipients.findPreference(userId, recipientId, id, false)
                    .orElseThrow(RecipientService::notFound);
        } catch (DuplicateKeyException exception) {
            throw ApiException.conflict("PREFERENCE_ALREADY_EXISTS", "Sở thích này đã có trong danh sách.");
        }
    }

    @Transactional(readOnly = true)
    public PreferenceResponse getPreference(long userId, long recipientId, long preferenceId) {
        users.assertActive(userId);
        return recipients.findPreference(userId, recipientId, preferenceId, false)
                .orElseThrow(RecipientService::notFound);
    }

    @Transactional
    public PreferenceResponse updatePreference(
            long userId, long recipientId, long preferenceId, PreferenceUpdateRequest request) {
        users.assertActive(userId);
        getRecipientForUpdate(userId, recipientId);
        PreferenceResponse current = recipients.findPreference(userId, recipientId, preferenceId, true)
                .orElseThrow(RecipientService::notFound);
        if (request.value() == null && request.polarity() == null && request.isActive() == null
                && request.confirmedAt() == null) {
            return current;
        }
        PreferenceResponse updated = new PreferenceResponse(
                current.id(),
                current.recipientId(),
                current.category(),
                request.value() == null ? current.value() : request.value().trim(),
                coalesce(request.polarity(), current.polarity()),
                current.source(),
                request.confirmedAt() == null ? current.confirmedAt() : request.confirmedAt(),
                request.isActive() == null ? current.isActive() : request.isActive(),
                current.createdAt(),
                current.updatedAt());
        try {
            recipients.updatePreference(preferenceId, updated);
        } catch (DuplicateKeyException exception) {
            throw ApiException.conflict("PREFERENCE_ALREADY_EXISTS", "Sở thích này đã có trong danh sách.");
        }
        return recipients.findPreference(userId, recipientId, preferenceId, false)
                .orElseThrow(RecipientService::notFound);
    }

    @Transactional
    public void deletePreference(long userId, long recipientId, long preferenceId) {
        users.assertActive(userId);
        getRecipientForUpdate(userId, recipientId);
        if (recipients.findPreference(userId, recipientId, preferenceId, true).isEmpty()) {
            throw notFound();
        }
        recipients.softDeletePreference(userId, recipientId, preferenceId);
    }

    private RecipientResponse getRecipient(long userId, long recipientId) {
        return recipients.findRecipient(userId, recipientId).orElseThrow(RecipientService::notFound);
    }

    private RecipientResponse getRecipientForUpdate(long userId, long recipientId) {
        return recipients.findRecipientForUpdate(userId, recipientId).orElseThrow(RecipientService::notFound);
    }

    private static void validatePage(int page, int size) {
        if (page < 0 || size < 1 || size > 100) {
            throw badRequest("Số trang hoặc kích thước trang không hợp lệ.");
        }
    }

    private static void validateBirthDate(Integer day, Integer month, Integer year) {
        if (year != null && (year < Short.MIN_VALUE || year > Short.MAX_VALUE)) {
            throw badRequest("Năm sinh ngoài phạm vi lưu trữ.");
        }
        if ((day == null) != (month == null)) {
            throw badRequest("Ngày và tháng sinh phải được cung cấp cùng nhau.");
        }
        if (day == null) {
            return;
        }
        try {
            LocalDate.of(year == null ? 2000 : year, month, day);
        } catch (DateTimeException exception) {
            throw badRequest("Ngày sinh không hợp lệ.");
        }
    }

    private static <T> T coalesce(T value, T fallback) {
        return value == null ? fallback : value;
    }

    private static ApiException badRequest(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message);
    }

    private static ApiException notFound() {
        return ApiException.notFound("NOT_FOUND", "Không tìm thấy người nhận hoặc sở thích.");
    }
}
