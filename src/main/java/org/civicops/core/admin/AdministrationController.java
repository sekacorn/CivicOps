package org.civicops.core.admin;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.civicops.core.membership.Role;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
public class AdministrationController {
  private final Administration admin;
  private final AccountLinks links;

  public AdministrationController(Administration admin, AccountLinks links) {
    this.admin = admin;
    this.links = links;
  }

  public record State(@NotNull Boolean active) {}

  public record Change(@NotNull Administration.AccountAction action) {}

  public record Edit(Role role, Boolean active) {}

  public record Invite(@Email @NotBlank @Size(max = 320) String email, @NotNull Role role) {}

  public record EmailAddress(@Email @NotBlank @Size(max = 320) String email) {}

  public record Password(
      @NotBlank @Size(max = 128) String currentPassword,
      @NotBlank @Size(max = 128) String password) {}

  public record Complete(
      @NotBlank @Size(max = 64) String token,
      @NotBlank @Size(max = 10) String purpose,
      @Size(max = 128) String password,
      @Size(max = 100) String firstName,
      @Size(max = 100) String lastName) {}

  @GetMapping("/platform/accounts")
  public List<Administration.Account> accounts(@RequestParam(defaultValue = "0") int page) {
    return admin.accounts(page);
  }

  @GetMapping("/platform/organizations")
  public List<Administration.Tenant> tenants(@RequestParam(defaultValue = "0") int page) {
    return admin.tenants(page);
  }

  @PostMapping("/platform/accounts/{id}")
  public void account(@PathVariable UUID id, @Valid @RequestBody Change change) {
    admin.changeAccount(id, change.action);
  }

  @PostMapping("/platform/organizations/{id}")
  public void organization(@PathVariable UUID id, @Valid @RequestBody State state) {
    admin.organization(id, state.active);
  }

  @GetMapping("/organizations/{organizationId}/members")
  public List<Administration.Member> members(
      @PathVariable UUID organizationId, @RequestParam(defaultValue = "0") int page) {
    return admin.members(organizationId, page);
  }

  @PatchMapping("/organizations/{organizationId}/members/{id}")
  public void member(
      @PathVariable UUID organizationId, @PathVariable UUID id, @RequestBody Edit edit) {
    admin.member(organizationId, id, edit.role, edit.active);
  }

  @GetMapping("/organizations/{organizationId}/invitations")
  public List<Administration.Invitation> invitations(
      @PathVariable UUID organizationId, @RequestParam(defaultValue = "0") int page) {
    return admin.invitations(organizationId, page);
  }

  @PostMapping("/organizations/{organizationId}/invitations")
  public void invite(@PathVariable UUID organizationId, @Valid @RequestBody Invite invite) {
    links.invite(organizationId, invite.email, invite.role);
  }

  @DeleteMapping("/organizations/{organizationId}/invitations/{id}")
  public void revoke(@PathVariable UUID organizationId, @PathVariable UUID id) {
    admin.revoke(organizationId, id);
  }

  @PostMapping("/account/verify")
  public void verify() {
    links.verify();
  }

  @PostMapping("/account/password")
  public void change(@Valid @RequestBody Password password) {
    links.change(password.currentPassword, password.password);
  }

  @PostMapping("/account/recover")
  public void recover(@Valid @RequestBody EmailAddress request) {
    links.recover(request.email);
  }

  @PostMapping("/account/complete")
  public void complete(@Valid @RequestBody Complete request) {
    links.complete(request);
  }
}
