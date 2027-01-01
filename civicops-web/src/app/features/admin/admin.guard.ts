import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthService } from "../../core/auth/auth.service";
import { OrganizationContextService } from "../../core/organization/organization-context.service";

export const adminGuard: CanActivateFn = (route) => {
  const org = route.paramMap.get("organizationId");
  const context = inject(OrganizationContextService);
  const allowed = org
    ? context
        .memberships()
        .some(
          (m) => m.organizationId === org && m.active && m.role === "ORG_ADMIN",
        )
    : inject(AuthService).currentUser()?.systemAdmin;
  return allowed || inject(Router).createUrlTree(["/dashboard"]);
};
