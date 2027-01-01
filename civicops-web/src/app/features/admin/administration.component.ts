import { Component, inject, signal } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { DatePipe } from "@angular/common";
import { API_BASE_URL } from "../../core/http/api-url";
import { ApiErrorService } from "../../core/http/api-error.service";
import { ConfirmationDialogComponent } from "../../shared/components/confirmation-dialog.component";
import { AuditComponent } from "./audit.component";
import { AuthService } from "../../core/auth/auth.service";

interface Row {
  id: string;
  name?: string;
  email?: string;
  active: boolean;
  role?: string;
  systemAdmin?: boolean;
  verified?: boolean;
  userActive?: boolean;
  expiresAt?: string;
}
interface Command {
  label: string;
  path: string;
  body: object;
  method: "POST" | "PATCH" | "DELETE";
}
@Component({
  selector: "cop-administration",
  imports: [FormsModule, ConfirmationDialogComponent, AuditComponent, DatePipe],
  template: `
    <h1>
      {{ platform ? "Platform administration" : "Member administration" }}
    </h1>
    <p>
      {{
        platform
          ? "Manage accounts and organizations across this installation."
          : "Manage access to this organization."
      }}
    </p>
    <div class="actions" role="group" aria-label="Administration views">
      @for (view of views; track view) {
        <button
          class="button"
          [class.button--primary]="view === tab()"
          [class.button--secondary]="view !== tab()"
          [attr.aria-pressed]="view === tab()"
          [disabled]="busy()"
          (click)="show(view)"
        >
          {{ view }}
        </button>
      }
    </div>
    @if (tab() === "Audit") {
      <cop-audit [scope]="scope" />
    } @else {
      @if (tab() === "Invitations") {
        <form ngNativeValidate class="panel" (ngSubmit)="invite()">
          <h2>Invite a member</h2>
          <p>
            Invitations expire in 48 hours. Sending another replaces any
            previous link.
          </p>
          <div class="actions">
            <label
              >Email address<input
                type="email"
                required
                maxlength="320"
                name="email"
                [(ngModel)]="email"
            /></label>
            <label
              >Organization role<select name="role" [(ngModel)]="role">
                @for (item of roles; track item) {
                  <option [value]="item">{{ label(item) }}</option>
                }
              </select></label
            >
            <button class="button button--primary" [disabled]="busy()">
              Send invitation
            </button>
          </div>
        </form>
      }
      <section class="panel" aria-labelledby="directory">
        <h2 id="directory">{{ tab() }}</h2>
        <p role="status">{{ busy() ? "Loading…" : message() }}</p>
        <p role="alert">{{ failure() }}</p>
        @if (!busy() && !rows().length && !failure()) {
          <p>No records on this page.</p>
        }
        @for (row of rows().slice(0, 50); track row.id) {
          <article>
            <div>
              <h3>{{ row.name || row.email }}</h3>
              @if (tab() === "Invitations") {
                <p>
                  {{ label(row.role) }} · Expires
                  {{ row.expiresAt | date: "medium" }}
                </p>
              } @else {
                <p>
                  {{ row.active ? "Active" : "Suspended" }}
                  {{ row.systemAdmin ? "· Platform administrator" : "" }}
                  {{ row.userActive === false ? "· Account suspended" : "" }}
                  @if (row.role) {
                    · {{ label(row.role) }}
                  }
                </p>
              }
            </div>
            <div class="actions">
              @if (tab() === "Invitations") {
                <button
                  class="button button--danger"
                  (click)="ask(row, 'Revoke invitation', {}, 'DELETE')"
                >
                  Revoke invitation
                </button>
              } @else {
                @if (tab() === "Members" && row.active) {
                  <label
                    >Role for {{ row.name
                    }}<select #roleSelect [value]="row.role">
                      @for (item of roles; track item) {
                        <option [value]="item">{{ label(item) }}</option>
                      }
                    </select></label
                  >
                  <button
                    class="button button--secondary"
                    (click)="
                      ask(
                        row,
                        'Change role to ' + label(roleSelect.value),
                        { role: roleSelect.value },
                        'PATCH'
                      )
                    "
                  >
                    Change role
                  </button>
                }
                @if (
                  tab() === "Accounts" &&
                  (row.systemAdmin || (row.verified && row.active))
                ) {
                  <button
                    class="button button--secondary"
                    (click)="
                      ask(
                        row,
                        row.systemAdmin
                          ? 'Revoke platform administrator'
                          : 'Grant platform administrator',
                        {
                          action: row.systemAdmin
                            ? 'REVOKE_ADMIN'
                            : 'GRANT_ADMIN',
                        }
                      )
                    "
                  >
                    {{
                      row.systemAdmin
                        ? "Revoke administrator"
                        : "Grant administrator"
                    }}
                  </button>
                }
                <button
                  class="button"
                  [class.button--danger]="row.active"
                  [class.button--secondary]="!row.active"
                  (click)="status(row)"
                >
                  {{
                    row.active
                      ? tab() === "Members"
                        ? "Remove access"
                        : "Suspend"
                      : "Restore"
                  }}
                </button>
              }
            </div>
          </article>
        }
        <div class="actions">
          <button
            class="button button--secondary"
            [disabled]="busy() || page() === 0"
            (click)="load(page() - 1)"
          >
            Previous
          </button>
          <span>Page {{ page() + 1 }}</span>
          <button
            class="button button--secondary"
            [disabled]="busy() || rows().length <= 50"
            (click)="load(page() + 1)"
          >
            Next
          </button>
        </div>
      </section>
    }
    @if (command(); as change) {
      <cop-confirmation-dialog
        title="Confirm access change"
        [message]="change.label"
        (confirmed)="apply(change)"
        (cancelled)="command.set(null)"
      />
    }
  `,
  styles: `
    article,
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: center;
    }
    article {
      justify-content: space-between;
      border-top: 1px solid #bccdd2;
      padding: 0.85rem 0;
    }
    h3,
    p {
      overflow-wrap: anywhere;
    }
    h3,
    article p {
      margin: 0.25rem 0;
    }
    .actions {
      margin: 1rem 0;
    }
    label {
      display: grid;
      min-width: 0;
      gap: 0.3rem;
    }
    select,
    input {
      min-width: 0;
      max-width: 100%;
    }
    .panel {
      margin-bottom: 1rem;
    }
    article > * {
      min-width: 0;
      max-width: 100%;
    }
    [role="alert"] {
      color: #932b24;
    }
  `,
})
export class AdministrationComponent {
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly errors = inject(ApiErrorService);
  private readonly auth = inject(AuthService);
  private readonly org =
    inject(ActivatedRoute).snapshot.paramMap.get("organizationId");
  readonly platform = !this.org;
  readonly scope = this.org ? "/organizations/" + this.org : "/platform";
  readonly views = this.platform
    ? ["Accounts", "Organizations", "Audit"]
    : ["Members", "Invitations", "Audit"];
  readonly tab = signal(this.views[0]);
  readonly rows = signal<Row[]>([]);
  readonly page = signal(0);
  readonly command = signal<Command | null>(null);
  readonly busy = signal(false);
  readonly message = signal("");
  readonly failure = signal("");
  readonly roles =
    "VIEWER ORG_ADMIN PROGRAM_MANAGER GRANT_MANAGER DONATION_MANAGER VOLUNTEER_COORDINATOR EVENT_COORDINATOR CASE_MANAGER CASE_WORKER EQUIPMENT_MANAGER FACILITY_MANAGER SCHOLARSHIP_MANAGER SCHOLARSHIP_REVIEWER FOOD_PANTRY_MANAGER BOARD_MANAGER BOARD_MEMBER VOLUNTEER".split(
      " ",
    );
  role = "VIEWER";
  email = "";
  constructor() {
    this.load(0);
  }
  label(value?: string) {
    return value?.replaceAll("_", " ") ?? "";
  }
  show(view: string) {
    this.tab.set(view);
    this.message.set("");
    if (view !== "Audit") this.load(0);
  }
  url() {
    return this.base + this.scope + "/" + this.tab().toLowerCase();
  }
  fail = (e: unknown) => {
    this.busy.set(false);
    this.failure.set(this.errors.from(e).message);
    this.message.set("");
  };
  load(page: number) {
    this.failure.set("");
    this.busy.set(true);
    this.rows.set([]);
    this.page.set(page);
    this.http.get<Row[]>(this.url(), { params: { page } }).subscribe({
      next: (data) => {
        this.rows.set(data);
        this.busy.set(false);
      },
      error: this.fail,
    });
  }
  ask(
    row: Row,
    label: string,
    body: object,
    method: Command["method"] = "POST",
  ) {
    this.command.set({
      label: label + " for " + (row.name || row.email) + "?",
      method,
      body,
      path: this.url() + "/" + row.id,
    });
  }
  status(row: Row) {
    if (this.tab() === "Accounts")
      this.ask(row, row.active ? "Suspend account" : "Restore account", {
        action: row.active ? "SUSPEND" : "RESTORE",
      });
    else
      this.ask(
        row,
        row.active ? "Suspend access" : "Restore access",
        { active: !row.active },
        this.platform ? "POST" : "PATCH",
      );
  }
  invite() {
    this.command.set({
      label: "Invite " + this.email + " as " + this.label(this.role) + "?",
      path: this.url(),
      body: { email: this.email, role: this.role },
      method: "POST",
    });
  }
  apply(command: Command) {
    this.command.set(null);
    this.busy.set(true);
    this.http
      .request(command.method, command.path, { body: command.body })
      .subscribe({
        next: () => {
          if (
            this.platform &&
            this.tab() === "Accounts" &&
            command.path.endsWith("/" + this.auth.currentUser()?.id)
          ) {
            this.auth.handleAuthenticationFailure();
            return;
          }
          this.email = "";
          this.message.set("Change saved.");
          this.load(this.page());
        },
        error: this.fail,
      });
  }
}
