package com.example.backend.gift;

import static com.example.backend.gift.GiftDtos.*;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@Profile("!mobile-cloud")
@RequestMapping("/api/v1")
public class GiftController {

    private final GiftService gifts;

    public GiftController(GiftService gifts) {
        this.gifts = gifts;
    }

    @GetMapping("/gifts")
    public GiftPageResponse listGifts(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String recipientId,
            @RequestParam(required = false) String occurrenceId,
            @RequestParam(required = false) GiftStatus status,
            @RequestParam(required = false) GiftSource source,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return gifts.list(userId(jwt), recipientId, occurrenceId, status, source,
                page == null ? 0 : page, size == null ? 20 : size);
    }

    @PostMapping("/gifts")
    @ResponseStatus(HttpStatus.CREATED)
    public GiftResponse createGift(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody GiftCreateRequest request) {
        return gifts.create(userId(jwt), request);
    }

    @GetMapping("/gifts/duplicate-check")
    public DuplicateCheckResponse checkDuplicateGift(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam @Pattern(regexp = "^[1-9][0-9]{0,18}$", message = "ID người nhận không hợp lệ.")
                    String recipientId,
            @RequestParam @jakarta.validation.constraints.NotBlank(message = "Tên món quà không được để trống.")
            @jakarta.validation.constraints.Size(max = 200, message = "Tên món quà tối đa 200 ký tự.")
                    String name,
            @RequestParam(required = false) @jakarta.validation.constraints.Size(max = 80,
                    message = "Danh mục tối đa 80 ký tự.") String category) {
        return gifts.checkDuplicate(userId(jwt), recipientId, name, category);
    }

    @GetMapping("/gifts/{id}")
    public GiftResponse getGift(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return gifts.get(userId(jwt), id);
    }

    @PatchMapping("/gifts/{id}")
    public GiftResponse updateGift(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @Valid @RequestBody GiftUpdateRequest request) {
        return gifts.update(userId(jwt), id, request);
    }

    @DeleteMapping("/gifts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteGift(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        gifts.delete(userId(jwt), id);
    }

    @PatchMapping("/gifts/{id}/status")
    public GiftResponse updateGiftStatus(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @Valid @RequestBody GiftStatusUpdateRequest request) {
        return gifts.updateStatus(userId(jwt), id, request);
    }

    @GetMapping("/gifts/{id}/expenses")
    public ExpensePageResponse listExpenses(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return gifts.listExpenses(userId(jwt), id, page == null ? 0 : page, size == null ? 20 : size);
    }

    @PostMapping("/gifts/{id}/expenses")
    @ResponseStatus(HttpStatus.CREATED)
    public ExpenseResponse createExpense(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @RequestHeader("Idempotency-Key")
            @jakarta.validation.constraints.NotBlank(message = "Thiếu khóa chống ghi trùng.")
            @jakarta.validation.constraints.Size(max = 100, message = "Khóa chống ghi trùng tối đa 100 ký tự.")
                    String idempotencyKey,
            @Valid @RequestBody ExpenseCreateRequest request) {
        return gifts.createExpense(userId(jwt), id, idempotencyKey, request);
    }

    @GetMapping("/gifts/{id}/expenses/{expenseId}")
    public ExpenseResponse getExpense(
            @AuthenticationPrincipal Jwt jwt, @PathVariable long id, @PathVariable long expenseId) {
        return gifts.getExpense(userId(jwt), id, expenseId);
    }

    @PatchMapping("/gifts/{id}/expenses/{expenseId}")
    public ExpenseResponse updateExpense(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @PathVariable long expenseId,
            @Valid @RequestBody ExpenseUpdateRequest request) {
        return gifts.updateExpense(userId(jwt), id, expenseId, request);
    }

    @DeleteMapping("/gifts/{id}/expenses/{expenseId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteExpense(
            @AuthenticationPrincipal Jwt jwt, @PathVariable long id, @PathVariable long expenseId) {
        gifts.deleteExpense(userId(jwt), id, expenseId);
    }

    private static long userId(Jwt jwt) {
        return Long.parseLong(jwt.getSubject());
    }
}
