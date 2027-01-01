package org.civicops.core.membership;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface OrganizationMembershipRepository
    extends JpaRepository<OrganizationMembership, UUID> {
  boolean existsByOrganizationIdAndUserId(UUID organizationId, UUID userId);

  @Query(
      "select m from OrganizationMembership m where m.organization.id=?1 and m.user.id=?2 and m.active=true and m.organization.active=true and m.user.active=true")
  Optional<OrganizationMembership> findByOrganizationIdAndUserIdAndActiveTrue(
      UUID organizationId, UUID userId);

  List<OrganizationMembership> findAllByOrganizationId(UUID organizationId);

  @Query(
      "select membership from OrganizationMembership membership join fetch membership.organization "
          + "where membership.user.id = :userId and membership.active = true and membership.organization.active = true")
  List<OrganizationMembership> findActiveOrganizationsForUser(@Param("userId") UUID userId);
}
