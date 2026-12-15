package com.example.backend.ai;

import java.util.List;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
class PlanLimitsRepository {

    static final String REQUESTS_PER_DAY = "ai_requests_per_day";
    static final String SUGGESTIONS_PER_REQUEST = "ai_suggestions_per_request";

    private final JdbcTemplate jdbc;

    PlanLimitsRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    List<PlanLimitsService.PlanLimit> list() {
        return jdbc.query("""
                WITH ai_limits (plan_type, limit_key, unit) AS (
                    SELECT * FROM (VALUES ('FREE'), ('PREMIUM')) AS plans (plan_type)
                    CROSS JOIN (VALUES ('ai_requests_per_day', 'luot/ngay'),
                                       ('ai_suggestions_per_request', 'mon/luot')) AS limits (limit_key, unit)
                )
                SELECT plan_type, limit_key, saved.limit_value, COALESCE(saved.unit, ai_limits.unit) AS unit
                FROM ai_limits FULL JOIN public.plan_limits saved USING (plan_type, limit_key)
                ORDER BY plan_type, limit_key
                """, (rs, row) -> new PlanLimitsService.PlanLimit(rs.getString("plan_type"),
                rs.getString("limit_key"), rs.getObject("limit_value", Integer.class), rs.getString("unit")));
    }

    AiLimits aiLimits(String plan) {
        return jdbc.queryForObject("""
                SELECT max(limit_value) FILTER (WHERE limit_key = 'ai_requests_per_day') AS requests,
                       max(limit_value) FILTER (WHERE limit_key = 'ai_suggestions_per_request') AS suggestions
                FROM public.plan_limits WHERE plan_type = ?
                """, (rs, row) -> new AiLimits(rs.getObject("requests", Integer.class),
                rs.getObject("suggestions", Integer.class)), plan);
    }

    void save(String plan, String key, Integer value) {
        jdbc.update("""
                INSERT INTO public.plan_limits (plan_type, limit_key, limit_value, unit)
                VALUES (?, ?, ?, CASE ? WHEN 'ai_requests_per_day' THEN 'luot/ngay'
                                        WHEN 'ai_suggestions_per_request' THEN 'mon/luot' END)
                ON CONFLICT (plan_type, limit_key) DO UPDATE
                    SET limit_value = EXCLUDED.limit_value, updated_at = now()
                """, plan, key, value, key);
    }

    record AiLimits(Integer requestsPerDay, Integer suggestionsPerRequest) {}
}
