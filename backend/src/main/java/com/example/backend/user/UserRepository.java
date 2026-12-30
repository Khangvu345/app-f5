package com.example.backend.user;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import jakarta.persistence.LockModeType;

public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmail(String email);

    interface ActiveSession {
        String getRole();
        long getResetVersion();
    }

    @Query("""
            select u.role as role, u.resetVersion as resetVersion from User u
            where u.id = :id and u.status = 'ACTIVE'
            """)
    Optional<ActiveSession> findActiveSession(long id);

    @Query("""
            select u from User u left join fetch u.settings s
            where (:role is null or u.role = :role) and (:status is null or u.status = :status)
              and (:plan is null or coalesce(s.planType, 'FREE') = :plan)
              and (:search = '' or locate(lower(:search), lower(u.email)) > 0
                or locate(lower(:search), lower(coalesce(s.displayName, u.fullName))) > 0)
            order by u.id
            """)
    org.springframework.data.domain.Page<User> listForAdmin(String search, String role, String status, String plan,
            org.springframework.data.domain.Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findByIdForUpdate(Long id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.email = :email")
    Optional<User> findByEmailForUpdate(String email);

    boolean existsByEmail(String email);
}
