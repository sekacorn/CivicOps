import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { OrganizationContextService } from "../../core/organization/organization-context.service";

export const eventManageGuard: CanActivateFn = (route) => {
  const context = inject(OrganizationContextService);
  const organizationId = route.paramMap.get("organizationId");
  return (
    (organizationId === context.selectedOrganizationId() &&
      context.hasAnyRole("ORG_ADMIN", "EVENT_COORDINATOR")) ||
    inject(Router).createUrlTree(["/dashboard"])
  );
};
