package com.example.backend.ai;

import java.time.LocalDate;

public record AiQuota(
        String planType,
        int requestsUsedToday,
        int requestsPerDay,
        int requestsRemainingToday,
        int suggestionsPerRequest,
        LocalDate quotaDate) {}
