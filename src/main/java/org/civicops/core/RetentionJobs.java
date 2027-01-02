package org.civicops.core;

import java.util.function.IntSupplier;
import org.civicops.core.admin.AccountLinks;
import org.civicops.core.audit.AuditLog;
import org.civicops.core.notifications.Inbox;
import org.civicops.core.security.RefreshTokenRetention;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Keep scheduling outside each worker's transaction so a failed commit cannot report success. */
@Component
public class RetentionJobs {
  private static final Logger log = LoggerFactory.getLogger(RetentionJobs.class);
  private final RefreshTokenRetention tokens;
  private final AccountLinks links;
  private final Inbox inbox;
  private final AuditLog audit;

  public RetentionJobs(
      RefreshTokenRetention tokens, AccountLinks links, Inbox inbox, AuditLog audit) {
    this.tokens = tokens;
    this.links = links;
    this.inbox = inbox;
    this.audit = audit;
  }

  @Scheduled(cron = "30 * * * * *", zone = "UTC")
  public void refreshTokens() {
    monitor("refresh_token", tokens::prune);
  }

  @Scheduled(cron = "0 5 * * * *", zone = "UTC")
  public void accountLinks() {
    monitor("account_link", links::prune);
  }

  @Scheduled(initialDelay = 60000, fixedDelay = 3600000)
  public void notifications() {
    monitor("notification", inbox::deadlines);
  }

  @Scheduled(cron = "0 10 2 * * *", zone = "UTC")
  public void auditEvents() {
    monitor("audit_event", audit::expire);
  }

  private void monitor(String job, IntSupplier cleanup) {
    int deleted;
    try {
      deleted = cleanup.getAsInt();
    } catch (RuntimeException e) {
      // Scheduler error handlers log uncaught exceptions. Database messages may include row data.
      log.error("retention job={} outcome=failed error={}", job, e.getClass().getSimpleName());
      throw new IllegalStateException("Retention cleanup failed for " + job);
    }
    log.info("retention job={} outcome=success deleted={}", job, deleted);
  }
}
