package com.example.backend.recipient;

import static com.example.backend.recipient.RecipientDtos.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

import java.time.Instant;
import java.util.Optional;

import com.example.backend.common.ApiException;
import com.example.backend.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class RecipientServiceTest {

    private final RecipientRepository repository = mock(RecipientRepository.class);
    private final UserService users = mock(UserService.class);
    private final RecipientService service = new RecipientService(repository, users);

    @BeforeEach
    void setUp() {
        when(repository.findRecipient(7L, 12L)).thenReturn(Optional.of(recipient("12", 29, 2, 2000)));
        when(repository.findRecipientForUpdate(7L, 12L)).thenReturn(Optional.of(recipient("12", 29, 2, 2000)));
    }

    @Test
    void createRejectsImpossibleBirthdayBeforeWriting() {
        RecipientCreateRequest request = new RecipientCreateRequest(
                "Lan", Relationship.FRIEND, null, null, 31, 2, 2000, null, false);

        assertThatThrownBy(() -> service.create(7L, request))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(error.getCode()).isEqualTo("VALIDATION_ERROR");
                });
        verify(repository, never()).insertRecipient(anyLong(), any(), anyString());
    }

    @Test
    void rejectsBirthYearOutsideDatabaseRangeEvenWithoutDayAndMonth() {
        RecipientCreateRequest request = new RecipientCreateRequest(
                "Lan", Relationship.FRIEND, null, null, null, null, 40000, null, false);
        assertThatThrownBy(() -> service.create(7L, request))
                .isInstanceOfSatisfying(ApiException.class, error ->
                        assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        verify(repository, never()).insertRecipient(anyLong(), any(), anyString());
    }

    @Test
    void createAllowsLeapDayWithoutKnownYearAndPreservesLargeServerIdAsString() {
        long id = 9_007_199_254_740_993L;
        RecipientCreateRequest request = new RecipientCreateRequest(
                "Lan", Relationship.FRIEND, null, null, 29, 2, null, null, false);
        RecipientResponse inserted = recipient(Long.toString(id), 29, 2, null);
        when(repository.insertRecipient(7L, request, "Lan")).thenReturn(id);
        when(repository.findRecipient(7L, id)).thenReturn(Optional.of(inserted));

        RecipientResponse response = service.create(7L, request);

        assertThat(response.id()).isEqualTo("9007199254740993");
        verify(repository).insertRecipient(7L, request, "Lan");
    }

    @Test
    void updateMergesPartialBirthdayAndRejectsInvalidCombinationWithoutWriting() {
        RecipientUpdateRequest request = new RecipientUpdateRequest(
                null, null, null, null, 31, null, null, null, null);

        assertThatThrownBy(() -> service.update(7L, 12L, request))
                .isInstanceOfSatisfying(ApiException.class, error ->
                        assertThat(error.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST));
        verify(repository, never()).updateRecipient(anyLong(), anyLong(), any());
    }

    @Test
    void updatePreservesUnsentFieldsAndIncrementsVersion() {
        RecipientUpdateRequest request = new RecipientUpdateRequest(
                "Lan Anh", null, null, null, null, null, null, null, null);
        RecipientResponse updated = new RecipientResponse(
                "12", "Lan Anh", Relationship.FRIEND, null, null, 29, 2, 2000, null,
                false, 2, Instant.EPOCH, Instant.EPOCH);
        when(repository.findRecipient(7L, 12L)).thenReturn(Optional.of(updated));

        RecipientResponse response = service.update(7L, 12L, request);

        assertThat(response.name()).isEqualTo("Lan Anh");
        assertThat(response.relationship()).isEqualTo(Relationship.FRIEND);
        assertThat(response.birthDay()).isEqualTo(29);
        assertThat(response.birthMonth()).isEqualTo(2);
        assertThat(response.birthYear()).isEqualTo(2000);
        assertThat(response.version()).isEqualTo(2);
        verify(repository).updateRecipient(7L, 12L, response);
    }

    @Test
    void updatePreferenceCanChangeOnlyActiveFlag() {
        PreferenceResponse current = new PreferenceResponse(
                "31", "12", "Đồ uống", "Trà", Polarity.LIKE, PreferenceSource.USER,
                null, true, Instant.EPOCH, Instant.EPOCH);
        when(repository.findPreference(7L, 12L, 31L, true)).thenReturn(Optional.of(current));
        when(repository.findPreference(7L, 12L, 31L, false)).thenAnswer(invocation -> Optional.of(
                new PreferenceResponse("31", "12", "Đồ uống", "Trà", Polarity.LIKE, PreferenceSource.USER,
                        null, false, Instant.EPOCH, Instant.EPOCH)));

        PreferenceResponse response = service.updatePreference(
                7L, 12L, 31L, new PreferenceUpdateRequest(null, null, false, null));

        assertThat(response.isActive()).isFalse();
        assertThat(response.value()).isEqualTo("Trà");
        verify(repository).updatePreference(eq(31L), argThat(updated ->
                !updated.isActive() && updated.value().equals("Trà")));
    }

    @Test
    void recipientOwnedByAnotherUserIsReportedAsNotFound() {
        when(repository.findRecipient(8L, 12L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> service.get(8L, 12L))
                .isInstanceOfSatisfying(ApiException.class, error -> {
                    assertThat(error.getStatus()).isEqualTo(HttpStatus.NOT_FOUND);
                    assertThat(error.getCode()).isEqualTo("NOT_FOUND");
                });
    }

    private static RecipientResponse recipient(String id, Integer day, Integer month, Integer year) {
        return new RecipientResponse(id, "Lan", Relationship.FRIEND, null, null, day, month, year,
                null, false, 1, Instant.EPOCH, Instant.EPOCH);
    }
}
