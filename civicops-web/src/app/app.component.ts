import {
  afterNextRender,
  Component,
  DOCUMENT,
  inject,
  Injector,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router, RouterOutlet } from "@angular/router";
import { filter } from "rxjs";

@Component({
  selector: "cop-root",
  imports: [RouterOutlet],
  template: `
    <a class="skip-link" href="#main-content" (click)="skipToContent($event)"
      >Skip to main content</a
    >
    <router-outlet />
  `,
})
export class AppComponent {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  constructor() {
    // Leave initial focus alone. On a client-side page change, move past the shared navigation.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((event) => {
        const anchor = event.urlAfterRedirects.split("#")[1];
        if (event.id === 1 && !anchor) return;
        afterNextRender(
          () => {
            const target = this.document.getElementById(
              anchor || "main-content",
            );
            target?.focus({ preventScroll: true });
            if (anchor) target?.scrollIntoView();
            else this.document.defaultView?.scrollTo(0, 0);
          },
          { injector: this.injector },
        );
      });
  }

  skipToContent(event: Event): void {
    event.preventDefault();
    const main = this.document.getElementById("main-content");
    main?.focus();
    main?.scrollIntoView();
  }
}
