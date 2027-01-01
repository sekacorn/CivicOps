package org.civicops.core.audit;

import java.time.*;
import java.util.*;
import org.civicops.core.security.CivicOpsPrincipal;
import org.civicops.events.EventCancelled;
import org.civicops.events.WaitlistPromoted;
import org.civicops.volunteers.VolunteerLinked;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.web.context.request.*;

@Service
public class AuditLog {
  public enum Action {
    ACCOUNT_CREATED,
    ACCOUNT_SUSPENDED,
    ACCOUNT_RESTORED,
    EMAIL_VERIFIED,
    PASSWORD_CHANGED,
    PASSWORD_RESET,
    ORGANIZATION_CREATED,
    ORGANIZATION_SUSPENDED,
    ORGANIZATION_RESTORED,
    MEMBER_ADDED,
    MEMBER_INVITED,
    INVITE_REVOKED,
    MEMBER_REMOVED,
    MEMBER_RESTORED,
    MEMBER_ROLE_CHANGED,
    ADMIN_GRANTED,
    ADMIN_REVOKED,
    EVENT_CANCELLED,
    WAITLIST_PROMOTED,
    VOLUNTEER_LINKED,
    ACCESS_DENIED
  }

  private final JdbcTemplate db;
  private final Clock clock;
  private final int days;

  public AuditLog(
      JdbcTemplate db, Clock clock, @Value("${civicops.audit.retention-days:365}") int days) {
    if (days < 1) throw new IllegalArgumentException("Audit retention must be positive");
    this.db = db;
    this.clock = clock;
    this.days = days;
  }

  @Transactional(propagation = Propagation.MANDATORY)
  public void record(UUID org, Action action, UUID target) {
    append(org, action, target, "SUCCESS");
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void denied(UUID org, UUID target) {
    append(org, Action.ACCESS_DENIED, target, "DENIED");
  }

  private void append(UUID org, Action action, UUID target, String outcome) {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    UUID actor =
        auth != null && auth.getPrincipal() instanceof CivicOpsPrincipal p ? p.userId() : null;
    RequestAttributes request = RequestContextHolder.getRequestAttributes();
    String key = AuditLog.class.getName();
    UUID correlation =
        request == null ? null : (UUID) request.getAttribute(key, RequestAttributes.SCOPE_REQUEST);
    if (correlation == null) {
      correlation = UUID.randomUUID();
      if (request != null) request.setAttribute(key, correlation, RequestAttributes.SCOPE_REQUEST);
    }
    db.update(
        "insert into audit_event(actor_id,organization_id,action,target_id,outcome,correlation_id) values(?,?,?,?,?,?)",
        actor,
        org,
        action.name(),
        target,
        outcome,
        correlation);
  }

  @EventListener
  public void cancelled(EventCancelled e) {
    record(e.organizationId(), Action.EVENT_CANCELLED, e.eventId());
  }

  @EventListener
  public void promoted(WaitlistPromoted e) {
    record(e.organizationId(), Action.WAITLIST_PROMOTED, e.registrationId());
  }

  @EventListener
  public void linked(VolunteerLinked e) {
    record(e.organizationId(), Action.VOLUNTEER_LINKED, e.volunteerId());
  }

  @Scheduled(cron = "0 10 2 * * *", zone = "UTC")
  @Transactional
  public void expire() {
    var until = clock.instant().minus(Duration.ofDays(days));
    db.queryForObject(
        "select set_config('civicops.audit_cutoff',?,true)", String.class, until.toString());
    db.update("delete from audit_event where occurred_at < ?", java.sql.Timestamp.from(until));
  }
}
