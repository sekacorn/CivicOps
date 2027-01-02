package org.civicops.core;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.civicops.core.admin.AccountLinks;
import org.civicops.core.audit.AuditLog;
import org.civicops.core.notifications.Inbox;
import org.civicops.core.security.RefreshTokenRetention;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.transaction.TransactionSystemException;

class RetentionJobsTest {
  private final RefreshTokenRetention tokens = mock(RefreshTokenRetention.class);
  private final AccountLinks links = mock(AccountLinks.class);
  private final Inbox inbox = mock(Inbox.class);
  private final AuditLog audit = mock(AuditLog.class);
  private final RetentionJobs jobs = new RetentionJobs(tokens, links, inbox, audit);
  private final Logger logger = (Logger) LoggerFactory.getLogger(RetentionJobs.class);
  private final ListAppender<ILoggingEvent> events = new ListAppender<>();

  @BeforeEach
  void capture() {
    events.start();
    logger.addAppender(events);
  }

  @AfterEach
  void release() {
    logger.detachAppender(events);
    events.stop();
  }

  @Test
  void reportsCountsIncludingEmptyRuns() {
    when(tokens.prune()).thenReturn(1000);
    when(links.prune()).thenReturn(0);
    when(inbox.deadlines()).thenReturn(3);
    when(audit.expire()).thenReturn(5);

    jobs.refreshTokens();
    jobs.accountLinks();
    jobs.notifications();
    jobs.auditEvents();

    assertThat(events.list)
        .extracting(ILoggingEvent::getFormattedMessage)
        .containsExactly(
            "retention job=refresh_token outcome=success deleted=1000",
            "retention job=account_link outcome=success deleted=0",
            "retention job=notification outcome=success deleted=3",
            "retention job=audit_event outcome=success deleted=5");
  }

  @Test
  void failedCommitSignalsFailureWithoutLoggingRowDataAndNextRunCanRecover() {
    when(tokens.prune())
        .thenThrow(new TransactionSystemException("private row contents"))
        .thenReturn(1);

    assertThatIllegalStateException()
        .isThrownBy(jobs::refreshTokens)
        .withMessage("Retention cleanup failed for refresh_token")
        .withNoCause();
    jobs.refreshTokens();

    assertThat(events.list)
        .extracting(ILoggingEvent::getFormattedMessage)
        .containsExactly(
            "retention job=refresh_token outcome=failed error=TransactionSystemException",
            "retention job=refresh_token outcome=success deleted=1");
    assertThat(events.list.getFirst().getThrowableProxy()).isNull();
  }
}
