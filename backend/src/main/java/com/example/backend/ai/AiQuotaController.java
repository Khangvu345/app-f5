package com.example.backend.ai;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class AiQuotaController {

    private final AiQuotaService quota;

    AiQuotaController(AiQuotaService quota) {
        this.quota = quota;
    }

    @GetMapping("/api/v1/ai/quota")
    public AiQuota getQuota(@AuthenticationPrincipal Jwt jwt) {
        return quota.getQuota(Long.parseLong(jwt.getSubject()));
    }
}
