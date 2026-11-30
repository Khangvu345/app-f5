package com.example.backend.common;

import java.util.List;

/** Error body returned to clients. The mobile app reads `message` and `code`. */
public record ApiError(
        String code,
        String message,
        List<Detail> details) {

    public static ApiError of(String code, String message) {
        return new ApiError(code, message, List.of());
    }

    public static ApiError of(String code, String message, List<Detail> details) {
        return new ApiError(code, message, List.copyOf(details));
    }

    public record Detail(String field, String message) {}
}
