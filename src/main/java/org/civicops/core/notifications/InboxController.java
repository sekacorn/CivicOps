package org.civicops.core.notifications;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;
import org.civicops.core.security.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/organizations/{organizationId}/inbox")
public class InboxController {
  private final Inbox inbox;
  private final OrganizationAccessService access;
  private final CurrentUserProvider current;

  public InboxController(
      Inbox inbox, OrganizationAccessService access, CurrentUserProvider current) {
    this.inbox = inbox;
    this.access = access;
    this.current = current;
  }

  private UUID member(UUID org) {
    UUID user = current.currentUserId();
    access.requireMembership(user, org);
    return user;
  }

  @GetMapping
  public Inbox.Feed inbox(
      @PathVariable UUID organizationId, @RequestParam(defaultValue = "0") int page) {
    return inbox.list(organizationId, member(organizationId), page);
  }

  @PostMapping("/{id}/read")
  public void read(@PathVariable UUID organizationId, @PathVariable long id) {
    inbox.read(organizationId, member(organizationId), id);
  }

  public record Choices(
      @NotNull Boolean events, @NotNull Boolean deadlines, @NotNull Boolean email) {}

  @PutMapping("/preferences")
  public void preferences(@PathVariable UUID organizationId, @Valid @RequestBody Choices choices) {
    inbox.save(
        organizationId, member(organizationId), choices.events, choices.deadlines, choices.email);
  }
}
