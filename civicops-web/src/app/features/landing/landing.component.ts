import { Component, DOCUMENT, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { TokenStorageService } from "../../core/auth/token-storage.service";

@Component({
  selector: "cop-landing",
  imports: [RouterLink],
  template: `
    <header>
      <div class="wrap bar">
        <div class="brand"><span aria-hidden="true">CO</span>CivicOps</div>
        <nav aria-label="Main">
          <a routerLink="/" fragment="programs">Programs</a>
          <a routerLink="/" fragment="privacy">Privacy &amp; access</a>
          <a class="button button--secondary" [routerLink]="destination">{{
            signedIn ? "Dashboard" : "Sign in"
          }}</a>
        </nav>
      </div>
    </header>
    <main id="main-content" tabindex="-1">
      <div class="wrap hero">
        <div>
          <p class="eyebrow">OPEN SOURCE FOR NONPROFITS</p>
          <h1>More time for <em>your community.</em></h1>
          <p class="intro">
            Coordinate volunteers, track funding and run community programs in
            one shared workspace.
          </p>
          <a class="button button--primary" [routerLink]="destination">
            {{ signedIn ? "Open dashboard" : "Sign in to CivicOps" }}
            <span aria-hidden="true">→</span>
          </a>
        </div>
        <img src="community.svg" width="600" height="426" alt="" />
      </div>
      <section id="programs" tabindex="-1" aria-labelledby="program-title">
        <div class="wrap">
          <h2 id="program-title">What your team can do</h2>
          <div class="program-grid">
            <article>
              <svg aria-hidden="true" viewBox="0 0 32 32">
                <circle cx="12" cy="10" r="5" />
                <path
                  d="M3 27v-3a9 7 0 0 1 18 0v3M21 5a5 5 0 0 1 0 10m3 3q6 2 5 9"
                />
              </svg>
              <h3>Organize people</h3>
              <p>
                Schedule shifts, check in volunteers and approve hours after an
                event.
              </p>
            </article>
            <article>
              <svg aria-hidden="true" viewBox="0 0 32 32">
                <path d="M5 28V5h21v23zM10 22v-4m6 4V11m5 11v-8" />
              </svg>
              <h3>Manage funding</h3>
              <p>
                Record donations, track grant expenses and prepare reports for
                funders.
              </p>
            </article>
            <article>
              <svg aria-hidden="true" viewBox="0 0 32 32">
                <path
                  d="m2 15 14-12 14 12M6 13v15h20V13M16 23l-5-5a3 3 0 0 1 5-3 3 3 0 0 1 5 3z"
                />
              </svg>
              <h3>Deliver services</h3>
              <p>
                Run a food pantry, reserve facilities and follow up on
                individual cases.
              </p>
            </article>
          </div>
        </div>
      </section>
      <section
        class="wrap"
        id="privacy"
        tabindex="-1"
        aria-labelledby="privacy-title"
      >
        <h2 id="privacy-title">Privacy &amp; access</h2>
        @if (privacyNotice) {
          <p>
            <a [href]="privacyNotice" rel="noreferrer"
              >Read the organization’s privacy notice</a
            >
          </p>
        }
        <p>
          Your organization manages your account and decides which records your
          role can access. Ask its administrator for the local privacy notice,
          help accessing or correcting your information, or an accessible
          alternative.
        </p>
        <p>
          CivicOps keeps sign-in tokens and your selected organization in this
          browser tab’s session storage. If storage is blocked, reloading the
          page signs you out. On a shared device, log out before you leave and
          close the tab. Remove any downloaded reports from the device.
        </p>
      </section>
    </main>
  `,
  styleUrl: "./landing.component.css",
})
export class LandingComponent {
  private readonly notice = inject(DOCUMENT)
    .querySelector<HTMLMetaElement>('meta[name="civicops-privacy-notice"]')
    ?.content.trim();
  readonly privacyNotice = this.notice?.startsWith("https://")
    ? this.notice
    : null;
  readonly signedIn = !!inject(TokenStorageService).accessToken;
  readonly destination = this.signedIn ? "/dashboard" : "/login";
}
