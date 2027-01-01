package org.civicops.core.admin;

import static org.civicops.core.audit.AuditLog.Action.*;

import jakarta.validation.Validator;
import java.util.*;
import org.civicops.core.audit.AuditLog;
import org.civicops.core.membership.Role;
import org.civicops.core.security.*;
import org.civicops.core.user.*;
import org.civicops.core.user.dto.CreateUserRequest;
import org.civicops.shared.exception.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Administration implements ApplicationRunner {
  private final JdbcTemplate db;
  private final PlatformAccess platform;
  private final CurrentUserProvider current;
  private final OrganizationAccessService access;
  private final AuditLog audit;
  private final UserService users;
  private final Validator validator;

  @Value("${CIVICOPS_BOOTSTRAP_EMAIL:}")
  private String bootstrapEmail;

  @Value("${CIVICOPS_BOOTSTRAP_PASSWORD:}")
  private String bootstrapPassword;

  public Administration(
      JdbcTemplate db,
      PlatformAccess platform,
      CurrentUserProvider current,
      OrganizationAccessService access,
      AuditLog audit,
      UserService users,
      Validator validator) {
    this.db = db;
    this.platform = platform;
    this.current = current;
    this.access = access;
    this.audit = audit;
    this.users = users;
    this.validator = validator;
  }

  public void lock() {
    db.queryForObject("select id from administration_lock where id=1 for update", Integer.class);
  }

  public void requireAdmin(UUID org) {
    access.requireRole(current.currentUserId(), org, Role.ORG_ADMIN);
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    if (bootstrapEmail.isBlank() && bootstrapPassword.isBlank()) return;
    lock();
    if (count("select count(*) from app_user where system_admin") > 0) return;
    var request =
        new CreateUserRequest("Platform", "Administrator", bootstrapEmail, bootstrapPassword);
    if (!validator.validate(request).isEmpty()
        || bootstrapPassword.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
      throw new IllegalStateException("Invalid bootstrap account settings");
    // Create only. Never promote an existing public signup by matching its email.
    var account = users.create(request);
    changed(db.update("update app_user set system_admin=true where id=?", account.id()));
    audit.record(null, ADMIN_GRANTED, account.id());
  }

  private long count(String sql, Object... args) {
    return db.queryForObject(sql, Long.class, args);
  }

  private void ensureAdmins(UUID org) {
    if (count(
            "select count(*) from organization_membership m join app_user u on u.id=m.user_id where m.organization_id=? and m.active and u.active and m.role='ORG_ADMIN'",
            org)
        == 0)
      throw new ConflictException(
          "LAST_ADMIN", "Keep at least one active organization administrator.");
  }

  public record Account(
      UUID id, String email, boolean active, boolean systemAdmin, boolean verified) {}

  public record Tenant(UUID id, String name, boolean active) {}

  public record Member(UUID id, String name, Role role, boolean active, boolean userActive) {}

  public record Invitation(UUID id, String email, Role role, java.time.Instant expiresAt) {}

  public List<Account> accounts(int page) {
    platform.require();
    return db.query(
        "select id,email,active,system_admin,email_verified from app_user order by email,id limit 51 offset ?",
        (r, i) ->
            new Account(
                r.getObject(1, UUID.class),
                r.getString(2),
                r.getBoolean(3),
                r.getBoolean(4),
                r.getBoolean(5)),
        offset(page));
  }

  public List<Tenant> tenants(int page) {
    platform.require();
    return db.query(
        "select id,name,active from organization order by name,id limit 51 offset ?",
        (r, i) -> new Tenant(r.getObject(1, UUID.class), r.getString(2), r.getBoolean(3)),
        offset(page));
  }

  public List<Member> members(UUID org, int page) {
    requireAdmin(org);
    return db.query(
        "select m.id,u.first_name || ' ' || u.last_name,m.role,m.active,u.active from organization_membership m join app_user u on u.id=m.user_id where m.organization_id=? order by u.last_name,u.first_name,m.id limit 51 offset ?",
        (r, i) ->
            new Member(
                r.getObject(1, UUID.class),
                r.getString(2),
                Role.valueOf(r.getString(3)),
                r.getBoolean(4),
                r.getBoolean(5)),
        org,
        offset(page));
  }

  public List<Invitation> invitations(UUID org, int page) {
    requireAdmin(org);
    return db.query(
        "select id,email,role,expires_at from account_link where organization_id=? and expires_at>now() order by expires_at,id limit 51 offset ?",
        (r, i) ->
            new Invitation(
                r.getObject(1, UUID.class),
                r.getString(2),
                Role.valueOf(r.getString(3)),
                r.getTimestamp(4).toInstant()),
        org,
        offset(page));
  }

  private long offset(int page) {
    return Math.max(0, page) * 50L;
  }

  private void changed(int count) {
    if (count != 1)
      throw new ConflictException(
          "CHANGE_UNAVAILABLE", "This change is unavailable. Refresh and try again.");
  }

  public enum AccountAction {
    SUSPEND,
    RESTORE,
    GRANT_ADMIN,
    REVOKE_ADMIN
  }

  @Transactional
  public void changeAccount(UUID id, AccountAction action) {
    lock();
    platform.require();
    if (action == AccountAction.GRANT_ADMIN || action == AccountAction.REVOKE_ADMIN) {
      boolean grant = action == AccountAction.GRANT_ADMIN;
      changed(
          db.update(
              "update app_user set system_admin=?,version=version+1,updated_at=now() where id=? and system_admin<>? and (not ? or (active and email_verified))",
              grant,
              id,
              grant,
              grant));
      audit.record(null, grant ? ADMIN_GRANTED : ADMIN_REVOKED, id);
    } else {
      boolean active = action == AccountAction.RESTORE;
      changed(
          db.update(
              "update app_user set active=?,version=version+1,updated_at=now() where id=? and active<>?",
              active,
              id,
              active));
      if (!active) {
        db.queryForList(
                "select organization_id from organization_membership where active and role='ORG_ADMIN' and user_id=?",
                UUID.class,
                id)
            .forEach(this::ensureAdmins);
      }
      audit.record(null, active ? ACCOUNT_RESTORED : ACCOUNT_SUSPENDED, id);
    }
    if (count("select count(*) from app_user where system_admin and active") == 0)
      throw new ConflictException("LAST_ADMIN", "Keep an active platform administrator.");
    invalidate(id);
  }

  void invalidate(UUID id) {
    db.update("update app_user set session_version=session_version+1 where id=?", id);
    db.update(
        "update refresh_token set revoked_at=now() where user_id=? and revoked_at is null", id);
    db.update("delete from account_link where user_id=?", id);
  }

  @Transactional
  public void organization(UUID id, boolean active) {
    lock();
    platform.require();
    changed(
        db.update(
            "update organization set active=?,version=version+1,updated_at=now() where id=? and active<>?",
            active,
            id,
            active));
    if (!active) db.update("delete from account_link where organization_id=?", id);
    audit.record(null, active ? ORGANIZATION_RESTORED : ORGANIZATION_SUSPENDED, id);
  }

  @Transactional
  public void member(UUID org, UUID id, Role role, Boolean active) {
    lock();
    requireAdmin(org);
    if ((role == null) == (active == null) || (role != null && !role.isOrganizationAssignable()))
      throw new BusinessRuleException(
          "INVALID_MEMBER_CHANGE", "Choose one organization role or status.");
    if (role != null) {
      changed(
          db.update(
              "update organization_membership set role=?, version=version+1,updated_at=now() where organization_id=? and id=? and role<>? and active",
              role.name(),
              org,
              id,
              role.name()));
      audit.record(org, MEMBER_ROLE_CHANGED, id);
    } else {
      changed(
          db.update(
              "update organization_membership set active=?,version=version+1,updated_at=now() where organization_id=? and id=? and active<>?",
              active,
              org,
              id,
              active));
      audit.record(org, active ? MEMBER_RESTORED : MEMBER_REMOVED, id);
    }
    ensureAdmins(org);
  }

  @Transactional
  public void revoke(UUID org, UUID id) {
    lock();
    requireAdmin(org);
    changed(db.update("delete from account_link where organization_id=? and id=?", org, id));
    audit.record(org, INVITE_REVOKED, id);
  }
}
