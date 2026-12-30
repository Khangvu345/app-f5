package com.example.backend.config;

import com.example.backend.common.ApiError;
import com.example.backend.user.UserRepository;
import java.util.List;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.web.BearerTokenAuthenticationEntryPoint;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.ObjectMapper;

@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ObjectMapper json, UserRepository users) throws Exception {
        var bearerChallenge = new BearerTokenAuthenticationEntryPoint();
        AuthenticationEntryPoint entryPoint = (request, response, exception) -> {
            bearerChallenge.commence(request, response, exception);
            if (response.getStatus() == HttpStatus.UNAUTHORIZED.value()) {
                response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                json.writeValue(response.getOutputStream(),
                        exception instanceof DisabledException
                                ? ApiError.of("ACCOUNT_INACTIVE", "Tài khoản hiện không hoạt động.")
                                : ApiError.of("UNAUTHENTICATED", "Phiên đăng nhập đã hết hạn hoặc không hợp lệ."));
            }
        };
        http
                // Stateless token API consumed by a native app: no cookies, so CSRF/CORS are not needed.
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/forgot-password",
                                "/api/v1/auth/reset-password").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/oauth/google/config").permitAll()
                        .requestMatchers("/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/oauth/*", "/api/v1/auth/refresh", "/api/v1/users/deletion-status").permitAll()
                        .requestMatchers("/swagger-ui/**", "/openapi/**", "/swagger-ui.html", "/v3/api-docs/swagger-config").permitAll()
                        .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                        .requestMatchers("/api/v1/auth/logout").authenticated()
                        .requestMatchers("/api/v1/admin/**").hasRole("ADMIN")
                        .requestMatchers("/api/v1/**").hasRole("USER")
                        .anyRequest().authenticated())
                .exceptionHandling(exceptions -> exceptions.authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler((request, response, denied) -> {
                            response.setStatus(HttpStatus.FORBIDDEN.value());
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            json.writeValue(response.getOutputStream(),
                                    ApiError.of("FORBIDDEN", "Tài khoản không có quyền thực hiện thao tác này."));
                        }))
                .oauth2ResourceServer(oauth2 -> oauth2
                        .authenticationEntryPoint(entryPoint)
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(token -> {
                            // Vai trò và trạng thái tài khoản có thể thay đổi khi mã truy cập vẫn còn hiệu lực.
                            long id;
                            try {
                                id = Long.parseLong(token.getSubject());
                            } catch (NumberFormatException invalid) {
                                throw new org.springframework.security.oauth2.server.resource.InvalidBearerTokenException(
                                        "Invalid subject");
                            }
                            var session = users.findActiveSession(id)
                                    .orElseThrow(() -> new DisabledException("Inactive account"));
                            // JWT đã cấp trước V15 thuộc phiên bản 0.
                            Number version = token.getClaim("rv");
                            long issued = version == null ? 0 : version.longValue();
                            if (issued != session.getResetVersion()) {
                                throw new InvalidBearerTokenException("Session revoked");
                            }
                            String role = session.getRole();
                            return new JwtAuthenticationToken(token, List.of(new SimpleGrantedAuthority("ROLE_" + role)));
                        })));
        return http.build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
