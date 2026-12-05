package com.example.backend.auth.dto;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import tools.jackson.databind.JsonNode;

public record RegisterRequest(
        @NotBlank(message = "Vui lòng nhập họ và tên.")
        @Size(max = 100, message = "Họ và tên tối đa 100 ký tự.")
        String displayName,

        @NotBlank(message = "Vui lòng nhập email.")
        @Email(message = "Email không hợp lệ.")
        @Size(max = 255, message = "Email tối đa 255 ký tự.")
        String email,

        // BCrypt only uses the first 72 bytes, hence the upper bound.
        @NotBlank(message = "Vui lòng nhập mật khẩu.")
        @Size(min = 8, max = 72, message = "Mật khẩu phải từ 8 đến 72 ký tự.")
        String password) {

    @JsonCreator
    static RegisterRequest fromJson(
            @JsonProperty("displayName") JsonNode displayName,
            @JsonProperty("fullName") JsonNode fullName,
            @JsonProperty("email") String email,
            @JsonProperty("password") String password) {
        // Jackson uses a NullNode for explicit JSON null and a Java null for an omitted field.
        JsonNode name = displayName != null ? displayName : fullName;
        return new RegisterRequest(name == null ? null : name.stringValue(null), email, password);
    }
}
