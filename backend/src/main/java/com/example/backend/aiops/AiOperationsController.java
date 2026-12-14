package com.example.backend.aiops;

import static com.example.backend.aiops.AiOperationsDtos.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/ai")
public class AiOperationsController {

    private final AiOperationsService operations;

    public AiOperationsController(AiOperationsService operations) {
        this.operations = operations;
    }

    @GetMapping("/stats")
    public List<AdminAiStats> stats(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String model) {
        return operations.stats(from, to, model);
    }

    @GetMapping("/logs")
    public AdminAiLogPage logs(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to,
            @RequestParam(required = false) String model,
            @RequestParam(required = false) String errorCode,
            @RequestParam(required = false) AiStatus status,
            @RequestParam(required = false) Long productId,
            @RequestParam(required = false) Long requestId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return operations.logs(instant(from), instant(to), model, errorCode, status, productId, requestId, page, size);
    }

    @GetMapping("/logs/{id}")
    public AdminAiLog log(@PathVariable long id) {
        return operations.log(id);
    }

    private static Instant instant(OffsetDateTime value) {
        return value == null ? null : value.toInstant();
    }
}
