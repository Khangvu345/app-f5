package com.example.backend.auth.reset;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.Optional;

import com.example.backend.auth.RefreshTokenService;
import com.example.backend.common.ApiException;
import com.example.backend.user.User;
import com.example.backend.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PasswordResetService {
    private final SecureRandom random = new SecureRandom();
    private final UserRepository users;
    private final ResetCodes codes;
    private final ResetCodeHash hashes;
    private final PasswordEncoder passwords;
    private final RefreshTokenService sessions;

    public PasswordResetService(UserRepository users, ResetCodes codes, ResetCodeHash hashes,
            PasswordEncoder passwords, RefreshTokenService sessions) {
        this.users = users;
        this.codes = codes;
        this.hashes = hashes;
        this.passwords = passwords;
        this.sessions = sessions;
    }

    record Message(String email, String code) {}

    @Transactional
    public Optional<Message> issue(String email) {
        User user = findAccount(email).orElse(null);
        if (user == null || !codes.maySend(user.getId())) return Optional.empty();

        String code = String.format(Locale.ROOT, "%08d", random.nextInt(100_000_000));
        codes.save(user.getId(), hashes.sign(user, code));
        return Optional.of(new Message(user.getEmail(), code));
    }

    @Transactional
    public boolean confirm(String email, String code, String newPassword) {
        if (newPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PASSWORD",
                    "Mật khẩu tối đa 72 byte khi mã hóa UTF-8.");
        }

        User user = findAccount(email).orElse(null);
        if (user == null) return false;

        String hash = codes.takeAttempt(user.getId()).orElse(null);
        if (hash == null || !matches(hash, hashes.sign(user, code))) return false;

        codes.invalidate(user.getId());
        user.resetPassword(passwords.encode(newPassword));
        sessions.revokeAllForUser(user.getId());
        return true;
    }

    private Optional<User> findAccount(String email) {
        String normalized = email.trim().toLowerCase(Locale.ROOT);
        return users.findByEmailForUpdate(normalized)
                .filter(user -> "ACTIVE".equals(user.getStatus()))
                .filter(User::hasEmailPassword);
    }

    private boolean matches(String expected, String actual) {
        return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.US_ASCII),
                actual.getBytes(StandardCharsets.US_ASCII));
    }
}
