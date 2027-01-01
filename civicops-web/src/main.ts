import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { bootstrapApplication } from "@angular/platform-browser";
import {
  ActivatedRouteSnapshot,
  BaseRouteReuseStrategy,
  provideRouter,
  RouteReuseStrategy,
} from "@angular/router";
import "zone.js";
import { AppComponent } from "./app/app.component";
import { routes } from "./app/app.routes";
import { authInterceptor } from "./app/core/http/auth.interceptor";

// An organization switch must discard open forms, pending confirmations and
// data subscriptions, even when the destination has the same route shape.
class OrganizationRouteReuse extends BaseRouteReuseStrategy {
  override shouldReuseRoute(
    next: ActivatedRouteSnapshot,
    current: ActivatedRouteSnapshot,
  ): boolean {
    return (
      super.shouldReuseRoute(next, current) &&
      next.paramMap.get("organizationId") ===
        current.paramMap.get("organizationId")
    );
  }
}

bootstrapApplication(AppComponent, {
  providers: [
    provideHttpClient(withInterceptors([authInterceptor])),
    provideRouter(routes),
    { provide: RouteReuseStrategy, useClass: OrganizationRouteReuse },
  ],
}).catch((error) => console.error(error));
