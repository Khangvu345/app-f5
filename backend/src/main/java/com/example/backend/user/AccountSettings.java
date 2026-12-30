package com.example.backend.user;

import jakarta.persistence.*;

@Entity
@Table(name = "user_settings")
class AccountSettings {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "display_name", nullable = false, length = 100)
    private String displayName;

    @Column(name = "plan_type", nullable = false, length = 20)
    private String planType = "FREE";

    protected AccountSettings() {}

    AccountSettings(User user, String displayName) {
        this.user = user;
        this.displayName = displayName;
    }

    String getDisplayName() { return displayName; }
    String getPlanType() { return planType; }
    void setPlanType(String planType) { this.planType = planType; }
    void setDisplayName(String displayName) { this.displayName = displayName; }
}
