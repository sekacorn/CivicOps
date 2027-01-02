package org.civicops.events;

import static org.assertj.core.api.Assertions.assertThat;
import static org.civicops.events.event.EventStatus.*;
import static org.mockito.Mockito.*;

import java.time.*;
import java.util.List;
import java.util.UUID;
import org.civicops.core.organization.Organization;
import org.civicops.core.user.User;
import org.civicops.donations.reporting.DonationReportingService;
import org.civicops.events.event.*;
import org.civicops.events.event.EventRecordRepository.AttendanceCounts;
import org.civicops.events.registration.EventRegistrationRepository;
import org.civicops.events.reporting.EventReportingService;
import org.junit.jupiter.api.Test;

class EventReportingServiceTest {
  private static final Instant NOW = Instant.parse("2027-02-03T12:00:00Z");
  private final UUID org = UUID.randomUUID();
  private final EventRecordRepository events = mock(EventRecordRepository.class);
  private final EventReportingService reports =
      new EventReportingService(
          events,
          mock(EventRegistrationRepository.class),
          mock(DonationReportingService.class),
          Clock.fixed(NOW, ZoneOffset.UTC));

  @Test
  void separatesHistoricalEventsFromUpcomingAndOpenEventsInTheSameUtcRange() {
    LocalDate day = LocalDate.ofInstant(NOW, ZoneOffset.UTC);
    Instant future = NOW.plusSeconds(60);
    var selected =
        List.of(
            event(DRAFT, future, null),
            event(PUBLISHED, future, null),
            event(REGISTRATION_OPEN, future, NOW),
            event(REGISTRATION_OPEN, future, NOW.minusNanos(1)),
            event(REGISTRATION_CLOSED, future, null),
            event(COMPLETED, future, null),
            event(CANCELLED, future, null),
            event(REGISTRATION_OPEN, NOW.minusSeconds(7200), null));
    when(events.attendanceCounts(
            org, Instant.parse("2027-02-03T00:00:00Z"), Instant.parse("2027-02-04T00:00:00Z")))
        .thenReturn(selected);

    var summary = reports.summary(org, day, day);
    assertThat(summary.totalEvents()).isEqualTo(8);
    assertThat(summary.upcomingEvents()).isEqualTo(4);
    assertThat(summary.completedEvents()).isOne();
    assertThat(summary.openRegistrationEvents()).isOne();
    assertThat(summary.unlimitedEvents()).isOne();
  }

  @Test
  void eventStartingNowIsInProgressAndEventEndingNowIsNoLongerOpen() {
    var started = event(REGISTRATION_OPEN, NOW, null);
    var ended = event(REGISTRATION_OPEN, NOW.minusSeconds(3600), null);
    when(events.attendanceCounts(eq(org), any(), any())).thenReturn(List.of(started, ended));

    var summary = reports.summary(org);
    assertThat(summary.totalEvents()).isEqualTo(2);
    assertThat(summary.upcomingEvents()).isZero();
    assertThat(summary.openRegistrationEvents()).isOne();
    assertThat(summary.unlimitedEvents()).isOne();
  }

  private AttendanceCounts event(EventStatus status, Instant start, Instant deadline) {
    var event =
        new EventRecord(
            mock(Organization.class),
            mock(User.class),
            "Cleanup",
            null,
            EventType.COMMUNITY_OUTREACH,
            null,
            start,
            start.plusSeconds(3600),
            null,
            true,
            deadline,
            false,
            null,
            null);
    if (status == CANCELLED) event.transition(CANCELLED);
    else {
      for (EventStatus step :
          List.of(PUBLISHED, REGISTRATION_OPEN, REGISTRATION_CLOSED, COMPLETED)) {
        if (event.getStatus() == status) break;
        event.transition(step);
      }
    }
    var counts = mock(AttendanceCounts.class);
    when(counts.getEvent()).thenReturn(event);
    return counts;
  }
}
