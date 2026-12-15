package com.example.backend.ai;

import com.example.backend.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

import java.util.UUID;

@RestController
class GiftSuggestionController {
    private final GiftSuggestionService service;

    GiftSuggestionController(GiftSuggestionService service) {
        this.service = service;
    }

    @PostMapping("/api/v1/ai/suggestions")
    GiftSuggestionService.Result suggest(@AuthenticationPrincipal Jwt jwt,
                                         @RequestHeader("Idempotency-Key") String key,
                                         @RequestBody JsonNode body) {
        UUID id;
        try {
            id = UUID.fromString(key);
            if (!id.toString().equalsIgnoreCase(key)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException invalid) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Mã yêu cầu không hợp lệ.");
        }
        return service.suggest(Long.parseLong(jwt.getSubject()), id, GiftCriteria.parse(body));
    }
}
