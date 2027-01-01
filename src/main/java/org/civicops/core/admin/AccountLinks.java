package org.civicops.core.admin;

import static org.civicops.core.audit.AuditLog.Action.*;

import jakarta.validation.Validator;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.civicops.core.audit.AuditLog;
import org.civicops.core.membership.*;
import org.civicops.core.membership.dto.CreateMembershipRequest;
import org.civicops.core.security.CurrentUserProvider;
import org.civicops.core.user.*;
import org.civicops.core.user.dto.CreateUserRequest;
import org.civicops.shared.exception.BusinessRuleException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class AccountLinks {
  private final JdbcTemplate db;
  private final CurrentUserProvider current;
  private final Administration admin;
  private final UserRepository users;
  private final UserService accounts;
  private final OrganizationMembershipService memberships;
  private final PasswordEncoder encoder;
  private final ApplicationEventPublisher events;
  private final Delivery delivery;
  private final Validator validator;
  private final AuditLog audit;
  private final SecureRandom random = new SecureRandom();

  public AccountLinks(
      JdbcTemplate db,
      CurrentUserProvider current,
      Administration admin,
      UserRepository users,
      UserService accounts,
      OrganizationMembershipService memberships,
      PasswordEncoder encoder,
      ApplicationEventPublisher events,
      Delivery delivery,
      Validator validator,
      AuditLog audit) {
    this.db = db;
    this.current = current;
    this.admin = admin;
    this.users = users;
    this.accounts = accounts;
    this.memberships = memberships;
    this.encoder = encoder;
    this.events = events;
    this.delivery = delivery;
    this.validator = validator;
    this.audit = audit;
  }

  private static String digest(String token) {
    try {
      return HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private UUID issue(String purpose, String email, UUID org, Role role, UUID user, int minutes) {
    if (!delivery.configured())
      throw new BusinessRuleException(
          "MAIL_UNAVAILABLE", "An operator must configure email delivery first.");
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    UUID id = UUID.randomUUID();
    db.update(
        "insert into account_link(id,digest,purpose,email,organization_id,role,user_id,expires_at) values(?,?,?,?,?,?,?,now()+? * interval '1 minute')",
        id,
        digest(token),
        purpose,
        email,
        org,
        role == null ? null : role.name(),
        user,
        minutes);
    events.publishEvent(new Delivery.LinkMail(email, purpose, token));
    return id;
  }

  public void invite(UUID org, String address, Role role) {
    admin.lock();
    admin.requireAdmin(org);
    if (!role.isOrganizationAssignable())
      throw new BusinessRuleException("INVALID_ROLE", "Choose an organization role.");
    String email = UserService.normalizeEmail(address);
    if (Boolean.TRUE.equals(
        db.queryForObject(
            "select exists(select 1 from organization_membership m join app_user u on u.id=m.user_id where m.organization_id=? and u.email=?)",
            Boolean.class,
            org,
            email)))
      throw new BusinessRuleException(
          "ALREADY_MEMBER", "This member already has a profile. Check the member list.");
    db.update("delete from account_link where organization_id=? and email=?", org, email);
    UUID invite = issue("INVITE", email, org, role, null, 2880);
    audit.record(org, MEMBER_INVITED, invite);
  }

  public void verify() {
    UUID id = current.currentUserId();
    User user = users.findById(id).orElseThrow(AccountLinks::invalid);
    if (user.isEmailVerified()) return;
    db.update("delete from account_link where user_id=? and purpose='VERIFY'", id);
    issue("VERIFY", user.getEmail(), null, null, id, 60);
  }

  public void recover(String email) {
    if (!delivery.configured()) return;
    users
        .findByEmail(UserService.normalizeEmail(email))
        .filter(User::isActive)
        .ifPresent(
            user -> {
              db.queryForObject(
                  "select id from app_user where id=? for update", UUID.class, user.getId());
              if (Boolean.TRUE.equals(
                  db.queryForObject(
                      "select exists(select 1 from account_link where user_id=? and purpose='RESET' and expires_at>now()+interval '29 minutes')",
                      Boolean.class,
                      user.getId()))) return;
              db.update(
                  "delete from account_link where user_id=? and purpose='RESET'", user.getId());
              issue("RESET", user.getEmail(), null, null, user.getId(), 30);
            });
  }

  private static BusinessRuleException invalid() {
    return new BusinessRuleException(
        "INVALID_LINK", "Check the link and account details, or request a new link.");
  }

  private record Link(UUID id, String purpose, String email, UUID org, UUID user, String role) {}

  public void complete(AdministrationController.Complete request) {
    admin.lock();
    Link link =
        db
            .query(
                "select * from account_link where digest=? and expires_at>clock_timestamp() for update",
                (r, i) ->
                    new Link(
                        r.getObject("id", UUID.class),
                        r.getString("purpose"),
                        r.getString("email"),
                        r.getObject("organization_id", UUID.class),
                        r.getObject("user_id", UUID.class),
                        r.getString("role")),
                digest(request.token()))
            .stream()
            .findFirst()
            .orElseThrow(AccountLinks::invalid);
    if (!link.purpose.equals(request.purpose())) throw invalid();
    db.update("delete from account_link where id=?", link.id);
    if (link.purpose.equals("INVITE")) {
      User account = users.findByEmail(link.email).orElse(null);
      UUID user;
      if (account == null) {
        checkPassword(request.password());
        var signup =
            new CreateUserRequest(
                request.firstName(), request.lastName(), link.email, request.password());
        if (!validator.validate(signup).isEmpty()) throw invalid();
        user = accounts.create(signup).id();
      } else {
        if (!account.isActive()
            || request.password() == null
            || !account.passwordMatches(request.password(), encoder)) throw invalid();
        user = account.getId();
      }
      memberships.create(link.org, new CreateMembershipRequest(user, Role.valueOf(link.role)));
      verifyEmail(user);
    } else {
      var user =
          users.findById(link.user).filter(User::isActive).orElseThrow(AccountLinks::invalid);
      if (link.purpose.equals("RESET")) updatePassword(user.getId(), request.password(), true);
      verifyEmail(link.user);
    }
  }

  private void verifyEmail(UUID id) {
    if (db.update(
            "update app_user set email_verified=true,version=version+1,updated_at=now() where id=? and not email_verified",
            id)
        == 1) audit.record(null, EMAIL_VERIFIED, id);
  }

  public void change(String currentPassword, String password) {
    admin.lock();
    var user = users.findById(current.currentUserId()).orElseThrow(AccountLinks::invalid);
    if (!user.passwordMatches(currentPassword, encoder))
      throw new BusinessRuleException("INCORRECT_PASSWORD", "Check the current password.");
    updatePassword(user.getId(), password, false);
  }

  private void checkPassword(String password) {
    if (password == null
        || password.isBlank()
        || password.length() < 12
        || password.getBytes(StandardCharsets.UTF_8).length > 72)
      throw new BusinessRuleException(
          "PASSWORD_LENGTH", "Use at least 12 characters and at most 72 UTF-8 bytes.");
  }

  private void updatePassword(UUID user, String password, boolean reset) {
    checkPassword(password);
    db.update(
        "update app_user set password_hash=?,version=version+1,updated_at=now() where id=?",
        encoder.encode(password),
        user);
    admin.invalidate(user);
    audit.record(null, reset ? PASSWORD_RESET : PASSWORD_CHANGED, user);
  }

  @Scheduled(cron = "0 5 * * * *", zone = "UTC")
  public void prune() {
    db.update("delete from account_link where expires_at<now()");
  }
}
