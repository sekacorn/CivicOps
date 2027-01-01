package org.civicops.events.event;

import jakarta.persistence.LockModeType;
import java.util.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface EventRecordRepository
    extends JpaRepository<EventRecord, UUID>, JpaSpecificationExecutor<EventRecord> {
  Optional<EventRecord> findByIdAndOrganizationId(UUID id, UUID organizationId);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select e from EventRecord e where e.id=:id and e.organization.id=:organizationId")
  Optional<EventRecord> findLockedByIdAndOrganizationId(
      @Param("id") UUID id, @Param("organizationId") UUID organizationId);

  long countByOrganizationIdAndStatus(UUID orgId, EventStatus status);

  List<EventRecord> findByOrganizationIdAndStartDateTimeBetween(
      UUID orgId, java.time.Instant from, java.time.Instant to);

  interface AttendanceCounts {
    EventRecord getEvent();

    long getSeated();

    long getWaiting();
  }

  @Query(
      """
      select e as event,
          sum(case when r.status in (REGISTERED, ATTENDED) then 1 else 0 end) as seated,
          sum(case when r.status = WAITLISTED then 1 else 0 end) as waiting
      from EventRecord e
      left join EventRegistration r on r.event = e
      where e.organization.id = :org and e.startDateTime >= :from and e.startDateTime < :until
      group by e
      """)
  List<AttendanceCounts> attendanceCounts(
      @Param("org") UUID org,
      @Param("from") java.time.Instant from,
      @Param("until") java.time.Instant until);
}
