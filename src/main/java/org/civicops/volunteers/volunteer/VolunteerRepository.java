package org.civicops.volunteers.volunteer;

import jakarta.persistence.LockModeType;
import java.util.*;
import org.civicops.volunteers.volunteer.dto.LinkableMember;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface VolunteerRepository
    extends JpaRepository<Volunteer, UUID>, JpaSpecificationExecutor<Volunteer> {
  Optional<Volunteer> findByIdAndOrganizationId(UUID id, UUID organizationId);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select v from Volunteer v where v.id = :id and v.organization.id = :orgId")
  Optional<Volunteer> findForLink(@Param("id") UUID id, @Param("orgId") UUID orgId);

  @Query(
      """
      select new org.civicops.volunteers.volunteer.dto.LinkableMember(u.id, u.firstName, u.lastName)
      from OrganizationMembership m join m.user u
      where m.organization.id = :orgId and m.organization.active = true
        and m.active = true and u.active = true and m.role = org.civicops.core.membership.Role.VOLUNTEER
        and not exists (select v.id from Volunteer v where v.organization.id = :orgId and v.user = u)
      order by u.lastName, u.firstName, u.id
      """)
  List<LinkableMember> linkableMembers(@Param("orgId") UUID orgId);

  @EntityGraph(attributePaths = "skills")
  Optional<Volunteer> findByOrganizationIdAndUserId(UUID organizationId, UUID userId);

  boolean existsByOrganizationIdAndEmail(UUID organizationId, String email);

  boolean existsByOrganizationIdAndEmailAndIdNot(UUID organizationId, String email, UUID id);

  boolean existsByOrganizationIdAndUserId(UUID organizationId, UUID userId);

  Page<Volunteer> findByOrganizationId(UUID organizationId, Pageable pageable);

  Page<Volunteer> findByOrganizationIdAndStatus(
      UUID organizationId, VolunteerStatus status, Pageable pageable);

  long countByOrganizationIdAndStatus(UUID organizationId, VolunteerStatus status);
}
