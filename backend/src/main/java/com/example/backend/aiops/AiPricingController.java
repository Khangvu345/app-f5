package com.example.backend.aiops;

import java.math.BigDecimal;
import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/ai")
class AiPricingController {

    private final AiPricingService pricing;
    private final AiOperationsService operations;

    AiPricingController(AiPricingService pricing, AiOperationsService operations) {
        this.pricing = pricing;
        this.operations = operations;
    }

    record PriceRequest(
            @NotBlank(message = "Thiếu tên model.") String model,
            @NotNull(message = "Thiếu đơn giá đầu vào.") BigDecimal inputUsdPerMillion,
            @NotNull(message = "Thiếu đơn giá đầu ra.") BigDecimal outputUsdPerMillion) {}

    @GetMapping("/config")
    public AiPricingService.Config config() {
        return pricing.config();
    }

    @PatchMapping("/config")
    public AiPricingService.Config update(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody PriceRequest request) {
        return pricing.update(Long.parseLong(jwt.getSubject()), request.model(),
                request.inputUsdPerMillion(), request.outputUsdPerMillion());
    }

    @GetMapping("/costs")
    public List<AiOperationsDtos.AdminAiCost> costs(
            @RequestParam String month, @RequestParam(required = false) String model) {
        return operations.costs(month, model);
    }
}
