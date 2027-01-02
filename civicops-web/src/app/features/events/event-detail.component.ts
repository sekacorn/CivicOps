import { HttpErrorResponse } from "@angular/common/http";
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  NgZone,
  OnInit,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import {
  catchError,
  forkJoin,
  map,
  Observable,
  of,
  Subscription,
  switchMap,
  tap,
  throwError,
} from "rxjs";
import { ApiErrorService } from "../../core/http/api-error.service";
import { ApiError, PageResponse } from "../../core/models/api.models";
import {
  EventDetail,
  EventReport,
  RegistrationStatus,
  RegistrationSummary,
} from "../../core/models/operations.models";
import { ApiErrorComponent } from "../../shared/components/api-error.component";
import { OrganizationContextService } from "../../core/organization/organization-context.service";
import { ConfirmationDialogComponent } from "../../shared/components/confirmation-dialog.component";
import { PaginationComponent } from "../../shared/components/pagination.component";
import { StatusBadgeComponent } from "../../shared/components/status-badge.component";
import { EventApiService } from "./event-api.service";
import { FormFeedbackDirective } from "../form-feedback.directive";

@Component({
  selector: "cop-event-detail",
  imports: [
    FormFeedbackDirective,
    ReactiveFormsModule,
    RouterLink,
    ApiErrorComponent,
    ConfirmationDialogComponent,
    PaginationComponent,
    StatusBadgeComponent,
  ],
  template: `@if (context.selectedOrganizationId() === organizationId()) {
    <cop-api-error [error]="error()" />
    @if (error()) {
      <button
        class="button button--secondary"
        [disabled]="busy()"
        (click)="load()"
      >
        Refresh event
      </button>
    }
    <p #feedback role="status" aria-atomic="true" tabindex="-1">
      {{ result() }}
    </p>
    @if (event(); as e) {
      <header class="page-header">
        <div>
          <p class="eyebrow">EVENT</p>
          <h1>{{ e.name }}</h1>
          <p>
            {{ local(e.startDateTime) }} – {{ local(e.endDateTime) }} ·
            {{ e.location || "Location pending" }}
          </p>
        </div>
        <div class="actions">
          <cop-status-badge [status]="e.status" />
          @if (
            canManage() && e.status !== "COMPLETED" && e.status !== "CANCELLED"
          ) {
            <a class="button button--secondary" routerLink="edit">Edit</a>
          }
        </div>
      </header>
      @if (e.registrationRequired && e.status === "REGISTRATION_OPEN") {
        <p #cutoff role="status" aria-atomic="true" tabindex="-1">
          @if (registrationTime(e); as time) {
            {{
              registrationEnded(e)
                ? "Registration has ended."
                : "Registration cutoff"
            }}
            <time [attr.datetime]="time">{{ local(time) }}</time>
            (your local time)
          } @else {
            Registration is unavailable. Check the event time with the
            coordinator.
          }
        </p>
      }
      <section class="metrics" aria-label="Event report">
        <article>
          <span>Capacity</span
          ><strong>{{
            report()?.capacity === null ? "Unlimited" : report()?.capacity
          }}</strong>
        </article>
        <article>
          <span>Registered</span
          ><strong>{{ report()?.registered ?? 0 }}</strong>
        </article>
        <article>
          <span>Waitlisted</span
          ><strong>{{ report()?.waitlisted ?? 0 }}</strong>
        </article>
        <article>
          <span>Attended</span><strong>{{ report()?.attended ?? 0 }}</strong>
        </article>
        <article>
          <span>Attendance rate</span
          ><strong>{{ report()?.attendanceRate ?? 0 }}%</strong>
        </article>
      </section>
      <div class="columns">
        @if (canManage()) {
          <section class="panel">
            <h2>Lifecycle</h2>
            <div class="actions">
              @for (a of actions(e); track a.endpoint) {
                <button
                  class="button"
                  [disabled]="busy()"
                  [class.button--danger]="a.terminal"
                  [class.button--primary]="!a.terminal"
                  (click)="
                    a.terminal ? pendingAction.set(a) : transition(a.endpoint)
                  "
                >
                  {{ a.label }}
                </button>
              }
            </div>
            <h2>Relationships</h2>
            <p>
              Grant:
              @if (e.linkedGrantId) {
                <a
                  [routerLink]="[
                    '/organizations',
                    organizationId(),
                    'grants',
                    e.linkedGrantId,
                  ]"
                  >{{ e.linkedGrantName }}</a
                >
              } @else {
                Not linked
              }
            </p>
            <p>
              Campaign:
              @if (e.linkedDonationCampaignId) {
                <a
                  [routerLink]="[
                    '/organizations',
                    organizationId(),
                    'donations',
                    'campaigns',
                    e.linkedDonationCampaignId,
                  ]"
                  >{{ e.linkedDonationCampaignName }}</a
                >
              } @else {
                Not linked
              }
            </p>
          </section>
        }
        @if (canManage() && canRegister(e)) {
          <section class="panel">
            <h2>Register attendee</h2>
            <form
              #signup
              copFormFeedback
              [formGroup]="registrationForm"
              (ngSubmit)="register()"
            >
              <label>Name<input formControlName="attendeeName" /></label
              ><label
                >Email<input
                  type="email"
                  formControlName="attendeeEmail" /></label
              ><label>Phone<input formControlName="attendeePhone" /></label
              ><button class="button button--primary" [disabled]="busy()">
                Register
              </button>
            </form>
          </section>
        } @else if (!canReadRegistrations()) {
          <section class="panel" aria-labelledby="my-registration">
            <h2 id="my-registration">My registration</h2>
            @if (e.status === "CANCELLED") {
              <p>This event has been cancelled.</p>
            } @else if (myStatus(); as status) {
              <p><cop-status-badge [status]="status" /></p>
              @if (status === "WAITLISTED") {
                <p>You are on the waiting list. A seat is not yet confirmed.</p>
              }
              @if (
                e.status !== "COMPLETED" &&
                (status === "REGISTERED" || status === "WAITLISTED")
              ) {
                <button
                  class="button button--danger"
                  [disabled]="busy()"
                  (click)="pendingCancel.set('self')"
                >
                  Cancel my registration
                </button>
              }
            } @else if (canRegister(e)) {
              <p>Register using your CivicOps profile.</p>
              @if (report()?.remainingCapacity === 0 && e.waitlistEnabled) {
                <p>The event is full. Register to join the waiting list.</p>
              }
              <button
                #signup
                class="button button--primary"
                [disabled]="busy()"
                (click)="selfRegister()"
              >
                Register myself
              </button>
            } @else {
              <p>
                You have no active registration. Registration is unavailable.
              </p>
            }
          </section>
        }
      </div>
      @if (canReadRegistrations() && registrations(); as roster) {
        <section class="panel registrations">
          <h2>Registrations</h2>
          @if (roster.content.length === 0) {
            <p>No registrations yet.</p>
          } @else {
            <div
              class="table-wrap"
              tabindex="0"
              role="region"
              aria-label="Event registrations"
            >
              <table aria-label="Event registrations">
                <thead>
                  <tr>
                    <th scope="col">Attendee</th>
                    <th scope="col">Status</th>
                    <th scope="col">Registered</th>
                    @if (canManageRoster(e)) {
                      <th scope="col">Actions</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (r of roster.content; track r.id) {
                    <tr>
                      <th scope="row">{{ r.attendeeName }}</th>
                      <td><cop-status-badge [status]="r.status" /></td>
                      <td>{{ local(r.registrationDate) }}</td>
                      @if (canManageRoster(e)) {
                        <td>
                          <div class="actions">
                            @if (r.status === "REGISTERED") {
                              <button
                                class="button button--secondary"
                                [disabled]="busy()"
                                [attr.aria-label]="'Check in ' + r.attendeeName"
                                (click)="registrationAction(r.id, 'check-in')"
                              >
                                Check in
                              </button>
                            }
                            @if (
                              r.status === "REGISTERED" ||
                              r.status === "WAITLISTED"
                            ) {
                              <button
                                class="button button--danger"
                                [disabled]="busy()"
                                [attr.aria-label]="
                                  'Cancel registration for ' + r.attendeeName
                                "
                                (click)="pendingCancel.set(r)"
                              >
                                Cancel
                              </button>
                            }
                            @if (r.status === "ATTENDED") {
                              <button
                                class="button button--secondary"
                                [disabled]="busy()"
                                [attr.aria-label]="
                                  'Check out ' + r.attendeeName
                                "
                                (click)="registrationAction(r.id, 'check-out')"
                              >
                                Check out
                              </button>
                            }
                          </div>
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          <cop-pagination
            [page]="roster.page"
            [totalPages]="roster.totalPages"
            [totalElements]="roster.totalElements"
            [first]="roster.first"
            [last]="roster.last"
            (pageChange)="load($event)"
          />
        </section>
      }
      @if (pendingCancel(); as registration) {
        <cop-confirmation-dialog
          title="Cancel registration"
          [message]="
            registration === 'self'
              ? 'You will give up your seat or your place on the waiting list.'
              : 'Remove ' +
                registration.attendeeName +
                ' from this event? Before the event ends, a released seat goes to the next person waiting.'
          "
          confirmLabel="Confirm cancellation"
          (cancelled)="pendingCancel.set(null)"
          (confirmed)="cancel(registration)"
        />
      }
      @if (pendingAction(); as action) {
        <cop-confirmation-dialog
          title="Confirm event change"
          [message]="
            action.label +
            ' may be final and affects registration availability.'
          "
          [confirmLabel]="action.label"
          (cancelled)="pendingAction.set(null)"
          (confirmed)="transition(action.endpoint)"
        />
      }
    } @else if (busy()) {
      <p role="status">Loading event…</p>
    }
  }`,
  styles: `
    .actions {
      display: flex;
      gap: 0.6rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 0.75rem;
      margin: 1rem 0;
    }
    .metrics article {
      display: grid;
      gap: 0.3rem;
      padding: 1rem;
      background: white;
      border: 1px solid var(--line);
    }
    .metrics span {
      color: var(--ink-muted);
    }
    .metrics strong {
      font-size: 1.3rem;
    }
    .columns {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
    }
    form,
    label {
      display: grid;
      gap: 0.5rem;
    }
    .registrations {
      margin-top: 1rem;
    }
    .panel {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .table-wrap {
      overflow-wrap: normal;
    }
    p[role="status"]:empty {
      margin: 0;
    }
    @media (max-width: 900px) {
      .metrics {
        grid-template-columns: repeat(2, 1fr);
      }
      .columns {
        grid-template-columns: 1fr;
      }
    }
    @media (max-width: 500px) {
      .metrics {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class EventDetailComponent implements OnInit {
  private readonly api = inject(EventApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly errors = inject(ApiErrorService);
  readonly context = inject(OrganizationContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly zone = inject(NgZone);
  private readonly feedback = viewChild<ElementRef<HTMLElement>>("feedback");
  private readonly signup = viewChild<ElementRef<HTMLElement>>("signup");
  private readonly cutoff = viewChild<ElementRef<HTMLElement>>("cutoff");
  private readonly localTime = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "longOffset",
  });
  private currentRequest?: Subscription;
  readonly busy = signal(false);
  readonly event = signal<EventDetail | null>(null);
  readonly report = signal<EventReport | null>(null);
  readonly registrations = signal<PageResponse<RegistrationSummary> | null>(
    null,
  );
  readonly error = signal<ApiError | null>(null);
  readonly result = signal("");
  readonly myStatus = signal<RegistrationStatus | null>(null);
  readonly pendingCancel = signal<RegistrationSummary | "self" | null>(null);
  readonly pendingAction = signal<{
    label: string;
    endpoint: string;
    terminal: boolean;
  } | null>(null);
  readonly organizationId = signal("");
  eventId = "";
  readonly registrationForm = this.fb.nonNullable.group({
    attendeeName: ["", Validators.required],
    attendeeEmail: ["", [Validators.required, Validators.email]],
    attendeePhone: [""],
  });
  constructor() {
    // Refresh an idle page at the cutoff without polling or keeping Angular unstable.
    effect((onCleanup) => {
      const event = this.event();
      if (!event || event.status !== "REGISTRATION_OPEN") return;
      const cutoff = this.registrationCutoff(event);
      if (!Number.isFinite(cutoff) || cutoff <= Date.now()) return;
      let timer: ReturnType<typeof setTimeout>;
      const refresh = () => {
        const delay = cutoff - Date.now();
        if (delay > 0) {
          // Browsers clamp delays longer than a signed 32-bit integer.
          timer = setTimeout(refresh, Math.min(delay, 2_147_483_647));
        } else {
          // Preserve the keyboard position only if the closing form has focus.
          const signup = this.signup()?.nativeElement;
          const moveFocus = signup?.contains(signup.ownerDocument.activeElement);
          this.changeDetector.detectChanges();
          if (moveFocus) this.cutoff()?.nativeElement.focus();
        }
      };
      this.zone.runOutsideAngular(refresh);
      onCleanup(() => clearTimeout(timer));
    });
  }
  ngOnInit() {
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.currentRequest?.unsubscribe();
        this.busy.set(false);
        this.clearData();
        this.registrationForm.reset();
        this.pendingAction.set(null);
        this.pendingCancel.set(null);
        this.organizationId.set(params.get("organizationId") ?? "");
        this.eventId = params.get("eventId") ?? "";
        this.load(0);
      });
  }
  private clearData() {
    this.event.set(null);
    this.report.set(null);
    this.registrations.set(null);
    this.myStatus.set(null);
  }
  private details(page: number) {
    const org = this.organizationId();
    const id = this.eventId;
    const canReadRoster = this.canReadRegistrations();
    return forkJoin({
      event: this.api.detail(org, id),
      report: this.api.report(org, id),
      registrations: canReadRoster
        ? this.api.registrations(org, id, page)
        : of(null),
      mine: canReadRoster
        ? of(null)
        : this.api.mine(org, id).pipe(
            map((entry) => entry.status),
            catchError((err: unknown) =>
              err instanceof HttpErrorResponse && err.status === 404
                ? of(null)
                : throwError(() => err),
            ),
          ),
    });
  }
  load(page = this.registrations()?.page ?? 0, change?: Observable<string>) {
    if (
      this.busy() ||
      this.context.selectedOrganizationId() !== this.organizationId()
    )
      return;
    this.busy.set(true);
    this.result.set("");
    this.error.set(null);
    this.currentRequest = (change ?? of(""))
      .pipe(
        tap((message) => this.result.set(message)),
        switchMap(() => this.details(page)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (r) => {
          this.busy.set(false);
          this.event.set(r.event);
          this.report.set(r.report);
          this.registrations.set(r.registrations);
          this.myStatus.set(r.mine);
          if (change) this.feedback()?.nativeElement.focus();
        },
        error: (e) => {
          this.busy.set(false);
          const problem = this.errors.from(e);
          // Never leave stale actions or personal data after a failed refresh or denied access.
          if (
            !change ||
            this.result() ||
            [401, 403, 404].includes(problem.status)
          )
            this.clearData();
          this.error.set(problem);
        },
      });
  }
  registrationTime(e: EventDetail) {
    const end = Date.parse(e.endDateTime);
    if (!Number.isFinite(end)) return null;
    if (!e.registrationDeadline) return e.endDateTime;
    const deadline = Date.parse(e.registrationDeadline);
    if (!Number.isFinite(deadline)) return null;
    return deadline < end ? e.registrationDeadline : e.endDateTime;
  }
  private registrationCutoff(e: EventDetail) {
    // The optional deadline includes its last millisecond. The event end is exclusive.
    const time = this.registrationTime(e);
    if (!time) return NaN;
    return Date.parse(time) + (time === e.endDateTime ? 0 : 1);
  }
  registrationEnded(e: EventDetail) {
    const cutoff = this.registrationCutoff(e);
    return !Number.isFinite(cutoff) || Date.now() >= cutoff;
  }
  canRegister(e: EventDetail) {
    return (
      e.status === "REGISTRATION_OPEN" &&
      e.registrationRequired &&
      !this.registrationEnded(e) &&
      (this.report()?.remainingCapacity !== 0 || e.waitlistEnabled)
    );
  }
  canManageRoster(e: EventDetail) {
    return (
      this.canManage() && e.status !== "COMPLETED" && e.status !== "CANCELLED"
    );
  }
  canManage() {
    return this.context.hasAnyRole("ORG_ADMIN", "EVENT_COORDINATOR");
  }
  canReadRegistrations() {
    return this.context.hasAnyRole(
      "ORG_ADMIN",
      "EVENT_COORDINATOR",
      "PROGRAM_MANAGER",
    );
  }
  actions(e: EventDetail) {
    const map: Record<
      string,
      { label: string; endpoint: string; terminal: boolean }[]
    > = {
      DRAFT: [
        { label: "Publish", endpoint: "publish", terminal: false },
        { label: "Cancel event", endpoint: "cancel", terminal: true },
      ],
      PUBLISHED: [
        {
          label: "Open registration",
          endpoint: "open-registration",
          terminal: false,
        },
        { label: "Cancel event", endpoint: "cancel", terminal: true },
      ],
      REGISTRATION_OPEN: [
        {
          label: "Close registration",
          endpoint: "close-registration",
          terminal: false,
        },
        { label: "Cancel event", endpoint: "cancel", terminal: true },
      ],
      REGISTRATION_CLOSED: [
        { label: "Complete", endpoint: "complete", terminal: true },
        { label: "Cancel event", endpoint: "cancel", terminal: true },
      ],
      COMPLETED: [],
      CANCELLED: [],
    };
    return map[e.status];
  }
  transition(endpoint: string) {
    this.pendingAction.set(null);
    this.load(
      undefined,
      this.api
        .transition(this.organizationId(), this.eventId, endpoint)
        .pipe(
          map(
            (event) =>
              "Event status changed to " +
              event.status.replaceAll("_", " ").toLowerCase() +
              ".",
          ),
        ),
    );
  }
  register() {
    const event = this.event();
    if (!event || !this.canRegister(event) || this.registrationForm.invalid)
      return;
    const v = this.registrationForm.getRawValue();
    this.load(
      undefined,
      this.api
        .register(this.organizationId(), this.eventId, {
          ...v,
          attendeePhone: v.attendeePhone || null,
        })
        .pipe(
          tap(() => this.registrationForm.reset()),
          map((r) => "Attendee " + r.status.toLowerCase() + "."),
        ),
    );
  }
  selfRegister() {
    const event = this.event();
    if (!event || !this.canRegister(event)) return;
    this.load(
      undefined,
      this.api
        .selfRegister(this.organizationId(), this.eventId, {
          attendeeName: null,
          attendeeEmail: null,
          attendeePhone: null,
        })
        .pipe(
          map((r) =>
            r.status === "WAITLISTED"
              ? "You are waitlisted."
              : "You are registered.",
          ),
        ),
    );
  }
  cancel(registration: RegistrationSummary | "self") {
    this.pendingCancel.set(null);
    if (registration === "self") {
      this.load(
        undefined,
        this.api
          .cancelMine(this.organizationId(), this.eventId)
          .pipe(map(() => "Your registration was cancelled.")),
      );
    } else {
      this.registrationAction(registration.id, "cancel");
    }
  }
  registrationAction(id: string, action: "cancel" | "check-in" | "check-out") {
    const message = {
      cancel: "Registration cancelled.",
      "check-in": "Attendee checked in.",
      "check-out": "Attendee checked out.",
    };
    this.load(
      undefined,
      this.api
        .registrationAction(this.organizationId(), id, action)
        .pipe(map(() => message[action])),
    );
  }
  local(v: string) {
    const timestamp = Date.parse(v);
    return Number.isFinite(timestamp)
      ? this.localTime.format(timestamp)
      : "Time unavailable";
  }
}
