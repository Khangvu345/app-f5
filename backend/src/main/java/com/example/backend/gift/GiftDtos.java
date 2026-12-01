package com.example.backend.gift;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class GiftDtos {

    private GiftDtos() {}

    public enum GiftStatus {
        IDEA, CONSIDERING, SELECTED, PURCHASED, GIVEN, RETURNED, CANCELLED
    }

    public enum GiftSource {
        MANUAL, AI
    }

    public enum Reaction {
        LOVED, LIKED, NEUTRAL, UNKNOWN
    }

    public enum ExpenseType {
        GIFT, SHIPPING, WRAPPING, OTHER
    }

    public record GiftResponse(
            String id,
            String recipientId,
            String occurrenceId,
            String suggestionId,
            String name,
            String category,
            GiftSource source,
            GiftStatus status,
            Instant statusChangedAt,
            String canonicalKey,
            String productUrl,
            String imageUrl,
            BigDecimal estimatedAmount,
            LocalDate purchasedOn,
            LocalDate givenOn,
            Instant followUpPromptedAt,
            Instant followUpDismissedAt,
            String note,
            Reaction reaction,
            Map<String, BigDecimal> actualSpendByCurrency,
            int version,
            Instant createdAt,
            Instant updatedAt) {
        @JsonProperty("actualSpend")
        public BigDecimal actualSpend() {
            return actualSpendByCurrency.size() == 1 ? actualSpendByCurrency.values().iterator().next() : null;
        }
    }

    public record GiftCreateRequest(
            @NotBlank(message = "Tên món quà không được để trống.")
            @Size(max = 200, message = "Tên món quà tối đa 200 ký tự.")
            String name,
            @NotBlank(message = "Vui lòng chọn người nhận.")
            @Pattern(regexp = "^[1-9][0-9]{0,18}$", message = "ID người nhận không hợp lệ.")
            String recipientId,
            @Pattern(regexp = "^[1-9][0-9]{0,18}$", message = "ID lần diễn ra không hợp lệ.")
            String occurrenceId,
            @Pattern(regexp = "^[1-9][0-9]{0,18}$", message = "ID gợi ý không hợp lệ.")
            String suggestionId,
            @Size(max = 80, message = "Danh mục tối đa 80 ký tự.")
            String category,
            @DecimalMin(value = "0.00", message = "Giá dự kiến không được âm.")
            @Digits(integer = 16, fraction = 2, message = "Giá dự kiến tối đa 16 chữ số nguyên và 2 chữ số thập phân.")
            BigDecimal estimatedAmount,
            @Size(max = 2048, message = "Đường dẫn sản phẩm tối đa 2048 ký tự.")
            String productUrl,
            @Size(max = 2048, message = "Đường dẫn ảnh tối đa 2048 ký tự.")
            String imageUrl,
            String note) {}

    public record GiftUpdateRequest(
            @Pattern(regexp = ".*\\S.*", message = "Tên món quà không được để trống.")
            @Size(max = 200, message = "Tên món quà tối đa 200 ký tự.")
            String name,
            @Size(max = 80, message = "Danh mục tối đa 80 ký tự.")
            String category,
            @DecimalMin(value = "0.00", message = "Giá dự kiến không được âm.")
            @Digits(integer = 16, fraction = 2, message = "Giá dự kiến tối đa 16 chữ số nguyên và 2 chữ số thập phân.")
            BigDecimal estimatedAmount,
            @Size(max = 2048, message = "Đường dẫn sản phẩm tối đa 2048 ký tự.")
            String productUrl,
            @Size(max = 2048, message = "Đường dẫn ảnh tối đa 2048 ký tự.")
            String imageUrl,
            String note,
            LocalDate purchasedOn,
            LocalDate givenOn,
            Reaction reaction) {}

    public record GiftStatusUpdateRequest(
            @NotNull(message = "Vui lòng chọn trạng thái.")
            GiftStatus toStatus,
            LocalDate purchasedOn,
            LocalDate givenOn) {}

    public record GiftPageResponse(List<GiftResponse> items, int page, int size, long total) {}

    public record DuplicateMatchResponse(
            String giftId,
            String name,
            String category,
            LocalDate givenOn,
            String occurrenceId) {}

    public record DuplicateCheckResponse(boolean isDuplicate, List<DuplicateMatchResponse> matches) {}

    public record ExpenseResponse(
            String id,
            String giftId,
            String occurrenceId,
            ExpenseType expenseType,
            BigDecimal amount,
            String currency,
            LocalDate occurredAt,
            String description,
            boolean isCountedInActualSpend,
            Instant createdAt,
            Instant updatedAt) {}

    public record ExpenseCreateRequest(
            @NotNull(message = "Vui lòng chọn loại chi phí.")
            ExpenseType expenseType,
            @NotNull(message = "Vui lòng nhập số tiền.")
            @DecimalMin(value = "0.00", message = "Số tiền không được âm.")
            @Digits(integer = 16, fraction = 2, message = "Số tiền tối đa 16 chữ số nguyên và 2 chữ số thập phân.")
            BigDecimal amount,
            @Pattern(regexp = "^[A-Z]{3}$", message = "Mã tiền tệ phải gồm 3 chữ cái in hoa.")
            String currency,
            @NotNull(message = "Vui lòng chọn ngày phát sinh.")
            LocalDate occurredAt,
            @Size(max = 200, message = "Mô tả tối đa 200 ký tự.")
            String description,
            @Pattern(regexp = "^[1-9][0-9]{0,18}$", message = "ID lần diễn ra không hợp lệ.")
            String occurrenceId,
            Boolean isCountedInActualSpend) {}

    public record ExpenseUpdateRequest(
            @DecimalMin(value = "0.00", message = "Số tiền không được âm.")
            @Digits(integer = 16, fraction = 2, message = "Số tiền tối đa 16 chữ số nguyên và 2 chữ số thập phân.")
            BigDecimal amount,
            LocalDate occurredAt,
            @Size(max = 200, message = "Mô tả tối đa 200 ký tự.")
            String description,
            Boolean isCountedInActualSpend) {}

    public record ExpensePageResponse(List<ExpenseResponse> items, int page, int size, long total) {}
}
