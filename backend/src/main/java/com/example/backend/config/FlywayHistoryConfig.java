package com.example.backend.config;

import org.flywaydb.core.api.Location;
import org.springframework.boot.flyway.autoconfigure.FlywayConfigurationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

@Configuration
class FlywayHistoryConfig {
    @Bean
    FlywayConfigurationCustomizer selectAccountMigrationHistory() {
        return configuration -> {
            Location[] locations = configuration.getLocations();
            if (locations.length != 1 || !"classpath:db/migration".equals(locations[0].getDescriptor())) {
                return;
            }
            JdbcTemplate jdbc = new JdbcTemplate(configuration.getDataSource());
            Boolean hasHistory = jdbc.queryForObject(
                    "SELECT to_regclass('public.flyway_schema_history') IS NOT NULL", Boolean.class);
            if (Boolean.TRUE.equals(hasHistory) && Boolean.TRUE.equals(jdbc.queryForObject("""
                    SELECT EXISTS (
                        SELECT 1 FROM public.flyway_schema_history
                        WHERE version = '3' AND success AND script = 'V3__oauth_identities.sql'
                    )
                    """, Boolean.class))) {
                configuration.locations("classpath:db/auth-history");
            }
        };
    }
}
