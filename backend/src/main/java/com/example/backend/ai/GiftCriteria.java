package com.example.backend.ai;

import com.example.backend.common.ApiException;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.JsonNode;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.Normalizer;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

record GiftCriteria(String occasion, long budgetMin, long budgetMax, Integer age, String relationship,
                    List<String> interests, List<String> occupations, List<String> avoid, String additionalInstruction) {
    private static final Set<String> ALLOWED = Set.of("occasion", "budgetMin", "budgetMax", "age", "relationship",
            "interests", "occupations", "avoid", "additionalInstruction");
    private static final Pattern SPACES = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);

    static GiftCriteria parse(JsonNode body) {
        if (!body.isObject() || !ALLOWED.containsAll(body.propertyNames())) throw invalid();
        long min = body.has("budgetMin") ? number(body.get("budgetMin")) : 0;
        long max = number(body.get("budgetMax"));
        if (max < 1 || min > max) throw invalid();
        Integer age = null;
        if (body.has("age")) {
            long years = number(body.get("age"));
            if (years > Integer.MAX_VALUE) throw invalid();
            age = (int) years;
        }
        var avoid = list(body, "avoid", List.of());
        return new GiftCriteria(text(body.get("occasion")), min, max, age, optional(body, "relationship"),
                list(body, "interests", avoid), list(body, "occupations", avoid), avoid,
                optional(body, "additionalInstruction"));
    }

    String fingerprint(tools.jackson.databind.ObjectMapper mapper) {
        String canonicalJson = mapper.writeValueAsString(this);
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(canonicalJson.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    static String normalize(String value) {
        String compact = SPACES.matcher(value).replaceAll(" ").strip();
        return Normalizer.normalize(compact.toLowerCase(Locale.ROOT), Normalizer.Form.NFC);
    }

    private static List<String> list(JsonNode body, String field, List<String> excluded) {
        if (!body.has(field)) return List.of();
        JsonNode values = body.get(field);
        if (!values.isArray()) throw invalid();
        var unique = new TreeSet<String>();
        for (JsonNode item : values) {
            String tag = normalize(text(item));
            if (tag.isEmpty()) throw invalid();
            unique.add(tag);
        }
        unique.removeAll(excluded);
        return List.copyOf(unique);
    }

    private static String optional(JsonNode body, String key) {
        return body.has(key) ? text(body.get(key)) : null;
    }

    private static String text(JsonNode node) {
        if (node == null || !node.isString() || node.asString().isBlank()) throw invalid();
        return node.asString().strip();
    }

    private static long number(JsonNode node) {
        if (node == null || !node.isIntegralNumber() || !node.canConvertToLong() || node.asLong() < 0) throw invalid();
        return node.asLong();
    }

    private static ApiException invalid() {
        return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Kiểm tra dịp tặng, ngân sách và tiêu chí đã chọn.");
    }
}
