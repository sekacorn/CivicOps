import { Component, inject, signal } from "@angular/core";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { HttpClient } from "@angular/common/http";
import { FormsModule } from "@angular/forms";
import { DatePipe } from "@angular/common";
import { API_BASE_URL } from "../../core/http/api-url";
import { ApiErrorService } from "../../core/http/api-error.service";
interface Notice {
  id: number;
  targetId: string;
  kind: "WAITLIST_PROMOTED" | "EVENT_CANCELLED" | "GRANT_DEADLINE";
  createdAt: string;
  read: boolean;
}
interface Feed {
  items: Notice[];
  more: boolean;
  preferences: {
    events: boolean;
    deadlines: boolean;
    email: boolean;
    emailAvailable: boolean;
  };
}
@Component({
  selector: "cop-inbox",
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <h1>Inbox</h1>
    <p>Updates for this organization are kept for 90 days.</p>
    <p role="status">{{ busy() ? "Loading…" : message() }}</p>
    <p role="alert">{{ failure() }}</p>
    @if (feed(); as data) {
      <section class="panel" aria-label="Updates">
        @for (item of data.items; track item.id) {
          <article>
            <div>
              <h2>
                <a
                  #noticeLink
                  [id]="'notice-title-' + item.id"
                  [attr.aria-describedby]="'notice-time-' + item.id"
                  [routerLink]="
                    item.kind === 'GRANT_DEADLINE'
                      ? [scope, 'grants']
                      : [scope, 'events', item.targetId]
                  "
                  (click)="read(item)"
                  >{{ titles[item.kind] }}</a
                >
              </h2>
              <p>
                <time
                  [id]="'notice-time-' + item.id"
                  [attr.datetime]="item.createdAt"
                  >{{ item.createdAt | date: "medium" }}</time
                >
                ·
                {{ item.read ? "Read" : "Unread" }}
              </p>
            </div>
            @if (!item.read) {
              <button
                #markButton
                class="button button--secondary"
                [attr.aria-describedby]="
                  'notice-title-' + item.id + ' notice-time-' + item.id
                "
                [disabled]="busy()"
                (click)="read(item, markButton, noticeLink)"
              >
                Mark as read
              </button>
            }
          </article>
        } @empty {
          <p>No updates yet.</p>
        }
        <div class="actions">
          <button
            class="button button--secondary"
            [disabled]="busy() || !page()"
            (click)="load(page() - 1)"
          >
            Previous
          </button>
          <span>Page {{ page() + 1 }}</span>
          <button
            class="button button--secondary"
            [disabled]="busy() || !data.more"
            (click)="load(page() + 1)"
          >
            Next
          </button>
        </div>
      </section>
      <section class="panel">
        <h2>Notification preferences</h2>
        <form (ngSubmit)="save(data.preferences)">
          <label
            ><input
              type="checkbox"
              name="events"
              [(ngModel)]="data.preferences.events"
            />Event cancellations and waitlist promotions</label
          >
          <label
            ><input
              type="checkbox"
              name="deadlines"
              [(ngModel)]="data.preferences.deadlines"
            />Grant reporting deadlines when authorized</label
          >
          @if (data.preferences.emailAvailable) {
            <label
              ><input
                type="checkbox"
                name="email"
                [(ngModel)]="data.preferences.email"
              />Email me when updates arrive</label
            >
          } @else {
            <p>
              Alerts by email need a
              <a routerLink="/account">verified address</a> and configured mail
              delivery.
            </p>
          }
          <button class="button button--primary" [disabled]="busy()">
            Save preferences
          </button>
        </form>
      </section>
    } @else if (failure()) {
      <button class="button button--secondary" (click)="load(page())">
        Retry
      </button>
    }
  `,
  styles: `
    article,
    .actions,
    label {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    article {
      justify-content: space-between;
      border-bottom: 1px solid #bccdd2;
    }
    h2 {
      font-size: 1.15rem;
    }
    .actions,
    label {
      margin: 1rem 0;
    }
    label {
      flex-wrap: nowrap;
    }
    .panel {
      margin-bottom: 1rem;
    }
    input {
      flex: none;
    }
  `,
})
export class InboxComponent {
  private readonly http = inject(HttpClient);
  private readonly errors = inject(ApiErrorService);
  readonly scope =
    "/organizations/" +
    inject(ActivatedRoute).snapshot.paramMap.get("organizationId");
  private readonly url = inject(API_BASE_URL) + this.scope + "/inbox";
  readonly feed = signal<Feed | null>(null);
  readonly page = signal(0);
  readonly failure = signal("");
  readonly busy = signal(false);
  readonly message = signal("");
  readonly titles = {
    WAITLIST_PROMOTED: "A seat opened up. You’re registered.",
    EVENT_CANCELLED: "An event you registered for was cancelled.",
    GRANT_DEADLINE: "A grant report is due within 30 days.",
  };
  constructor() {
    this.load(0);
  }
  fail = (e: unknown) => {
    this.busy.set(false);
    this.failure.set(this.errors.from(e).message);
    this.message.set("");
  };
  load(page: number) {
    this.busy.set(true);
    this.failure.set("");
    this.message.set("");
    this.http.get<Feed>(this.url, { params: { page } }).subscribe({
      next: (data) => {
        this.page.set(page);
        this.feed.set(data);
        this.busy.set(false);
      },
      error: this.fail,
    });
  }
  read(item: Notice, trigger?: HTMLButtonElement, link?: HTMLAnchorElement) {
    if (item.read) return;
    this.message.set("");
    this.http.post(this.url + "/" + item.id + "/read", {}).subscribe({
      next: () => {
        // The button disappears on success. Preserve the user's place unless
        // they moved on while the request was in flight.
        if (trigger?.matches(":focus")) link?.focus();
        this.feed.update(
          (feed) =>
            feed && {
              ...feed,
              items: feed.items.map((notice) =>
                notice.id === item.id ? { ...notice, read: true } : notice,
              ),
            },
        );
        this.message.set("Marked as read.");
        this.failure.set("");
      },
      error: this.fail,
    });
  }
  save(p: Feed["preferences"]) {
    this.busy.set(true);
    this.http
      .put(this.url + "/preferences", {
        events: p.events,
        deadlines: p.deadlines,
        email: p.email && p.emailAvailable,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.failure.set("");
          this.message.set("Preferences saved.");
        },
        error: this.fail,
      });
  }
}
