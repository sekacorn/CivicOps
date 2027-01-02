import { DatePipe } from "@angular/common";
import {
  Component,
  ElementRef,
  inject,
  input,
  OnChanges,
  OnDestroy,
  output,
  signal,
} from "@angular/core";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { finalize, Subscription } from "rxjs";
import { ApiErrorService } from "../../core/http/api-error.service";
import { ApiError, PageResponse } from "../../core/models/api.models";
import {
  VolunteerAssignment,
  VolunteerHour,
} from "../../core/models/operations.models";
import { ApiErrorComponent } from "../../shared/components/api-error.component";
import { ConfirmationDialogComponent } from "../../shared/components/confirmation-dialog.component";
import { PaginationComponent } from "../../shared/components/pagination.component";
import { StatusBadgeComponent } from "../../shared/components/status-badge.component";
import { FormFeedbackDirective } from "../form-feedback.directive";
import { VolunteerApiService } from "./volunteer-api.service";

@Component({
  selector: "cop-volunteer-work",
  imports: [
    DatePipe,
    FormFeedbackDirective,
    ReactiveFormsModule,
    ApiErrorComponent,
    ConfirmationDialogComponent,
    PaginationComponent,
    StatusBadgeComponent,
  ],
  template: `
    <h3 tabindex="-1">{{ personal() ? "My assignments" : "Assignments" }}</h3>
    <cop-api-error [error]="error()" />
    <p role="status" aria-atomic="true">{{ message() }}</p>
    @if (assignments(); as p) {
      @for (row of p.content; track row.id) {
        <article tabindex="-1" [attr.aria-labelledby]="'assignment-' + row.id">
          <div [id]="'assignment-' + row.id">
            <strong>{{ row.shiftTitle }}</strong> ·
            {{ row.shiftStartAt | date: "medium" }} –
            {{ row.shiftEndAt | date: "short" }}
            <cop-status-badge [status]="row.status" />
            @if (row.checkedInAt) {
              <p>
                Checked in {{ row.checkedInAt | date: "medium" }}
                @if (row.checkedOutAt) {
                  · Checked out {{ row.checkedOutAt | date: "medium" }}
                }
              </p>
            }
          </div>
          @if (row.status === "REGISTERED" || row.status === "CONFIRMED") {
            @if (!row.checkedInAt) {
              <button
                class="button button--secondary"
                [attr.aria-describedby]="'assignment-' + row.id"
                [attr.aria-disabled]="busy()"
                (click)="!busy() && cancelling.set(row)"
              >
                Cancel assignment
              </button>
              @if (!personal()) {
                <button
                  class="button button--primary"
                  [attr.aria-describedby]="'assignment-' + row.id"
                  [attr.aria-disabled]="busy()"
                  (click)="change(row, 'check-in')"
                >
                  Check in
                </button>
              }
            } @else if (!personal() && !row.checkedOutAt) {
              <button
                class="button button--primary"
                [attr.aria-describedby]="'assignment-' + row.id"
                [attr.aria-disabled]="busy()"
                (click)="change(row, 'check-out')"
              >
                Check out
              </button>
            }
          }
        </article>
      } @empty {
        <p>No assignments yet.</p>
      }
      @if (p.totalPages > 1) {
        <cop-pagination
          [page]="p.page"
          [totalPages]="p.totalPages"
          [totalElements]="p.totalElements"
          [first]="p.first"
          [last]="p.last"
          (pageChange)="loadAssignments($event)"
        />
      }
      <h3>Record service hours</h3>
      <p id="assignment-help">
        Choose the shift you worked for event and grant reporting. Leave
        unrelated hours unassigned.
        @if (p.totalPages > 1) {
          Use the pages above to find another assignment.
        }
      </p>
      <form copFormFeedback [formGroup]="hoursForm" (ngSubmit)="submitHours()">
        <label
          >Assignment
          <select
            formControlName="assignmentId"
            aria-describedby="assignment-help"
          >
            <option value="">Unassigned</option>
            @for (row of choices(); track row.id) {
              <option [value]="row.id">
                {{ row.shiftTitle }} · {{ row.shiftStartAt | date: "short" }}
              </option>
            }
          </select>
        </label>
        <label
          >Service date<input
            type="date"
            formControlName="serviceDate"
            [max]="today"
        /></label>
        <label
          >Hours<input
            type="number"
            min="0.01"
            max="24"
            step="0.01"
            formControlName="hours"
        /></label>
        <label
          >Description<textarea
            formControlName="description"
            maxlength="500"
          ></textarea>
        </label>
        <button class="button button--primary" [disabled]="busy()">
          Record hours
        </button>
      </form>
    }
    @if (personal()) {
      <h3>My hours</h3>
      @if (history(); as p) {
        @for (entry of p.content; track entry.id) {
          <article>
            {{ entry.serviceDate }} · {{ entry.hours }} hours ·
            {{ entry.shiftTitle || "Unassigned" }}
            <cop-status-badge [status]="entry.status" />
            @if (entry.rejectionReason) {
              <p>{{ entry.rejectionReason }}</p>
            }
          </article>
        } @empty {
          <p>No hours recorded.</p>
        }
        @if (p.totalPages > 1) {
          <cop-pagination
            [page]="p.page"
            [totalPages]="p.totalPages"
            [totalElements]="p.totalElements"
            [first]="p.first"
            [last]="p.last"
            (pageChange)="loadHistory($event)"
          />
        }
      }
    }
    @if (cancelling(); as row) {
      <cop-confirmation-dialog
        title="Cancel assignment?"
        [message]="'This will release the place on ' + row.shiftTitle + '.'"
        confirmLabel="Cancel assignment"
        (cancelled)="cancelling.set(null)"
        (confirmed)="change(row, 'cancel')"
      />
    }
  `,
  styles: `
    article,
    form {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      align-items: center;
      padding: 0.75rem 0;
      border-bottom: 1px solid var(--line);
    }
    form {
      align-items: end;
    }
    label {
      display: grid;
      gap: 0.3rem;
      min-width: 0;
      flex: 1 1 12rem;
    }
    label:first-child {
      flex-basis: 20rem;
    }
    select,
    input,
    textarea {
      min-width: 0;
      width: 100%;
    }
    article > div {
      flex: 1 1 18rem;
      overflow-wrap: anywhere;
    }
    button[aria-disabled="true"] {
      cursor: wait;
      opacity: 0.55;
    }
    p {
      margin: 0.3rem 0;
    }
  `,
})
export class VolunteerWorkComponent implements OnChanges, OnDestroy {
  readonly organizationId = input.required<string>();
  readonly volunteerId = input.required<string>();
  readonly personal = input.required<boolean>();
  readonly recorded = output<void>();
  private readonly api = inject(VolunteerApiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly errors = inject(ApiErrorService);
  private assignmentsRequest?: Subscription;
  private historyRequest?: Subscription;
  private update?: Subscription;
  readonly assignments = signal<PageResponse<VolunteerAssignment> | null>(null);
  readonly choices = signal<VolunteerAssignment[]>([]);
  readonly history = signal<PageResponse<VolunteerHour> | null>(null);
  readonly error = signal<ApiError | null>(null);
  readonly message = signal("");
  readonly busy = signal(false);
  readonly cancelling = signal<VolunteerAssignment | null>(null);
  readonly today = new Date().toISOString().slice(0, 10);
  readonly hoursForm = inject(FormBuilder).nonNullable.group({
    assignmentId: [""],
    serviceDate: [this.today, Validators.required],
    hours: [1, [Validators.required, Validators.min(0.01), Validators.max(24)]],
    description: [""],
  });

  ngOnChanges() {
    this.cancelRequests();
    this.error.set(null);
    this.message.set("Loading assignments…");
    this.cancelling.set(null);
    this.assignments.set(null);
    this.history.set(null);
    this.hoursForm.reset();
    this.loadAssignments();
    if (this.personal()) this.loadHistory();
  }
  ngOnDestroy() {
    this.cancelRequests();
  }
  private cancelRequests() {
    this.assignmentsRequest?.unsubscribe();
    this.historyRequest?.unsubscribe();
    this.update?.unsubscribe();
  }
  private failure = (e: unknown) => {
    this.message.set("");
    this.error.set(this.errors.from(e));
  };

  loadAssignments(page = 0, changedId?: string) {
    this.assignmentsRequest?.unsubscribe();
    const request = this.personal()
      ? this.api.myAssignments(this.organizationId(), page)
      : this.api.assignments(this.organizationId(), this.volunteerId(), page);
    this.assignmentsRequest = request.subscribe({
      next: (rows) => {
        if (!this.assignments()) this.message.set("");
        // The refreshed shift loses its old controls. Preserve the reader's
        // position only if they are still on that shift when the reply arrives.
        if (changedId) {
          const host = this.host.nativeElement;
          const action = host.querySelector("article > button:focus");
          if (
            action?.getAttribute("aria-describedby") ===
            "assignment-" + changedId
          ) {
            const target = rows.content.some((row) => row.id === changedId)
              ? action.closest("article")
              : host.querySelector("h3");
            target?.focus();
          }
        }
        this.assignments.set(rows);
        const options = rows.content.filter(
          (row) => row.status !== "CANCELLED" && row.status !== "NO_SHOW",
        );
        // Paging through assignments must never silently remove a chosen link.
        const control = this.hoursForm.controls.assignmentId;
        const previous = this.choices().find((row) => row.id === control.value);
        if (previous && !rows.content.some((row) => row.id === previous.id))
          options.push(previous);
        if (!options.some((row) => row.id === control.value)) control.reset();
        this.choices.set(options);
      },
      error: this.failure,
    });
  }
  loadHistory(page = 0) {
    this.historyRequest?.unsubscribe();
    this.historyRequest = this.api
      .myHours(this.organizationId(), page)
      .subscribe({
        next: (rows) => this.history.set(rows),
        error: this.failure,
      });
  }
  change(
    row: VolunteerAssignment,
    action: "cancel" | "check-in" | "check-out",
  ) {
    if (this.busy()) return;
    this.cancelling.set(null);
    this.busy.set(true);
    this.error.set(null);
    this.update = this.api
      .changeAssignment(this.organizationId(), row.id, action)
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.message.set(
            {
              cancel: "Assignment cancelled.",
              "check-in": "Checked in.",
              "check-out": "Checked out.",
            }[action],
          );
          if (
            action === "cancel" &&
            this.hoursForm.controls.assignmentId.value === row.id
          )
            this.hoursForm.controls.assignmentId.reset();
          this.loadAssignments(this.assignments()?.page, row.id);
        },
        error: this.failure,
      });
  }
  submitHours() {
    if (this.busy() || this.hoursForm.invalid) return;
    this.busy.set(true);
    this.error.set(null);
    const value = this.hoursForm.getRawValue();
    this.update = this.api
      .submitHours(this.organizationId(), {
        ...value,
        volunteerId: this.volunteerId(),
        assignmentId: value.assignmentId || null,
        description: value.description || null,
      })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: () => {
          this.hoursForm.reset();
          this.message.set("Hours submitted for review.");
          if (this.personal()) this.loadHistory();
          else this.recorded.emit();
        },
        error: this.failure,
      });
  }
}
