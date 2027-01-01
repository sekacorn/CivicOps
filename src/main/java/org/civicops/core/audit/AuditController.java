package org.civicops.core.audit;

import java.time.*;
import java.util.*;
import org.civicops.core.admin.PlatformAccess;
import org.civicops.core.membership.Role;
import org.civicops.core.security.*;
import org.civicops.shared.web.PageResponse;
import org.springframework.data.domain.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class AuditController {
  private final JdbcTemplate db;
  private final PlatformAccess platform;
  private final OrganizationAccessService access;
  private final CurrentUserProvider current;

  public AuditController(
      JdbcTemplate db,
      PlatformAccess platform,
      OrganizationAccessService access,
      CurrentUserProvider current) {
    this.db = db;
    this.platform = platform;
    this.access = access;
    this.current = current;
  }

  public record Entry(
      long id,
      Instant occurredAt,
      UUID actorId,
      String action,
      UUID targetId,
      String outcome,
      UUID correlationId) {}

  @GetMapping({"/platform/audit", "/organizations/{organizationId}/audit"})
  public PageResponse<Entry> list(
      @PathVariable(required = false) UUID organizationId,
      @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to,
      @RequestParam(required = false) AuditLog.Action action,
      @RequestParam(defaultValue = "0") int page) {
    if (organizationId == null) platform.require();
    else access.requireRole(current.currentUserId(), organizationId, Role.ORG_ADMIN);
    var args = new ArrayList<Object>();
    String where = " where organization_id is null";
    if (organizationId != null) {
      where = " where organization_id=?";
      args.add(organizationId);
    }
    if (action != null) {
      where += " and action=?";
      args.add(action.name());
    }
    if (from != null) {
      where += " and occurred_at>=?";
      args.add(from.atStartOfDay().atOffset(ZoneOffset.UTC));
    }
    if (to != null) {
      where += " and occurred_at<?";
      args.add(to.plusDays(1).atStartOfDay().atOffset(ZoneOffset.UTC));
    }
    long total =
        db.queryForObject("select count(*) from audit_event" + where, Long.class, args.toArray());
    var paging = PageRequest.of(Math.max(0, page), 25);
    args.add(paging.getOffset());
    var entries =
        db.query(
            "select * from audit_event"
                + where
                + " order by occurred_at desc,id desc limit 25 offset ?",
            (r, i) ->
                new Entry(
                    r.getLong("id"),
                    r.getTimestamp("occurred_at").toInstant(),
                    r.getObject("actor_id", UUID.class),
                    r.getString("action"),
                    r.getObject("target_id", UUID.class),
                    r.getString("outcome"),
                    r.getObject("correlation_id", UUID.class)),
            args.toArray());
    return PageResponse.from(new PageImpl<>(entries, paging, total));
  }
}
