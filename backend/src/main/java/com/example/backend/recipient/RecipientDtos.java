package com.example.backend.recipient;

import java.time.Instant;
import java.util.List;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public final class RecipientDtos {

    private RecipientDtos() {}

    public enum Relationship {
        FAMILY, FRIEND, PARTNER, COLLEAGUE, TEACHER, OTHER
    }

    public enum AgeGroup {
        CHILD, TEEN, ADULT, SENIOR, UNKNOWN
    }

    public enum Polarity {
        LIKE, DISLIKE, AVOID
    }

    public enum PreferenceSource {
        USER, AI_INFERRED
    }

    public record RecipientResponse(
            String id,
            String name,
            Relationship relationship,
            String relationshipDetail,
            AgeGroup ageGroup,
            Integer birthDay,
            Integer birthMonth,
            Integer birthYear,
            String notes,
            boolean isFavourite,
            int version,
            Instant createdAt,
            Instant updatedAt) {}

    public record RecipientCreateRequest(
            @NotBlank(message = "Tên người nhận không được để trống.")
            @Size(max = 150, message = "Tên người nhận tối đa 150 ký tự.")
            String name,
            @NotNull(message = "Vui lòng chọn mối quan hệ.")
            Relationship relationship,
            @Size(max = 100, message = "Mối quan hệ chi tiết tối đa 100 ký tự.")
            String relationshipDetail,
            AgeGroup ageGroup,
            @Min(value = 1, message = "Ngày sinh phải từ 1 đến 31.")
            @Max(value = 31, message = "Ngày sinh phải từ 1 đến 31.")
            Integer birthDay,
            @Min(value = 1, message = "Tháng sinh phải từ 1 đến 12.")
            @Max(value = 12, message = "Tháng sinh phải từ 1 đến 12.")
            Integer birthMonth,
            Integer birthYear,
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự.")
            String notes,
            Boolean isFavourite) {}

    public record RecipientUpdateRequest(
            @Pattern(regexp = ".*\\S.*", message = "Tên người nhận không được để trống.")
            @Size(max = 150, message = "Tên người nhận tối đa 150 ký tự.")
            String name,
            Relationship relationship,
            @Size(max = 100, message = "Mối quan hệ chi tiết tối đa 100 ký tự.")
            String relationshipDetail,
            AgeGroup ageGroup,
            @Min(value = 1, message = "Ngày sinh phải từ 1 đến 31.")
            @Max(value = 31, message = "Ngày sinh phải từ 1 đến 31.")
            Integer birthDay,
            @Min(value = 1, message = "Tháng sinh phải từ 1 đến 12.")
            @Max(value = 12, message = "Tháng sinh phải từ 1 đến 12.")
            Integer birthMonth,
            Integer birthYear,
            @Size(max = 500, message = "Ghi chú tối đa 500 ký tự.")
            String notes,
            Boolean isFavourite) {}

    public record RecipientPageResponse(List<RecipientResponse> items, int page, int size, long total) {}

    public record PreferenceResponse(
            String id,
            String recipientId,
            String category,
            String value,
            Polarity polarity,
            PreferenceSource source,
            Instant confirmedAt,
            boolean isActive,
            Instant createdAt,
            Instant updatedAt) {}

    public record PreferenceCreateRequest(
            @NotBlank(message = "Nhóm sở thích không được để trống.")
            @Size(max = 80, message = "Nhóm sở thích tối đa 80 ký tự.")
            String category,
            @NotBlank(message = "Giá trị sở thích không được để trống.")
            @Size(max = 200, message = "Giá trị sở thích tối đa 200 ký tự.")
            String value,
            @NotNull(message = "Vui lòng chọn loại sở thích.")
            Polarity polarity,
            PreferenceSource source) {}

    public record PreferenceUpdateRequest(
            @Pattern(regexp = ".*\\S.*", message = "Giá trị sở thích không được để trống.")
            @Size(max = 200, message = "Giá trị sở thích tối đa 200 ký tự.")
            String value,
            Polarity polarity,
            Boolean isActive,
            Instant confirmedAt) {}

    public record PreferencePageResponse(List<PreferenceResponse> items, int page, int size, long total) {}
}
