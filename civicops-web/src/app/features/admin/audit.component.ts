import { Component, input, inject, signal, OnInit } from "@angular/core";
import { HttpClient, HttpParams } from "@angular/common/http";
import { FormsModule } from "@angular/forms";
import { DatePipe } from "@angular/common";
import { PageResponse } from "../../core/models/api.models";
import { ApiErrorService } from "../../core/http/api-error.service";
import { API_BASE_URL } from "../../core/http/api-url";
interface Entry {
  id: number;
  occurredAt: string;
  actorId: string | null;
  action: string;
  targetId: string | null;
  outcome: string;
  correlationId: string;
}
@Component({
  selector: "cop-audit",
  imports: [FormsModule, DatePipe],
  template: `<section class="panel" aria-labelledby="history-heading">
    <h2 id="history-heading">Audit history</h2>
    <form ngNativeValidate (ngSubmit)="load(0)">
      <label
        >From (UTC)<input type="date" name="start" [(ngModel)]="from"
      /></label>
      <label
        >Through (UTC)<input type="date" name="end" [(ngModel)]="to"
      /></label>
      <label
        >Action<select name="filter" [(ngModel)]="action">
          <option value="">All actions</option>
          @for (a of actions; track a) {
            <option [value]="a">{{ a.replaceAll("_", " ") }}</option>
          }
        </select></label
      >
      <button class="button button--secondary" [disabled]="busy()">
        Filter history
      </button>
    </form>
    <p role="alert">{{ failure() }}</p>
    @if (result(); as data) {
      <p role="status">
        {{ data.totalElements }}
        {{ data.totalElements === 1 ? "record" : "records" }} · Page
        {{ data.page + 1 }}
      </p>
      @for (row of data.content; track row.id) {
        <article>
          <strong
            >{{ row.action.replaceAll("_", " ") }} · {{ row.outcome }}</strong
          >
          <div>{{ row.occurredAt | date: "medium" : "UTC" }} UTC</div>
          <details>
            <summary>Record {{ row.id }} details</summary>
            <p>Actor {{ row.actorId || "System or public request" }}</p>
            <p>Target {{ row.targetId || "None" }}</p>
            <p>Correlation ID {{ row.correlationId }}</p>
          </details>
        </article>
      }
      <button
        class="button button--secondary"
        [disabled]="data.first || busy()"
        (click)="load(data.page - 1)"
      >
        Previous records
      </button>
      <button
        class="button button--secondary"
        [disabled]="data.last || busy()"
        (click)="load(data.page + 1)"
      >
        Next records
      </button>
    }
  </section>`,
  styles: `
    form {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: 0.65rem;
    }
    label {
      display: grid;
      min-width: 0;
    }
    article {
      padding: 0.75rem 0;
      border-top: 1px solid #bccdd2;
      overflow-wrap: anywhere;
    }
    summary {
      cursor: pointer;
      min-height: 2rem;
    }
    select,
    input {
      max-width: 100%;
    }
  `,
})
export class AuditComponent implements OnInit {
  readonly scope = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly errors = inject(ApiErrorService);
  readonly result = signal<PageResponse<Entry> | null>(null);
  readonly busy = signal(false);
  readonly failure = signal("");
  from = "";
  to = "";
  action = "";
  readonly actions =
    "ACCOUNT_CREATED ACCOUNT_SUSPENDED ACCOUNT_RESTORED EMAIL_VERIFIED PASSWORD_CHANGED PASSWORD_RESET ORGANIZATION_CREATED ORGANIZATION_SUSPENDED ORGANIZATION_RESTORED MEMBER_ADDED MEMBER_INVITED INVITE_REVOKED MEMBER_REMOVED MEMBER_RESTORED MEMBER_ROLE_CHANGED ADMIN_GRANTED ADMIN_REVOKED EVENT_CANCELLED WAITLIST_PROMOTED VOLUNTEER_LINKED ACCESS_DENIED".split(
      " ",
    );
  ngOnInit() {
    this.load(0);
  }
  load(page: number) {
    if (this.busy()) return;
    this.busy.set(true);
    this.failure.set("");
    let params = new HttpParams().set("page", page);
    if (this.action) params = params.set("action", this.action);
    if (this.from) params = params.set("from", this.from);
    if (this.to) params = params.set("to", this.to);
    this.http
      .get<PageResponse<Entry>>(this.base + this.scope() + "/audit", { params })
      .subscribe({
        next: (data) => {
          this.busy.set(false);
          this.result.set(data);
        },
        error: (e) => {
          this.busy.set(false);
          this.result.set(null);
          this.failure.set(this.errors.from(e).message);
        },
      });
  }
}
