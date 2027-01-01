import { Component, inject, OnInit, signal } from "@angular/core";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { finalize, forkJoin } from "rxjs";
import { ApiErrorService } from "../../core/http/api-error.service";
import { ApiError } from "../../core/models/api.models";
import { BoardMemberDetail, BoardTerm } from "../../core/models/board.models";
import { ApiErrorComponent } from "../../shared/components/api-error.component";
import { StatusBadgeComponent } from "../../shared/components/status-badge.component";
import { BoardApiService } from "./board-api.service";
import { FormFeedbackDirective } from "../form-feedback.directive";

@Component({
  selector: "cop-board-member-detail",
  imports: [
    RouterLink,
    ApiErrorComponent,
    StatusBadgeComponent,
    ReactiveFormsModule,
    FormFeedbackDirective,
  ],
  template: `
    <a class="back-link" routerLink="../..">Back to board</a>
    <cop-api-error [error]="error()" />
    @if (member(); as member) {
      <header class="page-header">
        <div>
          <p class="eyebrow">BOARD MEMBER</p>
          <h1>{{ member.firstName }} {{ member.lastName }}</h1>
          <p>{{ member.title || "Member" }} · joined {{ member.joinedDate }}</p>
        </div>
        <cop-status-badge [status]="member.active ? 'ACTIVE' : 'INACTIVE'" />
      </header>
      @if (member.active) {
        <div class="actions">
          <button class="button button--quiet" (click)="deactivate()">
            Deactivate
          </button>
        </div>
      }
      <section class="panel detail-grid">
        <div>
          <span>Email</span><strong>{{ member.email || "—" }}</strong>
        </div>
        <div>
          <span>Phone</span><strong>{{ member.phone || "—" }}</strong>
        </div>
        <div>
          <span>User ID</span><strong>{{ member.userId || "—" }}</strong>
        </div>
        <div>
          <span>Notes</span><strong>{{ member.notes || "—" }}</strong>
        </div>
      </section>
      <section class="panel terms">
        <h2>Board terms</h2>
        <p>
          An active term must cover the meeting date for a member to attend or
          vote.
        </p>
        <ul>
          @for (term of terms(); track term.id) {
            <li>
              {{ term.termStart }} to {{ term.termEnd }}
              <cop-status-badge [status]="term.status" />
            </li>
          } @empty {
            <li>No terms recorded.</li>
          }
        </ul>
        @if (member.active) {
          <form copFormFeedback [formGroup]="form" (ngSubmit)="addTerm()">
            <label
              >Term start<input type="date" formControlName="termStart"
            /></label>
            <label
              >Term end<input
                type="date"
                formControlName="termEnd"
                aria-describedby="term-dates"
            /></label>
            <button class="button button--primary" [disabled]="saving()">
              Add term
            </button>
          </form>
          <p id="term-dates" role="status">{{ message() }}</p>
        }
      </section>
    }
  `,
  styles: `
    .terms {
      margin-top: 1rem;
    }
    form {
      display: flex;
      align-items: end;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    label {
      display: grid;
      gap: 0.3rem;
    }
    .actions {
      margin-bottom: 1rem;
    }
    .detail-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.75rem;
    }
    span {
      display: block;
      color: var(--ink-muted);
    }
    @media (max-width: 700px) {
      .detail-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class BoardMemberDetailComponent implements OnInit {
  private readonly api = inject(BoardApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly errors = inject(ApiErrorService);
  readonly member = signal<BoardMemberDetail | null>(null);
  readonly terms = signal<BoardTerm[]>([]);
  readonly saving = signal(false);
  readonly message = signal("");
  readonly form = inject(FormBuilder).nonNullable.group({
    termStart: ["", Validators.required],
    termEnd: ["", Validators.required],
  });
  readonly error = signal<ApiError | null>(null);
  organizationId = "";
  memberId = "";

  ngOnInit(): void {
    this.organizationId =
      this.route.snapshot.paramMap.get("organizationId") ?? "";
    this.memberId = this.route.snapshot.paramMap.get("memberId") ?? "";
    this.load();
  }

  load(): void {
    forkJoin({
      member: this.api.member(this.organizationId, this.memberId),
      terms: this.api.terms(this.organizationId, this.memberId),
    }).subscribe({
      next: ({ member, terms }) => {
        this.member.set(member);
        this.terms.set(terms);
      },
      error: (error) => this.error.set(this.errors.from(error)),
    });
  }

  addTerm(): void {
    if (this.saving()) return;
    this.message.set("");
    this.error.set(null);
    if (this.form.invalid) return;
    const value = this.form.getRawValue();
    if (value.termEnd <= value.termStart) {
      this.message.set("Choose an end date after the term start.");
      return;
    }
    this.saving.set(true);
    this.api
      .addTerm(this.organizationId, this.memberId, value)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (term) => {
          this.terms.update((terms) => [term, ...terms]);
          this.form.reset();
          this.message.set("Board term added.");
        },
        error: (error) => this.error.set(this.errors.from(error)),
      });
  }

  deactivate(): void {
    this.api.deactivateMember(this.organizationId, this.memberId).subscribe({
      next: (member) => this.member.set(member),
      error: (error) => this.error.set(this.errors.from(error)),
    });
  }
}
