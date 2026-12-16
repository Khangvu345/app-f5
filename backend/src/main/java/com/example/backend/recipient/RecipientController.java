package com.example.backend.recipient;

import static com.example.backend.recipient.RecipientDtos.*;

import jakarta.validation.Valid;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Profile("!mobile-cloud")
@RequestMapping("/api/v1/recipients")
public class RecipientController {

    private final RecipientService recipients;

    public RecipientController(RecipientService recipients) {
        this.recipients = recipients;
    }

    @GetMapping
    public RecipientPageResponse list(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Relationship relationship,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return recipients.list(userId(jwt), search, relationship, page == null ? 0 : page, size == null ? 20 : size);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public RecipientResponse create(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody RecipientCreateRequest request) {
        return recipients.create(userId(jwt), request);
    }

    @GetMapping("/{id}")
    public RecipientResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return recipients.get(userId(jwt), id);
    }

    @PatchMapping("/{id}")
    public RecipientResponse update(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @Valid @RequestBody RecipientUpdateRequest request) {
        return recipients.update(userId(jwt), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        recipients.delete(userId(jwt), id);
    }

    @GetMapping("/{id}/preferences")
    public PreferencePageResponse listPreferences(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @RequestParam(required = false) Polarity polarity,
            @RequestParam(defaultValue = "false") boolean includeInactive,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size) {
        return recipients.listPreferences(userId(jwt), id, polarity, includeInactive,
                page == null ? 0 : page, size == null ? 20 : size);
    }

    @PostMapping("/{id}/preferences")
    @ResponseStatus(HttpStatus.CREATED)
    public PreferenceResponse createPreference(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @Valid @RequestBody PreferenceCreateRequest request) {
        return recipients.createPreference(userId(jwt), id, request);
    }

    @GetMapping("/{id}/preferences/{preferenceId}")
    public PreferenceResponse getPreference(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @PathVariable long preferenceId) {
        return recipients.getPreference(userId(jwt), id, preferenceId);
    }

    @PatchMapping("/{id}/preferences/{preferenceId}")
    public PreferenceResponse updatePreference(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @PathVariable long preferenceId,
            @Valid @RequestBody PreferenceUpdateRequest request) {
        return recipients.updatePreference(userId(jwt), id, preferenceId, request);
    }

    @DeleteMapping("/{id}/preferences/{preferenceId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deletePreference(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable long id,
            @PathVariable long preferenceId) {
        recipients.deletePreference(userId(jwt), id, preferenceId);
    }

    private static long userId(Jwt jwt) {
        return Long.parseLong(jwt.getSubject());
    }
}
