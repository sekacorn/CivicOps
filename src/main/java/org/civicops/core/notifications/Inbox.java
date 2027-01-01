package org.civicops.core.notifications;

import java.time.*;
import java.util.*;
import org.civicops.core.admin.Delivery;
import org.civicops.events.*;
import org.civicops.shared.exception.BusinessRuleException;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class Inbox {
  private final JdbcTemplate db;
  private final Delivery delivery;

  public Inbox(JdbcTemplate db, Delivery delivery) {
    this.db = db;
    this.delivery = delivery;
  }

  private static final String RECIPIENTS =
      """
   from organization_membership m
   join organization o on o.id=m.organization_id and o.active
   join app_user u on u.id=m.user_id and u.active
   left join notification_preference p using (organization_id,user_id)
   """;
  private static final String EVENT_ROLES =
      "m.role in ('ORG_ADMIN','EVENT_COORDINATOR','PROGRAM_MANAGER','VOLUNTEER_COORDINATOR','GRANT_MANAGER','DONATION_MANAGER','VIEWER','VOLUNTEER')";
  private static final String GRANT_ROLES =
      "m.role in ('ORG_ADMIN','GRANT_MANAGER','PROGRAM_MANAGER','VIEWER')";
  private static final String SELECT_RECIPIENTS =
      """
   insert into notification(organization_id,user_id,next_attempt,kind,target_id,source_key)
   select m.organization_id,m.user_id,case when p.email and u.email_verified then now() end,
   """;
  private static final String VISIBLE =
      " ((n.kind='GRANT_DEADLINE' and "
          + GRANT_ROLES
          + ") or (n.kind<>'GRANT_DEADLINE' and "
          + EVENT_ROLES
          + "))";

  @EventListener
  public void promoted(WaitlistPromoted e) {
    if (e.userId() == null) return;
    db.update(
        SELECT_RECIPIENTS
            + "'WAITLIST_PROMOTED',?,? "
            + RECIPIENTS
            + " where m.active and m.organization_id=? and m.user_id=? and coalesce(p.events,true) and "
            + EVENT_ROLES
            + " on conflict do nothing",
        e.eventId(),
        e.registrationId().toString(),
        e.organizationId(),
        e.userId());
  }

  @EventListener
  public void cancelled(EventCancelled e) {
    db.update(
        SELECT_RECIPIENTS
            + "'EVENT_CANCELLED',?,? "
            + RECIPIENTS
            + " join event_registration r on r.organization_id=m.organization_id and r.registered_user_id=m.user_id where m.active and m.organization_id=? and r.event_id=? and r.status in ('REGISTERED','WAITLISTED') and coalesce(p.events,true) and "
            + EVENT_ROLES
            + " on conflict do nothing",
        e.eventId(),
        e.eventId().toString(),
        e.organizationId(),
        e.eventId());
  }

  @Scheduled(initialDelay = 60000, fixedDelay = 3600000)
  @Transactional
  public void deadlines() {
    db.update(
        SELECT_RECIPIENTS
            + "'GRANT_DEADLINE',g.id,concat(g.id,':',g.reporting_deadline) "
            + RECIPIENTS
            + " join grant_record g on g.organization_id=m.organization_id where m.active and coalesce(p.deadlines,true) and g.status in ('AWARDED','ACTIVE','CLOSED') and g.reporting_deadline between current_date and current_date+30 and "
            + GRANT_ROLES
            + " on conflict do nothing");
    db.update("delete from notification where created_at<now()-interval '90 days'");
  }

  public record Notice(long id, String kind, UUID targetId, Instant createdAt, boolean read) {}

  public record Preferences(
      boolean events, boolean deadlines, boolean email, boolean emailAvailable) {}

  public record Feed(List<Notice> items, boolean more, Preferences preferences) {}

  public Feed list(UUID org, UUID user, int page) {
    var rows =
        db.query(
            "select n.* "
                + RECIPIENTS
                + " join notification n on n.user_id=m.user_id and n.organization_id=m.organization_id where m.active and m.organization_id=? and m.user_id=? and "
                + VISIBLE
                + " order by n.id desc limit 21 offset ?",
            (r, i) ->
                new Notice(
                    r.getLong("id"),
                    r.getString("kind"),
                    r.getObject("target_id", UUID.class),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("read_at") != null),
            org,
            user,
            Math.max(0, page) * 20L);
    return new Feed(rows.stream().limit(20).toList(), rows.size() > 20, preferences(org, user));
  }

  private Preferences preferences(UUID org, UUID user) {
    return db.queryForObject(
        "select coalesce(p.events,true), coalesce(p.deadlines,true), coalesce(p.email,false), u.email_verified "
            + RECIPIENTS
            + " where m.active and m.organization_id=? and m.user_id=?",
        (r, i) ->
            new Preferences(
                r.getBoolean(1),
                r.getBoolean(2),
                r.getBoolean(3),
                r.getBoolean(4) && delivery.configured()),
        org,
        user);
  }

  @Transactional
  public void save(UUID org, UUID user, boolean events, boolean deadlines, boolean email) {
    if (email && !preferences(org, user).emailAvailable())
      throw new BusinessRuleException(
          "EMAIL_UNAVAILABLE", "Verify your email and check mail delivery settings.");
    db.update(
        "insert into notification_preference(organization_id,user_id,events,deadlines,email) values(?,?,?,?,?) on conflict (organization_id,user_id) do update set events=excluded.events,deadlines=excluded.deadlines,email=excluded.email",
        org,
        user,
        events,
        deadlines,
        email);
    db.update(
        "update notification set next_attempt=null where organization_id=? and user_id=? and (not ? or (kind='GRANT_DEADLINE' and not ?) or (kind<>'GRANT_DEADLINE' and not ?))",
        org,
        user,
        email,
        deadlines,
        events);
  }

  public void read(UUID org, UUID user, long id) {
    db.update(
        "update notification n set read_at=coalesce(read_at,now()), next_attempt=null from organization_membership m where n.id=? and n.organization_id=? and n.user_id=? and m.organization_id=n.organization_id and m.user_id=n.user_id and m.active and "
            + VISIBLE,
        id,
        org,
        user);
  }

  private record Alert(long id, String address, int attempts) {}

  // One row per transaction. Other workers skip locked rows. Delivery retries never duplicate inbox
  // items.
  @Scheduled(fixedDelay = 5000)
  @Transactional
  public void deliver() {
    if (!delivery.configured()) return;
    var alerts =
        db.query(
            "select n.id,u.email,n.attempts "
                + RECIPIENTS
                + " join notification n on n.organization_id=m.organization_id and n.user_id=m.user_id where m.active and p.email and u.email_verified and n.next_attempt<=now() and n.read_at is null and "
                + VISIBLE
                + " order by n.next_attempt,n.id limit 1 for update of n skip locked",
            (r, i) -> new Alert(r.getLong(1), r.getString(2), r.getInt(3)));
    for (var a : alerts) {
      boolean stop = delivery.alert(a.address) || a.attempts >= 4;
      db.update(
          "update notification set attempts=attempts+1,next_attempt=case when ? then null else now()+? * interval '1 minute' end where id=?",
          stop,
          1 << a.attempts,
          a.id);
    }
  }
}
