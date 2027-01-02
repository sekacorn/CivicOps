package org.civicops.events;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.civicops.core.organization.Organization;
import org.civicops.core.organization.OrganizationService;
import org.civicops.core.user.User;
import org.civicops.events.event.*;
import org.civicops.events.event.dto.UpdateEventRequest;
import org.civicops.events.registration.*;
import org.civicops.events.registration.dto.CreateRegistrationRequest;
import org.civicops.shared.exception.BusinessRuleException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.context.ApplicationEventPublisher;

class EventRegistrationCutoffTest {
  private static final Instant END = Instant.parse("2031-03-01T14:00:00Z");
  private final UUID orgId = UUID.randomUUID(), eventId = UUID.randomUUID();
  private final Organization organization = mock(Organization.class);
  private final EventRecordRepository records = mock(EventRecordRepository.class);
  private final EventRegistrationRepository registrations = mock(EventRegistrationRepository.class);
  private final ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
  private EventRecord event;
  private EventService events;
  private EventRegistrationService service;

  private void setup(long nanosFromEnd) {
    Clock clock = Clock.fixed(END.plusNanos(nanosFromEnd), ZoneOffset.UTC);
    event =
        spy(
            new EventRecord(
                organization,
                mock(User.class),
                "Cleanup",
                null,
                EventType.OTHER,
                null,
                END.minusSeconds(3600),
                END,
                1,
                true,
                null,
                true,
                null,
                null));
    when(organization.getId()).thenReturn(orgId);
    when(event.getId()).thenReturn(eventId);
    event.transition(EventStatus.PUBLISHED);
    event.transition(EventStatus.REGISTRATION_OPEN);
    when(records.findLockedByIdAndOrganizationId(eventId, orgId)).thenReturn(Optional.of(event));
    OrganizationService orgs = mock(OrganizationService.class);
    when(orgs.requireEntity(orgId)).thenReturn(organization);
    events = new EventService(records, registrations, orgs, null, null, null, clock, publisher);
    service = new EventRegistrationService(registrations, events, orgs, null, clock);
  }

  private EventRegistration entry(RegistrationStatus status) {
    return new EventRegistration(
        organization,
        event,
        null,
        "Guest",
        "guest@example.org",
        null,
        status,
        END.minusSeconds(7200));
  }

  @ParameterizedTest
  @ValueSource(longs = {-1, 0, 1})
  void registrationWithoutDeadlineClosesAtEnd(long offset) {
    setup(offset);
    var request = new CreateRegistrationRequest("Guest", "guest@example.org", null);
    if (offset < 0) {
      when(registrations.save(any(EventRegistration.class)))
          .thenAnswer(call -> call.getArgument(0));
      assertThat(service.register(orgId, eventId, null, request).status())
          .isEqualTo(RegistrationStatus.REGISTERED);
    } else {
      assertThatThrownBy(() -> service.register(orgId, eventId, null, request))
          .isInstanceOfSatisfying(
              BusinessRuleException.class,
              exception ->
                  assertThat(exception.getCode()).isEqualTo("EVENT_NOT_ACCEPTING_REGISTRATIONS"));
      verifyNoInteractions(registrations);
    }
  }

  @ParameterizedTest
  @CsvSource({"-1,true", "0,true", "1,true", "-1,false", "0,false", "1,false"})
  void cancellationRemainsAvailableButPromotionStopsAtEnd(long offset, boolean self) {
    setup(offset);
    UUID id = UUID.randomUUID();
    var seated = entry(RegistrationStatus.REGISTERED);
    var waiting = entry(RegistrationStatus.WAITLISTED);
    when(registrations.waitlisted(eq(eventId), any())).thenReturn(List.of(waiting));
    if (self) {
      when(registrations
              .findFirstByOrganizationIdAndEventIdAndRegisteredUserIdAndStatusInOrderByRegistrationDateDescIdDesc(
                  eq(orgId), eq(eventId), eq(id), any()))
          .thenReturn(Optional.of(seated));
      service.cancelMine(orgId, eventId, id);
    } else {
      when(registrations.findEventId(id, orgId)).thenReturn(Optional.of(eventId));
      when(registrations.findByIdAndOrganizationId(id, orgId)).thenReturn(Optional.of(seated));
      service.cancel(orgId, id);
    }
    assertThat(seated.getStatus()).isEqualTo(RegistrationStatus.CANCELLED);
    assertPromotion(waiting, offset < 0);
  }

  @ParameterizedTest
  @ValueSource(longs = {-1, 0, 1})
  void addingCapacityPromotesOnlyBeforeEnd(long offset) {
    setup(offset);
    var waiting = entry(RegistrationStatus.WAITLISTED);
    when(registrations.countSeated(eventId)).thenReturn(1L);
    when(registrations.waitlisted(eq(eventId), any())).thenReturn(List.of(waiting));
    events.update(orgId, eventId, capacity(2));
    assertPromotion(waiting, offset < 0);
  }

  @Test
  void endDoesNotRemoveCapacityValidation() {
    setup(0);
    when(registrations.countSeated(eventId)).thenReturn(2L);
    assertThatThrownBy(() -> events.update(orgId, eventId, capacity(1)))
        .isInstanceOfSatisfying(
            BusinessRuleException.class,
            exception ->
                assertThat(exception.getCode()).isEqualTo("CAPACITY_BELOW_ACTIVE_REGISTRATIONS"));
  }

  private UpdateEventRequest capacity(int seats) {
    return new UpdateEventRequest(
        null, null, null, null, null, null, seats, null, null, null, null, null);
  }

  private void assertPromotion(EventRegistration waiting, boolean promoted) {
    if (promoted) {
      assertThat(waiting.getStatus()).isEqualTo(RegistrationStatus.REGISTERED);
      verify(publisher).publishEvent(any(WaitlistPromoted.class));
    } else {
      assertThat(waiting.getStatus()).isEqualTo(RegistrationStatus.WAITLISTED);
      verify(registrations, never()).waitlisted(any(), any());
      verifyNoInteractions(publisher);
    }
  }
}
