package com.example.backend.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Phục vụ file contract OpenAPI tĩnh cho Swagger UI.
 *
 * <p>Swagger UI mặc định đọc {@code /openapi/GiftMate_API_Contract_v2.yaml} theo
 * cấu hình {@code springdoc.swagger-ui.url}. Bản v1 vẫn có tại
 * {@code /openapi/GiftMate_API_Contract_v1.yaml} để đối chiếu. Cả hai bản
 * đều dùng tiền tố HTTP {@code /api/v1}.
 */
@Configuration
public class OpenApiConfig implements WebMvcConfigurer {

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/openapi/**")
                .addResourceLocations("classpath:/openapi/");
    }
}
