import { AsyncPipe, DecimalPipe } from "@angular/common";
import { Component, computed, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AsyncStateComponent } from "../../shared/components/async-state.component";
import { OrganizationContextService } from "../../core/organization/organization-context.service";
import { DashboardReportsService } from "./dashboard-reports.service";

@Component({
  selector: "cop-dashboard",
  imports: [RouterLink, AsyncStateComponent, AsyncPipe, DecimalPipe],
  template: `
    <header class="page-header">
      <div>
        <p class="eyebrow">ORGANIZATION OVERVIEW</p>
        <h1 #overview tabindex="-1">
          {{ organizations.selectedOrganization()?.name ?? "Dashboard" }}
        </h1>
        <p role="status">
          {{ organizations.selectedRole()?.replaceAll("_", " ") }} · Dashboard
        </p>
      </div>
    </header>
    @if (dashboard(); as view) {
      @if (view.grants; as grants) {
        @if (grants.state | async; as state) {
          @if (state.data; as data) {
            @if (!data.totalGrants) {
              <section class="panel next-step">
                <h2>No grants yet</h2>
                <a [routerLink]="['/organizations', view.org, 'grants']"
                  >Open grants</a
                >
              </section>
            } @else {
              <section class="metrics" aria-label="Grant portfolio metrics">
                <article>
                  <span>Total grants</span
                  ><strong>{{ data.totalGrants }}</strong>
                </article>
                <article>
                  <span>Active grants</span
                  ><strong>{{ data.activeGrants }}</strong>
                </article>
                <article>
                  <span>Total awarded</span
                  ><strong>{{ money(data.totalAwarded) }}</strong>
                </article>
                <article>
                  <span>Remaining balance</span
                  ><strong>{{ money(data.remainingBalance) }}</strong>
                </article>
              </section>
              <section class="panel spending">
                <h2>Grant spending</h2>
                <p>
                  {{ money(data.totalSpent) }} spent of
                  {{ money(data.totalAwarded) }} awarded
                </p>
                @if (data.totalAwarded > 0) {
                  <progress
                    [value]="data.totalSpent"
                    [max]="data.totalAwarded"
                    aria-label="Share of grant funding spent"
                  ></progress>
                }
              </section>
              <section class="panel next-step">
                <div>
                  <h2>Reporting deadlines</h2>
                  <p>
                    {{ data.reportsDueSoon }} report{{
                      data.reportsDueSoon === 1 ? "" : "s"
                    }}
                    {{ data.reportsDueSoon === 1 ? "is" : "are" }}
                    due in the next 30 days.
                  </p>
                </div>
                <a
                  class="button button--primary"
                  [routerLink]="['/organizations', view.org, 'grants']"
                  >Open grants</a
                >
              </section>
            }
          } @else if (state.failed) {
            <section class="panel next-step">
              <p role="alert">Could not load the grant portfolio.</p>
              <button
                class="button button--secondary"
                (click)="overview.focus(); grants.retry()"
              >
                Retry grants
              </button>
            </section>
          } @else {
            <p role="status">Loading grant portfolio…</p>
          }
        }
      }
      <section class="programs" aria-label="Program priorities">
        @for (card of view.cards; track card.path) {
          <article class="panel program" [attr.aria-label]="card.title">
            <h2 #cardHeading tabindex="-1">{{ card.title }}</h2>
            @if (card.state | async; as state) {
              @if (state.data; as rows) {
                @if (rows.length) {
                  <dl>
                    @for (row of rows; track row[0]) {
                      <div>
                        <dt>{{ row[0] }}</dt>
                        <dd>{{ row[1] | number }}</dd>
                      </div>
                    }
                  </dl>
                } @else {
                  <p>{{ card.empty }}</p>
                }
              } @else if (state.failed) {
                <p role="alert">Could not load {{ card.title }}.</p>
                <button
                  class="button button--secondary"
                  (click)="cardHeading.focus(); card.retry()"
                  [attr.aria-label]="'Retry ' + card.title"
                >
                  Retry
                </button>
              } @else {
                <p role="status">Loading {{ card.title }}…</p>
              }
            }
            <a [routerLink]="['/organizations', view.org, card.path]"
              >Open {{ card.title }}</a
            >
          </article>
        }
      </section>
    } @else {
      <cop-async-state
        state="empty"
        detail="Create or join an organization to begin using CivicOps."
      />
    }
  `,
  styles: `
    .programs {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
      gap: 1rem;
      margin: 1rem 0;
    }
    .program {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      min-width: 0;
      overflow-wrap: anywhere;
      align-items: flex-start;
    }
    .program h2 {
      margin: 0;
      font-size: 1.2rem;
    }
    .program p,
    dl {
      margin: 0;
      color: var(--ink-muted);
    }
    dl {
      display: grid;
      gap: 0.5rem;
      width: 100%;
    }
    dl div {
      display: flex;
      gap: 0.75rem;
      justify-content: space-between;
    }
    dd {
      font-weight: 700;
      margin: 0;
      color: var(--ink);
      font-variant-numeric: tabular-nums;
    }
    .program a {
      margin-top: auto;
      font-weight: 650;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1rem;
      margin: 1.5rem 0;
    }
    .metrics article {
      display: grid;
      gap: 0.5rem;
      padding: 1.25rem;
      background: white;
      border: 1px solid var(--line);
      border-radius: 0.7rem;
    }
    .metrics span {
      color: var(--ink-muted);
      font-size: 0.82rem;
    }
    .metrics strong {
      font-size: clamp(1.15rem, 1.7vw, 1.55rem);
      font-variant-numeric: tabular-nums;
    }
    .metrics article {
      border-top: 4px solid var(--brand);
    }
    .metrics article:last-child {
      border-top-color: var(--accent);
    }
    .spending {
      margin-bottom: 1rem;
    }
    .spending h2,
    .next-step h2 {
      margin: 0;
      font-size: 1.25rem;
    }
    .spending p {
      margin: 0.4rem 0 0.85rem;
    }
    progress {
      width: 100%;
      height: 1.45rem;
      accent-color: var(--brand);
    }
    .next-step {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }
    .next-step h2,
    .next-step p {
      margin: 0;
    }
    .next-step p {
      margin-top: 0.35rem;
      color: var(--ink-muted);
    }
    @media (max-width: 1110px) {
      .metrics {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    @media (max-width: 520px) {
      .metrics {
        grid-template-columns: 1fr;
      }
      .next-step {
        align-items: stretch;
        flex-direction: column;
      }
    }
  `,
})
export class DashboardComponent {
  readonly organizations = inject(OrganizationContextService);
  private readonly reports = inject(DashboardReportsService);
  readonly dashboard = computed(() => {
    const org = this.organizations.selectedOrganizationId();
    const role = this.organizations.selectedRole();
    return org && role ? this.reports.forOrganization(org, role) : null;
  });

  money(value: number): string {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: "USD",
    }).format(value);
  }
}
