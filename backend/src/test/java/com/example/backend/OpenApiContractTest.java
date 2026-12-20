package com.example.backend;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class OpenApiContractTest {
    private static final Map<String, Object> V2 = contract("v2");
    private static final Map<String, Object> PATHS = at(V2, "paths");

    @Test
    void preservesPhaseOneOperationsAndBasePath() {
        var v1 = contract("v1");
        assertThat(at(v1, "info")).containsEntry("version", "1.0.0");
        assertThat(at(V2, "info")).containsEntry("version", "2.0.0");
        assertThat(((List<?>) V2.get("servers")).getFirst()).isInstanceOfSatisfying(Map.class,
                server -> assertThat(server.get("url")).isEqualTo("/api/v1"));
        for (String path : at(v1, "paths").keySet()) {
            var expected = at(v1, "paths", path);
            assertThat(at(PATHS, path).keySet()).as(path).containsAll(expected.keySet());
            if (path.startsWith("/ai/") || path.startsWith("/admin/")) {
                continue;
            }
            // Chỉ bổ sung quyền và lỗi phân quyền vào bản đối chiếu GĐ1 trong bộ nhớ.
            for (String method : expected.keySet()) {
                var operation = at(expected, method);
                if (!List.of().equals(operation.get("security"))) {
                    boolean logout = path.equals("/auth/logout");
                    operation.put("x-giftmate-access", logout ? "SESSION" : "SELF");
                    if (!logout) {
                        at(operation, "responses").putIfAbsent("403", Map.of("$ref", "#/components/responses/Forbidden"));
                    }
                }
            }
            assertThat(PATHS.get(path)).as(path).isEqualTo(expected);
        }
    }

    @Test
    void separatesUserOperationsFromAdminOperationsExceptForSharedLogout() {
        var bearer = List.of(Map.of("BearerAuth", List.of()));
        assertThat(at(V2, "components", "securitySchemes", "BearerAuth")).containsEntry("scheme", "bearer");
        assertThat(PATHS).containsKeys("/admin/products", "/admin/ai/logs", "/ai/requests/{id}/candidates");
        for (String path : PATHS.keySet()) {
            boolean admin = path.startsWith("/admin/");
            for (String method : at(PATHS, path).keySet()) {
                var operation = at(PATHS, path, method);
                if (List.of().equals(operation.get("security"))) {
                    assertThat(path).isIn("/auth/register", "/auth/login", "/auth/oauth/google/config",
                            "/auth/forgot-password", "/auth/reset-password",
                            "/auth/oauth/{provider}", "/auth/refresh", "/users/deletion-status");
                    continue;
                }
                var responses = at(operation, "responses");
                assertThat(operation.getOrDefault("security", V2.get("security"))).as(path).isEqualTo(bearer);
                assertThat(responses).as(path).containsKey("401");
                if (path.equals("/auth/logout")) {
                    assertThat(operation).containsEntry("x-giftmate-access", "SESSION");
                    continue;
                }
                assertThat(operation).as(path).containsEntry("x-giftmate-access", admin ? "ADMIN" : "SELF");
                assertThat(responses).as(path).containsKey("403");
                if (admin) {
                    assertThat(operation).containsEntry("x-giftmate-use-case", "UC-16");
                } else if (path.startsWith("/ai/")) {
                    assertThat(operation.get("x-giftmate-use-case")).isIn("UC-14", "UC-15");
                    if (path.contains("{id}") && !Boolean.TRUE.equals(operation.get("deprecated"))) {
                        assertThat(responses).as(path).containsKey("404");
                    }
                }
            }
        }
    }

    @Test
    void specifiesQuotaFailuresAndSuggestionLimits() {
        assertThat(at(PATHS, "/ai/suggestions", "post", "responses")).containsKeys("409", "429", "503");
        assertThat(at(PATHS, "/ai/quota", "get", "responses")).containsKey("503");
        var quota = at(V2, "components", "schemas", "AiQuota");
        assertThat(at(quota, "properties", "suggestionsPerRequest"))
                .containsEntry("minimum", 1).containsEntry("maximum", 10);
        assertThat(at(quota, "if", "properties", "planType")).containsEntry("const", "FREE");
        assertThat(at(quota, "then", "properties", "requestsPerDay")).containsEntry("const", 2);
        assertThat(at(quota, "then", "properties", "suggestionsPerRequest")).containsEntry("const", 3);
    }

    @Test
    void acceptsOnlySelectedCriteriaWithoutPersonalIdentifiers() {
        var request = at(V2, "components", "schemas", "AiSuggestionRequest");
        assertThat(request).containsEntry("additionalProperties", false);
        assertThat(at(request, "properties")).containsOnlyKeys(
                "occasion", "budgetMin", "budgetMax", "age", "relationship",
                "interests", "occupations", "avoid", "additionalInstruction");
    }

    @Test
    void exposesOnlyOperationalFieldsInAdminLogs() {
        var log = at(V2, "components", "schemas", "AdminAiLog");
        assertThat(log).containsEntry("additionalProperties", false);
        assertThat(at(log, "properties")).containsOnlyKeys(
                "operation", "outcome", "fallbackUsed",
                "id", "requestId", "productId", "createdAt", "completedAt", "errorCode", "status",
                "model", "tokenInput", "tokenOutput", "costUsd", "price", "buildSha", "catalogVersion",
                "planType", "requestsPerDay", "suggestionsPerRequest");
    }

    private static Map<String, Object> contract(String version) {
        String resource = "/openapi/GiftMate_API_Contract_" + version + ".yaml";
        try (var input = OpenApiContractTest.class.getResourceAsStream(resource)) {
            return new Yaml().load(input);
        } catch (IOException e) {
            throw new AssertionError(resource, e);
        }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> at(Map<String, Object> node, String... keys) {
        for (String key : keys) {
            assertThat(node).containsKey(key);
            node = (Map<String, Object>) node.get(key);
        }
        return node;
    }
}
