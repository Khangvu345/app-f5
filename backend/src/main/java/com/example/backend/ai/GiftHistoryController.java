package com.example.backend.ai;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;

import java.util.Set;

@RestController
@RequestMapping("/api/v1/ai")
class GiftHistoryController {
    private final GiftHistoryService history;
    private static final Set<String> REASONS = Set.of("TOO_EXPENSIVE", "ALREADY_GIVEN",
            "NOT_MATCHING_INTERESTS", "NOT_MATCHING_OCCASION", "OTHER");

    GiftHistoryController(GiftHistoryService history) {
        this.history = history;
    }

    @GetMapping("/requests")
    GiftHistoryService.Page list(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="0") int page,
                                 @RequestParam(defaultValue="20") int size) {
        return history.list(Long.parseLong(jwt.getSubject()), page, size);
    }

    @GetMapping("/requests/{id}")
    GiftSuggestionService.Result detail(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        if (id < 1) throw GiftHistoryService.invalid();
        return history.detail(Long.parseLong(jwt.getSubject()), id);
    }

    @GetMapping("/requests/{id}/candidates")
    GiftHistoryService.Candidates candidates(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                                             @RequestParam String cursor) {
        if (id < 1) throw GiftHistoryService.invalid();
        return history.candidates(Long.parseLong(jwt.getSubject()), id, cursor);
    }

    @PostMapping("/suggestions/{id}/feedback")
    ResponseEntity<GiftHistoryService.Feedback> feedback(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
                                                         @RequestBody JsonNode body) {
        if (id < 1 || !body.isObject() || !Set.of("reason", "detail").containsAll(body.propertyNames()))
            throw GiftHistoryService.invalid();
        var reason = body.path("reason");
        var detail = body.path("detail");
        if (!reason.isMissingNode() && !reason.isNull() && (!reason.isString() || !REASONS.contains(reason.asString())))
            throw GiftHistoryService.invalid();
        if (!detail.isMissingNode() && !detail.isString()) throw GiftHistoryService.invalid();
        var saved = history.submit(Long.parseLong(jwt.getSubject()), id, reason.asString(null), detail.asString(null));
        return ResponseEntity.status(saved.created() ? 201 : 200).body(saved.feedback());
    }
}
