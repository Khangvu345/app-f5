package com.example.backend.ai;

import com.example.backend.catalog.DemoCatalog;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.math.BigDecimal;
import java.util.Set;

@ConfigurationProperties("app.gift-ai")
public record GiftAiProperties(String apiKey, String model, boolean allowFallback, Set<String> verifiedUrls,
                               BigDecimal inputCentsPerMillion, BigDecimal outputCentsPerMillion, boolean demoCatalog) {
    boolean verified(String link) {
        return link != null && ((verifiedUrls != null && verifiedUrls.contains(link))
                || (demoCatalog && DemoCatalog.hasLink(link)));
    }

    boolean configured() {
        return apiKey != null && !apiKey.isBlank() && model != null && model.matches("[a-zA-Z0-9._-]{1,100}");
    }

    @Override
    public String toString() {
        return "GiftAiProperties[model=" + model + "]";
    }
}
