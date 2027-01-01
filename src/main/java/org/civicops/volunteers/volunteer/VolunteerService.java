package org.civicops.volunteers.volunteer;

import java.util.*;
import java.util.stream.Collectors;
import org.civicops.core.membership.*;
import org.civicops.core.organization.*;
import org.civicops.core.user.*;
import org.civicops.shared.exception.*;
import org.civicops.volunteers.VolunteerLinked;
import org.civicops.volunteers.volunteer.dto.*;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class VolunteerService {
  private final VolunteerRepository volunteers;
  private final OrganizationService organizations;
  private final OrganizationMembershipRepository memberships;
  private final ApplicationEventPublisher events;

  public VolunteerService(
      VolunteerRepository v,
      OrganizationService o,
      OrganizationMembershipRepository m,
      ApplicationEventPublisher events) {
    volunteers = v;
    organizations = o;
    memberships = m;
    this.events = events;
  }

  @Transactional
  public VolunteerDetailResponse create(UUID orgId, CreateVolunteerRequest r) {
    String email = UserService.normalizeEmail(r.email());
    if (volunteers.existsByOrganizationIdAndEmail(orgId, email))
      throw new ConflictException(
          "DUPLICATE_VOLUNTEER_EMAIL",
          "A volunteer with this email already exists in the organization");
    Organization org = organizations.requireEntity(orgId);
    User user = r.userId() == null ? null : eligibleMember(orgId, r.userId());
    Set<String> skills =
        r.skills() == null
            ? Set.of()
            : r.skills().stream()
                .map(String::trim)
                .map(s -> s.toLowerCase(Locale.ROOT))
                .collect(Collectors.toCollection(LinkedHashSet::new));
    Volunteer v =
        new Volunteer(
            org,
            user,
            r.firstName().trim(),
            r.lastName().trim(),
            email,
            clean(r.phone()),
            clean(r.addressLine1()),
            clean(r.addressLine2()),
            clean(r.city()),
            clean(r.state()),
            clean(r.postalCode()),
            upper(r.country()),
            clean(r.emergencyContactName()),
            clean(r.emergencyContactPhone()),
            clean(r.notes()),
            r.status() == null ? VolunteerStatus.APPLICANT : r.status(),
            r.startDate(),
            skills);
    var saved = volunteers.save(v);
    if (user != null) events.publishEvent(new VolunteerLinked(orgId, saved.getId()));
    return VolunteerDetailResponse.from(saved);
  }

  @Transactional(readOnly = true)
  public List<LinkableMember> linkableMembers(UUID orgId) {
    return volunteers.linkableMembers(orgId);
  }

  @Transactional
  public VolunteerDetailResponse link(UUID orgId, UUID id, UUID userId) {
    Volunteer v =
        volunteers
            .findForLink(id, orgId)
            .orElseThrow(() -> new ResourceNotFoundException("Volunteer", id));
    v.link(eligibleMember(orgId, userId));
    events.publishEvent(new VolunteerLinked(orgId, id));
    return VolunteerDetailResponse.from(v);
  }

  private User eligibleMember(UUID orgId, UUID userId) {
    User member =
        memberships
            .findByOrganizationIdAndUserIdAndActiveTrue(orgId, userId)
            .filter(m -> m.getRole() == Role.VOLUNTEER && m.getUser().isActive())
            .map(OrganizationMembership::getUser)
            .orElseThrow(
                () ->
                    new BusinessRuleException(
                        "INELIGIBLE_VOLUNTEER_MEMBER",
                        "Choose an active volunteer member of this organization"));
    if (volunteers.existsByOrganizationIdAndUserId(orgId, userId))
      throw new ConflictException(
          "DUPLICATE_LINKED_USER", "This user already has a volunteer profile in the organization");
    return member;
  }

  @Transactional(readOnly = true)
  public Volunteer require(UUID orgId, UUID id) {
    return volunteers
        .findByIdAndOrganizationId(id, orgId)
        .orElseThrow(() -> new ResourceNotFoundException("Volunteer", id));
  }

  @Transactional(readOnly = true)
  public VolunteerDetailResponse detail(UUID orgId, UUID id) {
    return VolunteerDetailResponse.from(require(orgId, id));
  }

  @Transactional
  public VolunteerDetailResponse changeStatus(UUID orgId, UUID id, VolunteerStatus status) {
    Volunteer v = require(orgId, id);
    v.changeStatus(status);
    return VolunteerDetailResponse.from(v);
  }

  @Transactional
  public VolunteerDetailResponse update(UUID orgId, UUID id, UpdateVolunteerRequest r) {
    Volunteer volunteer = require(orgId, id);
    String email = r.email() == null ? null : UserService.normalizeEmail(r.email());
    if (email != null && volunteers.existsByOrganizationIdAndEmailAndIdNot(orgId, email, id)) {
      throw new ConflictException(
          "DUPLICATE_VOLUNTEER_EMAIL",
          "A volunteer with this email already exists in the organization");
    }
    volunteer.update(
        trimmed(r.firstName()),
        trimmed(r.lastName()),
        email,
        clean(r.phone()),
        clean(r.addressLine1()),
        clean(r.addressLine2()),
        clean(r.city()),
        clean(r.state()),
        clean(r.postalCode()),
        upper(r.country()),
        clean(r.emergencyContactName()),
        clean(r.emergencyContactPhone()),
        clean(r.notes()),
        normalizeSkills(r.skills()));
    return VolunteerDetailResponse.from(volunteer);
  }

  @Transactional(readOnly = true)
  public Page<VolunteerSummaryResponse> list(
      UUID orgId, VolunteerStatus status, String email, String skill, Pageable p) {
    Specification<Volunteer> spec =
        (root, query, cb) -> cb.equal(root.get("organization").get("id"), orgId);
    if (status != null) spec = spec.and((root, query, cb) -> cb.equal(root.get("status"), status));
    if (email != null && !email.isBlank()) {
      String normalized = UserService.normalizeEmail(email);
      spec = spec.and((root, query, cb) -> cb.equal(root.get("email"), normalized));
    }
    if (skill != null && !skill.isBlank()) {
      String normalized = skill.trim().toLowerCase(Locale.ROOT);
      spec =
          spec.and(
              (root, query, cb) -> {
                query.distinct(true);
                return cb.equal(root.join("skills"), normalized);
              });
    }
    return volunteers.findAll(spec, p).map(VolunteerSummaryResponse::from);
  }

  private static Set<String> normalizeSkills(Set<String> skills) {
    return skills == null
        ? null
        : skills.stream()
            .map(String::trim)
            .map(s -> s.toLowerCase(Locale.ROOT))
            .collect(Collectors.toCollection(LinkedHashSet::new));
  }

  private static String trimmed(String value) {
    return value == null ? null : value.trim();
  }

  private static String clean(String x) {
    return x == null || x.isBlank() ? null : x.trim();
  }

  private static String upper(String x) {
    x = clean(x);
    return x == null ? null : x.toUpperCase(Locale.ROOT);
  }
}
