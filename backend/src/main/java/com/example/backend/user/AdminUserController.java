package com.example.backend.user;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/users")
class AdminUserController {
    private final AdminUserService service;

    AdminUserController(AdminUserService service) {
        this.service = service;
    }

    @GetMapping
    AdminUserService.AdminUserPage list(@RequestParam(defaultValue = "") String search,
            @RequestParam(required = false) String planType, @RequestParam(required = false) String role,
            @RequestParam(required = false) String status, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return service.list(search, planType, role, status, page, size);
    }

    @PatchMapping("/{id}/plan")
    AdminUserService.AdminUser changePlan(@PathVariable long id, @RequestBody Map<String, Object> body) {
        return service.changePlan(id, body);
    }
}
