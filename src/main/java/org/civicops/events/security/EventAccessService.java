package org.civicops.events.security;

import java.util.*;
import org.civicops.core.membership.Role;
import org.civicops.core.security.*;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

@Service
public class EventAccessService {
  private final CurrentUserProvider current;
  private final OrganizationAccessService access;

  public EventAccessService(CurrentUserProvider c, OrganizationAccessService a) {
    current = c;
    access = a;
  }

  public UUID userId() {
    return current.currentUserId();
  }

  public void requireRead(UUID org) {
    access.requireAnyRole(
        userId(),
        org,
        Role.EVENT_COORDINATOR,
        Role.PROGRAM_MANAGER,
        Role.VOLUNTEER_COORDINATOR,
        Role.GRANT_MANAGER,
        Role.DONATION_MANAGER,
        Role.VIEWER,
        Role.VOLUNTEER);
  }

  public void requireManage(UUID org) {
    access.requireAnyRole(userId(), org, Role.EVENT_COORDINATOR);
  }

  public void requireRegistrationRead(UUID org) {
    access.requireAnyRole(userId(), org, Role.EVENT_COORDINATOR, Role.PROGRAM_MANAGER);
  }

  public void requireMember(UUID org) {
    access.requireMembership(userId(), org);
  }

  public void requireSelfService(UUID org) {
    if (access.requireMembership(userId(), org).getRole() == Role.PROGRAM_MANAGER)
      throw new AccessDeniedException("Program managers have read-only event access");
  }
}
