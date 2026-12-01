package com.example.backend.gift;

import static com.example.backend.gift.GiftDtos.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import com.example.backend.common.ApiException;
import com.example.backend.user.UserService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.json.JsonMapper;

class GiftServiceTest {

    private final GiftRepository repository = mock(GiftRepository.class);
    private final UserService users = mock(UserService.class);
    private final GiftService service = new GiftService(repository, users);

    @Test
    void updateStatusRejectsDirectIdeaToGivenTransition() {
        when(repository.findGift(7L, 12L, true)).thenReturn(Optional.of(gift(GiftStatus.IDEA, null)));

        assertThatThrownBy(() -> service.updateStatus(
                7L, 12L, new GiftStatusUpdateRequest(GiftStatus.GIVEN, null, LocalDate.now())))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(error.getCode()).isEqualTo("INVALID_GIFT_STATUS_TRANSITION");
                });
        verify(repository, never()).updateGiftStatus(anyLong(), anyLong(), any());
    }

    @Test
    void updateStatusRequiresPurchaseDateBeforePersisting() {
        when(repository.findGift(7L, 12L, true)).thenReturn(Optional.of(gift(GiftStatus.SELECTED, null)));

        assertThatThrownBy(() -> service.updateStatus(
                7L, 12L, new GiftStatusUpdateRequest(GiftStatus.PURCHASED, null, null)))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(error.getCode()).isEqualTo("PURCHASE_DATE_REQUIRED");
                });
        verify(repository, never()).updateGiftStatus(anyLong(), anyLong(), any());
    }

    @Test
    void validPurchaseTransitionPersistsPurchaseDate() {
        GiftStatusUpdateRequest request = new GiftStatusUpdateRequest(
                GiftStatus.PURCHASED, LocalDate.of(2026, 5, 8), null);
        when(repository.findGift(7L, 12L, true)).thenReturn(Optional.of(gift(GiftStatus.SELECTED, null)));
        when(repository.findGift(7L, 12L, false))
                .thenReturn(Optional.of(gift(GiftStatus.PURCHASED, request.purchasedOn())));

        GiftResponse response = service.updateStatus(7L, 12L, request);

        assertThat(response.status()).isEqualTo(GiftStatus.PURCHASED);
        assertThat(response.purchasedOn()).isEqualTo(request.purchasedOn());
        verify(repository).updateGiftStatus(7L, 12L, request);
    }

    @Test
    void replayingExpenseWithSameIdempotencyKeyReturnsOriginalExpense() {
        ExpenseCreateRequest request = expenseRequest(new BigDecimal("125.50"), "21");
        ExpenseResponse saved = expense("44", "12", "21", request.amount());
        when(repository.findGift(7L, 12L, true)).thenReturn(Optional.of(gift(GiftStatus.PURCHASED, null)));
        when(repository.occurrenceExists(7L, 21L)).thenReturn(true);
        when(repository.findExpenseByIdempotencyKey(7L, "purchase-1"))
                .thenReturn(Optional.of(new GiftRepository.ExpenseIdempotencyRecord(saved, false)));

        ExpenseResponse response = service.createExpense(7L, 12L, "purchase-1", request);

        assertThat(response.id()).isEqualTo("44");
        verify(repository, never()).insertExpense(anyLong(), anyLong(), any(), anyString(), any(), anyString());
    }

    @Test
    void reusingExpenseIdempotencyKeyWithDifferentAmountConflicts() {
        ExpenseCreateRequest request = expenseRequest(new BigDecimal("125.50"), "21");
        ExpenseResponse saved = expense("44", "12", "21", new BigDecimal("120.00"));
        when(repository.findGift(7L, 12L, true)).thenReturn(Optional.of(gift(GiftStatus.PURCHASED, null)));
        when(repository.occurrenceExists(7L, 21L)).thenReturn(true);
        when(repository.findExpenseByIdempotencyKey(7L, "purchase-1"))
                .thenReturn(Optional.of(new GiftRepository.ExpenseIdempotencyRecord(saved, false)));

        assertThatThrownBy(() -> service.createExpense(7L, 12L, "purchase-1", request))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(error.getCode()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
                });
        verify(repository, never()).insertExpense(anyLong(), anyLong(), any(), anyString(), any(), anyString());
    }

    @Test
    void concurrentInsertWithSameKeyOnAnotherGiftReturnsConflict() {
        ExpenseCreateRequest request = expenseRequest(BigDecimal.TEN, "21");
        ExpenseResponse winner = expense("44", "13", "21", request.amount());
        when(repository.findGift(7L, 12L, true)).thenReturn(Optional.of(gift(GiftStatus.IDEA, null)));
        when(repository.occurrenceExists(7L, 21L)).thenReturn(true);
        when(repository.findExpenseByIdempotencyKey(7L, "shared"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(new GiftRepository.ExpenseIdempotencyRecord(winner, false)));
        when(repository.insertExpense(7L, 12L, 21L, "shared", request, "VND")).thenReturn(null);

        assertThatThrownBy(() -> service.createExpense(7L, 12L, "shared", request))
                .isInstanceOfSatisfying(ApiException.class, error ->
                        assertThat(error.getCode()).isEqualTo("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    void duplicateCheckNormalizesNameAndReturnsOnlyRepositoryMatches() {
        DuplicateMatchResponse match = new DuplicateMatchResponse(
                "9", "Bình giữ nhiệt", "Đồ dùng", LocalDate.of(2025, 12, 1), null);
        when(repository.recipientExists(7L, 3L)).thenReturn(true);
        when(repository.findDuplicateGifts(7L, 3L, "Bình giữ nhiệt", "Đồ dùng"))
                .thenReturn(List.of(match));

        DuplicateCheckResponse response = service.checkDuplicate(7L, "3", "  Bình giữ nhiệt  ", " Đồ dùng ");

        assertThat(response.isDuplicate()).isTrue();
        assertThat(response.matches()).containsExactly(match);
    }

    private static GiftResponse gift(GiftStatus status, LocalDate purchasedOn) {
        return gift(status, purchasedOn, Map.of());
    }

    @Test
    void giftJsonReportsSeparateCurrencyTotalsAndOnlyExposesASingleUnambiguousAmount() {
        var json = JsonMapper.builder().build();
        var mixed = gift(GiftStatus.IDEA, null, Map.of("VND", new BigDecimal("150000"), "USD", new BigDecimal("12.50")));
        var response = json.readTree(json.writeValueAsString(mixed));
        assertThat(response.get("actualSpend").isNull()).isTrue();
        assertThat(response.get("actualSpendByCurrency").get("VND").decimalValue()).isEqualByComparingTo("150000");
        assertThat(response.get("actualSpendByCurrency").get("USD").decimalValue()).isEqualByComparingTo("12.50");
        assertThat(gift(GiftStatus.IDEA, null, Map.of("USD", BigDecimal.ZERO)).actualSpend()).isEqualByComparingTo("0");
        assertThat(gift(GiftStatus.IDEA, null).actualSpend()).isNull();
    }

    private static GiftResponse gift(GiftStatus status, LocalDate purchasedOn, Map<String, BigDecimal> totals) {
        return new GiftResponse(
                "12", "3", "21", null, "Quà", "Đồ dùng", GiftSource.MANUAL, status,
                Instant.EPOCH, null, null, null, new BigDecimal("500.00"), purchasedOn, null,
                null, null, null, null, totals, 1, Instant.EPOCH, Instant.EPOCH);
    }

    private static ExpenseCreateRequest expenseRequest(BigDecimal amount, String occurrenceId) {
        return new ExpenseCreateRequest(ExpenseType.GIFT, amount, "VND", LocalDate.of(2026, 5, 8),
                "Quà tặng", occurrenceId, true);
    }

    private static ExpenseResponse expense(String id, String giftId, String occurrenceId, BigDecimal amount) {
        return new ExpenseResponse(id, giftId, occurrenceId, ExpenseType.GIFT, amount, "VND",
                LocalDate.of(2026, 5, 8), "Quà tặng", true, Instant.EPOCH, Instant.EPOCH);
    }
}
