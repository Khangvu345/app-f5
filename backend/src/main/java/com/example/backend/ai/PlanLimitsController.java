package com.example.backend.ai;

import java.util.ArrayList;
import java.util.List;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/v1/admin/plan-limits")
class PlanLimitsController {

    private final PlanLimitsService service;

    PlanLimitsController(PlanLimitsService service) {
        this.service = service;
    }

    @GetMapping
    public List<PlanLimitsService.PlanLimit> list() {
        return service.list();
    }

    @PatchMapping
    public List<PlanLimitsService.PlanLimit> update(@RequestBody JsonNode request) {
        JsonNode plan = request.path("planType");
        JsonNode limits = request.path("limits");
        if (!request.isObject() || request.size() != 2 || !plan.isString() || !limits.isArray()) {
            throw PlanLimitsService.invalidUpdate();
        }
        var updates = new ArrayList<PlanLimitsService.LimitUpdate>(limits.size());
        for (JsonNode limit : limits) {
            JsonNode key = limit.path("limitKey");
            JsonNode value = limit.path("limitValue");
            if (!limit.isObject() || limit.size() != 2 || !key.isString()
                    || !(value.isNull() || value.isIntegralNumber() && value.canConvertToInt())) {
                throw PlanLimitsService.invalidUpdate();
            }
            updates.add(new PlanLimitsService.LimitUpdate(key.stringValue(), value.isNull() ? null : value.intValue()));
        }
        return service.update(plan.stringValue(), updates);
    }
}
