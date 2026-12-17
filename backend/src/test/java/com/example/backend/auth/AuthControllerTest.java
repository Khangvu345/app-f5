package com.example.backend.auth;

import com.example.backend.auth.dto.AuthResponse;
import com.example.backend.auth.dto.RegisterRequest;
import com.example.backend.common.GlobalExceptionHandler;
import com.example.backend.config.OAuthProperties;
import com.example.backend.user.UserResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.is;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AuthControllerTest {

    private AuthService service;
    private MockMvc mvc;

    @BeforeEach
    void setup() {
        service = mock(AuthService.class);
        mvc = mvcFor(service);
    }

    private static MockMvc mvcFor(AuthService authService) {
        return MockMvcBuilders.standaloneSetup(new AuthController(authService, mock(RefreshTokenService.class)))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void registerAcceptsLegacyAndCurrentNameAndPreservesLargeIdInHttpJson() throws Exception {
        when(service.register(any())).thenReturn(new AuthResponse("token", "refresh", "Bearer", 3600,
                new UserResponse("9007199254740993", "user@example.com", "Example", "USER", "ACTIVE", "FREE", true)));
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"displayName":"Example","email":"user@example.com","password":"password"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.user.id", is("9007199254740993")))
                .andExpect(jsonPath("$.user.displayName", is("Example")))
                .andExpect(jsonPath("$.user.planType", is("FREE")));
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"Legacy","email":"user@example.com","password":"password"}
                                """))
                .andExpect(status().isCreated());
        verify(service).register(new RegisterRequest("Legacy", "user@example.com", "password"));
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName":"","email":"user@example.com","password":"password"}
                                """))
                .andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            """
            {"displayName":"Current","email":"user@example.com","password":"password","fullName":"Legacy"}
            """,
            """
            {"fullName":"Legacy","email":"user@example.com","password":"password","displayName":"Current"}
            """,
            """
            {"displayName":"Current","fullName":"Legacy","email":"user@example.com","password":"password"}
            """,
            """
            {"displayName":"Current","fullName":"","email":"user@example.com","password":"password"}
            """
    })
    void registerPrefersDisplayNameRegardlessOfFieldOrder(String json) throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated());

        verify(service).register(new RegisterRequest("Current", "user@example.com", "password"));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "\"displayName\":null,\"fullName\":\"Legacy\",",
            "\"fullName\":\"Legacy\",\"displayName\":null,",
            "\"displayName\":\"\",\"fullName\":\"Legacy\",",
            "\"fullName\":\"Legacy\",\"displayName\":\" \\t\",",
            "\"displayName\":123,\"fullName\":\"Legacy\",",
            ""
    })
    void registerRejectsMissingOrInvalidDisplayNameWithoutFallingBack(String names) throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{" + names + "\"email\":\"user@example.com\",\"password\":\"password\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("VALIDATION_ERROR")))
                .andExpect(jsonPath("$.details[0].field", is("displayName")));

        verifyNoInteractions(service);
    }

    @Test
    void canonicalOauthRouteRejectsUnknownProviderAndValidatesToken() throws Exception {
        mvc.perform(post("/api/v1/auth/oauth/unknown").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"token\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code", is("OAUTH_PROVIDER_NOT_FOUND")));
        mvc.perform(post("/api/v1/auth/oauth/google").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"\"}"))
                .andExpect(status().isBadRequest());
        when(service.oauth("GOOGLE", "token")).thenReturn(new AuthResponse("access", "refresh", "Bearer", 3600,
                new UserResponse("1", null, "Example", "USER", "ACTIVE", "FREE", true)));
        mvc.perform(post("/api/v1/auth/oauth/google").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"token\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", is("access")));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "  ", "a-misplaced-secret", "x.apps.googleusercontent.com.example.invalid"})
    void invalidClientIdIsNeverPublished(String value) throws Exception {
        var authService = new AuthService(null, null, null, null,
                new OAuthTokenVerifier(new OAuthProperties(value)), null);
        mvcFor(authService).perform(get("/api/v1/auth/oauth/google/config"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code", is("OAUTH_NOT_CONFIGURED")))
                .andExpect(jsonPath("$.webClientId").doesNotExist());
    }

    @ParameterizedTest
    @ValueSource(strings = {"google", "apple"})
    void oauthReturnsServiceUnavailableWhenProviderIsUnconfigured(String provider) throws Exception {
        var authService = new AuthService(null, null, null, null,
                new OAuthTokenVerifier(new OAuthProperties("")), null);

        mvcFor(authService).perform(post("/api/v1/auth/oauth/{provider}", provider)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idToken\":\"token\",\"nonce\":\"nonce\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code", is("OAUTH_NOT_CONFIGURED")))
                .andExpect(jsonPath("$.message", is("Đăng nhập này chưa được cấu hình.")))
                .andExpect(jsonPath("$.details", empty()));
    }
}
