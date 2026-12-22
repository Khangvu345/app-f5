package com.example.backend.user;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

@org.hibernate.annotations.DynamicUpdate
@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, length = 255)
    private String email;

    @Column(name = "password_hash")
    private String passwordHash;

    @Column(name = "reset_version", nullable = false)
    private long resetVersion;

    @Column(name = "full_name", nullable = false, length = 100)
    private String fullName;

    @Column(nullable = false, length = 10)
    private String role = "USER";

    @Column(nullable = false, length = 10)
    private String status = "ACTIVE";

    @OneToOne(mappedBy = "user", cascade = CascadeType.ALL, fetch = FetchType.LAZY)
    private AccountSettings settings;

    @Column(name = "auth_provider", nullable = false, length = 20)
    private String authProvider = "EMAIL";

    @Column(name = "provider_subject")
    private String providerSubject;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected User() {
        // required by JPA
    }

    public User(String email, String passwordHash, String fullName) {
        this.email = email;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.settings = new AccountSettings(this, fullName);
    }

    public static User oauth(String email, String fullName, String provider, String subject) {
        User user = new User(email, null, fullName);
        user.authProvider = provider;
        user.providerSubject = subject;
        return user;
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = Instant.now();
    }

    public Long getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public String getFullName() {
        return settings == null ? fullName : settings.getDisplayName();
    }

    public void deleteAccount() {
        this.email = null;
        this.passwordHash = null;
        this.providerSubject = null;
        setFullName("Deleted account");
        this.status = "DELETED";
        this.deletedAt = Instant.now();
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
        if (settings == null) {
            settings = new AccountSettings(this, fullName);
        } else {
            settings.setDisplayName(fullName);
        }
    }

    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }

    public long getResetVersion() {
        return resetVersion;
    }

    public boolean hasEmailPassword() {
        return "EMAIL".equals(authProvider) && passwordHash != null;
    }

    public void resetPassword(String hash) {
        passwordHash = hash;
        resetVersion++;
    }

    public String getRole() {
        return role;
    }

    public String getStatus() {
        return status;
    }

    public String getPlanType() {
        return settings == null ? "FREE" : settings.getPlanType();
    }

    void changePlan(String planType) {
        if (settings == null) settings = new AccountSettings(this, fullName);
        settings.setPlanType(planType);
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
