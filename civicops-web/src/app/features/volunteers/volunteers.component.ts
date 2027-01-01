import {
  Component,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { forkJoin, of, Observable, Subscription } from "rxjs";
import { ApiErrorService } from "../../core/http/api-error.service";
import { ApiError, PageResponse } from "../../core/models/api.models";
import {
  LinkableMember,
  Opportunity,
  VolunteerDetail,
  VolunteerHour,
  VolunteerReport,
  VolunteerShift,
  VolunteerSummary,
} from "../../core/models/operations.models";
import { OrganizationContextService } from "../../core/organization/organization-context.service";
import { ApiErrorComponent } from "../../shared/components/api-error.component";
import { ConfirmationDialogComponent } from "../../shared/components/confirmation-dialog.component";
import { PaginationComponent } from "../../shared/components/pagination.component";
import { StatusBadgeComponent } from "../../shared/components/status-badge.component";
import { VolunteerApiService } from "./volunteer-api.service";
import { VolunteerWorkComponent } from "./volunteer-work.component";
import { FormFeedbackDirective } from "../form-feedback.directive";

@Component({
  selector: "cop-volunteers",
  imports: [
    FormFeedbackDirective,
    ReactiveFormsModule,
    RouterLink,
    ApiErrorComponent,
    PaginationComponent,
    StatusBadgeComponent,
    ConfirmationDialogComponent,
    VolunteerWorkComponent,
  ],
  template: `<header class="page-header">
      <div>
        <p class="eyebrow">PEOPLE & SERVICE</p>
        <h1>{{ personal() ? "My volunteer work" : "Volunteers" }}</h1>
        @if (!personal()) {
          <p>
            Profiles, opportunities, shifts, assignments, and approved service
            hours.
          </p>
        }
      </div>
      <div class="actions">
        @if (canManageVolunteers()) {
          <button
            class="button button--secondary"
            [attr.aria-expanded]="showVolunteer()"
            (click)="showVolunteer.set(!showVolunteer())"
          >
            New volunteer
          </button>
        }
        @if (canManageOpportunities()) {
          <button
            class="button button--primary"
            [attr.aria-expanded]="showOpportunity()"
            (click)="showOpportunity.set(!showOpportunity())"
          >
            New opportunity
          </button>
        }
      </div>
    </header>
    <cop-api-error [error]="error()" />
    <p role="status" aria-atomic="true">{{ message() }}</p>
    @if (personal() && error()?.status === 403) {
      <p>
        Ask an organization administrator to check your membership and link your
        volunteer profile.
      </p>
    }
    @if (!personal()) {
      @if (showVolunteer()) {
        <form
          copFormFeedback
          [formGroup]="volunteerForm"
          (ngSubmit)="createVolunteer()"
        >
          <label>First name<input formControlName="firstName" /></label
          ><label>Last name<input formControlName="lastName" /></label
          ><label>Email<input type="email" formControlName="email" /></label
          ><label>Phone<input formControlName="phone" /></label
          ><label
            >Start date<input type="date" formControlName="startDate" /></label
          ><label
            >Skills<input
              formControlName="skills"
              placeholder="food service, outreach"
          /></label>
          @if (canLink()) {
            <label
              >Member account
              <select formControlName="userId">
                <option value="">Leave unlinked</option>
                @for (m of members(); track m.userId) {
                  <option [value]="m.userId">
                    {{ m.firstName }} {{ m.lastName }} ·
                    {{ m.userId.slice(0, 8) }}
                  </option>
                }
              </select>
            </label>
          }
          <button class="button button--primary">Create volunteer</button>
        </form>
      }
      @if (showOpportunity()) {
        <form
          copFormFeedback
          [formGroup]="opportunityForm"
          (ngSubmit)="createOpportunity()"
        >
          <label>Title<input formControlName="title" /></label
          ><label>Location<input formControlName="location" /></label
          ><label
            >Starts<input
              type="datetime-local"
              formControlName="startAt" /></label
          ><label
            >Ends<input type="datetime-local" formControlName="endAt" /></label
          ><label
            >Maximum volunteers<input
              type="number"
              min="1"
              formControlName="maximumVolunteers" /></label
          ><label>Linked event ID<input formControlName="eventId" /></label
          ><label
            >Description<textarea
              formControlName="description"
            ></textarea></label
          ><button class="button button--primary">Create opportunity</button>
        </form>
      }
      @if (report(); as r) {
        <section class="metrics" aria-label="Volunteer report">
          <article>
            <span>Active volunteers</span
            ><strong>{{ r.activeVolunteers }}</strong>
          </article>
          <article>
            <span>Approved hours</span><strong>{{ r.approvedHours }}</strong>
          </article>
          <article>
            <span>Open opportunities</span
            ><strong>{{ r.openOpportunities }}</strong>
          </article>
          <article>
            <span>Upcoming shifts</span><strong>{{ r.upcomingShifts }}</strong>
          </article>
          <article>
            <span>Open shift capacity</span
            ><strong>{{ r.openShiftCapacity }}</strong>
          </article>
        </section>
      }
      <div class="columns">
        <section class="panel">
          <h2>Volunteer directory</h2>
          <div
            class="table-wrap"
            tabindex="0"
            role="region"
            aria-label="Volunteer directory"
          >
            <table aria-label="Volunteer directory">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Status</th>
                  <th scope="col">Skills</th>
                </tr>
              </thead>
              <tbody>
                @for (v of volunteers()?.content ?? []; track v.id) {
                  <tr>
                    <th scope="row">
                      @if (canManageVolunteers()) {
                        <button
                          class="link"
                          (click)="openVolunteer(v.id)"
                          [attr.aria-expanded]="
                            selectedVolunteer()?.id === v.id
                          "
                        >
                          {{ v.firstName }} {{ v.lastName }}
                        </button>
                      } @else {
                        {{ v.firstName }} {{ v.lastName }}
                      }
                    </th>
                    <td><cop-status-badge [status]="v.status" /></td>
                    <td>{{ v.skills.join(", ") || "—" }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (volunteers(); as p) {
            <cop-pagination
              [page]="p.page"
              [totalPages]="p.totalPages"
              [totalElements]="p.totalElements"
              [first]="p.first"
              [last]="p.last"
              (pageChange)="load($event)"
            />
          }
        </section>
        <section class="panel">
          <h2>Opportunities</h2>
          @for (o of opportunities()?.content ?? []; track o.id) {
            <article>
              <button class="link" (click)="openOpportunity(o)">
                <strong>{{ o.title }}</strong>
              </button>
              <p>
                {{ local(o.startAt) }} · {{ o.location || "Location pending" }}
              </p>
              <cop-status-badge [status]="o.status" />
            </article>
          } @empty {
            <p>No opportunities.</p>
          }
          @if (opportunities(); as p) {
            @if (p.totalPages > 1) {
              <cop-pagination
                [page]="p.page"
                [totalPages]="p.totalPages"
                [totalElements]="p.totalElements"
                [first]="p.first"
                [last]="p.last"
                (pageChange)="load(volunteers()?.page, $event)"
              />
            }
          }
        </section>
      </div>
    }
    @if (selectedVolunteer(); as v) {
      <section class="panel detail">
        <div class="section-head">
          <h2>{{ v.firstName }} {{ v.lastName }}</h2>
          <cop-status-badge [status]="v.status" />
        </div>
        @if (!personal()) {
          <p>{{ v.email }} · {{ v.phone || "No phone" }}</p>
          <p>Skills · {{ v.skills.join(", ") || "None recorded" }}</p>
          @if (canLink()) {
            @if (v.userId) {
              <p>Member account linked.</p>
            } @else if (members().length) {
              <form
                class="inline"
                copFormFeedback
                [formGroup]="linkForm"
                (ngSubmit)="confirmLink()"
              >
                <label
                  >Member account
                  <select formControlName="userId">
                    <option value="">Choose a volunteer member</option>
                    @for (m of members(); track m.userId) {
                      <option [value]="m.userId">
                        {{ m.firstName }} {{ m.lastName }} ·
                        {{ m.userId.slice(0, 8) }}
                      </option>
                    }
                  </select>
                </label>
                <button class="button button--primary">Link member</button>
              </form>
            } @else {
              <p>No unlinked volunteer members are available.</p>
            }
          }
        }
        <cop-volunteer-work
          [organizationId]="organizationId"
          [volunteerId]="v.id"
          [personal]="personal()"
          (recorded)="load()"
        />
        @if (linking(); as m) {
          <cop-confirmation-dialog
            title="Link member account?"
            [message]="
              m.firstName +
              ' ' +
              m.lastName +
              ' (' +
              m.userId.slice(0, 8) +
              ') will be able to see assignments and hours for ' +
              v.firstName +
              ' ' +
              v.lastName +
              '. This account cannot be replaced here.'
            "
            confirmLabel="Link member"
            (cancelled)="linking.set(null)"
            (confirmed)="link(v.id, m.userId)"
          />
        }
      </section>
    }
    @if (selectedOpportunity(); as o) {
      <section class="panel detail">
        <div class="section-head">
          <h2>{{ o.title }}</h2>
          <div class="actions">
            <cop-status-badge [status]="o.status" />
            @if (canManageOpportunities() && o.status === "DRAFT") {
              <button
                class="button button--primary"
                (click)="transition(o.id, 'open')"
              >
                Open
              </button>
            }
            @if (canManageOpportunities() && o.status === "OPEN") {
              <button
                class="button button--secondary"
                (click)="transition(o.id, 'close')"
              >
                Close
              </button>
            }
          </div>
        </div>
        <p>{{ o.description }}</p>
        <p>{{ local(o.startAt) }} – {{ local(o.endAt) }}</p>
        @if (o.eventId) {
          <p>
            Event:
            <a
              [routerLink]="[
                '/organizations',
                organizationId,
                'events',
                o.eventId,
              ]"
              >{{ o.eventId }}</a
            >
          </p>
        }
        <h3>Shifts</h3>
        @if (canManageOpportunities()) {
          <button
            class="button button--secondary"
            [attr.aria-expanded]="showShift()"
            (click)="showShift.set(!showShift())"
          >
            Add shift
          </button>
        }
        @if (showShift()) {
          <form
            copFormFeedback
            [formGroup]="shiftForm"
            (ngSubmit)="createShift(o.id)"
          >
            <label>Title<input formControlName="title" /></label
            ><label
              >Starts<input
                type="datetime-local"
                formControlName="startAt" /></label
            ><label
              >Ends<input
                type="datetime-local"
                formControlName="endAt" /></label
            ><label
              >Capacity<input
                type="number"
                min="1"
                formControlName="capacity" /></label
            ><button class="button button--primary">Create shift</button>
          </form>
        }
        @for (s of shifts()?.content ?? []; track s.id) {
          <div class="shift">
            <strong>{{ s.title }}</strong> · {{ local(s.startAt) }} · Capacity
            {{ s.capacity }}
            @if (canManageVolunteers() && o.status === "OPEN") {
              <form
                copFormFeedback
                class="inline"
                [formGroup]="assignmentForm"
                (ngSubmit)="assign(s.id)"
              >
                <label
                  >Volunteer<select formControlName="volunteerId">
                    <option value="">Select volunteer</option>
                    @for (v of volunteers()?.content ?? []; track v.id) {
                      <option [value]="v.id">
                        {{ v.firstName }} {{ v.lastName }}
                      </option>
                    }
                  </select></label
                ><button class="button button--secondary">Assign</button>
              </form>
            }
          </div>
        }
        @if (shifts(); as p) {
          @if (p.totalPages > 1) {
            <cop-pagination
              [page]="p.page"
              [totalPages]="p.totalPages"
              [totalElements]="p.totalElements"
              [first]="p.first"
              [last]="p.last"
              (pageChange)="openOpportunity(o, $event)"
            />
          }
        }
      </section>
    }
    @if (canManageVolunteers()) {
      <section class="panel detail">
        <h2>Pending hours</h2>
        @for (h of hours()?.content ?? []; track h.id) {
          <p>
            {{ h.serviceDate }} · {{ h.hours }} hours · {{ h.volunteerName }} ·
            {{ h.shiftTitle || "Unassigned" }}
            <button
              class="button button--primary"
              (click)="review(h, 'approve')"
            >
              Approve</button
            ><button
              class="button button--secondary"
              (click)="review(h, 'reject')"
            >
              Reject
            </button>
          </p>
        } @empty {
          <p>No pending hour entries.</p>
        }
        @if (hours(); as p) {
          @if (p.totalPages > 1) {
            <cop-pagination
              [page]="p.page"
              [totalPages]="p.totalPages"
              [totalElements]="p.totalElements"
              [first]="p.first"
              [last]="p.last"
              (pageChange)="
                load(volunteers()?.page, opportunities()?.page, $event)
              "
            />
          }
        }
      </section>
    }`,
  styles: `
    .actions,
    .section-head {
      display: flex;
      gap: 0.6rem;
      align-items: center;
      flex-wrap: wrap;
    }
    .section-head {
      justify-content: space-between;
    }
    .columns {
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
      gap: 1rem;
    }
    .columns article {
      padding: 0.8rem 0;
      border-bottom: 1px solid var(--line);
    }
    .columns article p {
      margin: 0.2rem 0;
      color: var(--ink-muted);
    }
    .panel {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    form {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.75rem;
      padding: 1rem;
      margin-bottom: 1rem;
      background: white;
      border: 1px solid var(--line);
    }
    label {
      display: grid;
      gap: 0.3rem;
      min-width: 0;
    }
    input,
    select,
    textarea {
      min-width: 0;
      width: 100%;
    }
    .link {
      padding: 0;
      color: #12647a;
      background: none;
      border: 0;
      text-align: left;
      text-decoration: underline;
      cursor: pointer;
    }
    .detail {
      margin-top: 1rem;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 0.75rem;
      margin: 1rem 0;
    }
    .metrics article {
      display: grid;
      gap: 0.25rem;
      padding: 1rem;
      background: white;
      border: 1px solid var(--line);
    }
    .metrics span {
      color: var(--ink-muted);
    }
    .shift {
      padding: 0.8rem 0;
      border-bottom: 1px solid var(--line);
    }
    form.inline {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      margin: 0.5rem 0;
      padding: 0.5rem;
    }
    .inline label {
      flex: 1 1 14rem;
    }
    @media (max-width: 850px) {
      .columns,
      form,
      .metrics {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class VolunteersComponent implements OnInit {
  private readonly api = inject(VolunteerApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);
  private readonly errors = inject(ApiErrorService);
  private readonly context = inject(OrganizationContextService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly work = viewChild(VolunteerWorkComponent);
  private requests = new Subscription();
  private profileRequest?: Subscription;
  private shiftsRequest?: Subscription;
  private listRequest?: Subscription;
  readonly members = signal<LinkableMember[]>([]);
  readonly linking = signal<LinkableMember | null>(null);
  readonly message = signal("");
  readonly linkForm = this.fb.nonNullable.group({
    userId: ["", Validators.required],
  });
  readonly volunteers = signal<PageResponse<VolunteerSummary> | null>(null);
  readonly opportunities = signal<PageResponse<Opportunity> | null>(null);
  readonly hours = signal<PageResponse<VolunteerHour> | null>(null);
  readonly report = signal<VolunteerReport | null>(null);
  readonly selectedVolunteer = signal<VolunteerDetail | null>(null);
  readonly selectedOpportunity = signal<Opportunity | null>(null);
  readonly shifts = signal<PageResponse<VolunteerShift> | null>(null);
  readonly error = signal<ApiError | null>(null);
  readonly showVolunteer = signal(false);
  readonly showOpportunity = signal(false);
  readonly showShift = signal(false);
  organizationId = "";
  readonly volunteerForm = this.fb.nonNullable.group({
    userId: [""],
    firstName: ["", Validators.required],
    lastName: ["", Validators.required],
    email: ["", [Validators.required, Validators.email]],
    phone: [""],
    startDate: [new Date().toISOString().slice(0, 10)],
    skills: [""],
  });
  readonly opportunityForm = this.fb.nonNullable.group({
    title: ["", Validators.required],
    description: [""],
    location: [""],
    startAt: ["", Validators.required],
    endAt: ["", Validators.required],
    maximumVolunteers: [10],
    eventId: [""],
  });
  readonly shiftForm = this.fb.nonNullable.group({
    title: ["", Validators.required],
    startAt: ["", Validators.required],
    endAt: ["", Validators.required],
    capacity: [5],
  });
  readonly assignmentForm = this.fb.nonNullable.group({
    volunteerId: ["", Validators.required],
  });
  ngOnInit() {
    this.destroyRef.onDestroy(() => this.requests.unsubscribe());
    this.route.paramMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.requests.unsubscribe();
        this.requests = new Subscription();
        this.organizationId = params.get("organizationId") ?? "";
        this.selectedVolunteer.set(null);
        this.selectedOpportunity.set(null);
        this.report.set(null);
        this.shifts.set(null);
        this.volunteers.set(null);
        this.opportunities.set(null);
        this.hours.set(null);
        this.members.set([]);
        this.linking.set(null);
        this.showVolunteer.set(false);
        this.showOpportunity.set(false);
        this.showShift.set(false);
        this.volunteerForm.reset();
        this.opportunityForm.reset();
        this.assignmentForm.reset();
        this.shiftForm.reset();
        this.linkForm.reset();
        this.error.set(null);
        this.message.set("");
        if (this.personal()) this.openVolunteer("me");
        else {
          this.load();
          if (this.canLink())
            this.request(
              this.api.linkableMembers(this.organizationId),
              (members) => this.members.set(members),
            );
        }
      });
  }
  private request<T>(source: Observable<T>, next: (value: T) => void) {
    const request = source.subscribe({
      next,
      error: (e: unknown) => {
        this.error.set(this.errors.from(e));
        this.message.set("");
      },
    });
    this.requests.add(request);
    return request;
  }
  personal() {
    return this.context.selectedRole() === "VOLUNTEER";
  }
  canLink() {
    return this.context.selectedRole() === "ORG_ADMIN";
  }
  load(
    page = this.volunteers()?.page ?? 0,
    opportunities = this.opportunities()?.page ?? 0,
    pending = this.hours()?.page ?? 0,
  ) {
    if (this.personal()) return;
    this.listRequest?.unsubscribe();
    const year = new Date().getFullYear();
    this.listRequest = this.request(
      forkJoin({
        volunteers: this.api.volunteers(this.organizationId, page),
        opportunities: this.api.opportunities(
          this.organizationId,
          opportunities,
        ),
        hours: this.canManageVolunteers()
          ? this.api.hours(this.organizationId, "SUBMITTED", pending)
          : of(null),
        report: this.api.report(
          this.organizationId,
          `${year}-01-01`,
          `${year}-12-31`,
        ),
      }),
      (r) => {
        this.volunteers.set(r.volunteers);
        this.opportunities.set(r.opportunities);
        this.hours.set(r.hours);
        this.report.set(r.report);
      },
    );
  }
  canManageVolunteers() {
    return this.context.hasAnyRole("ORG_ADMIN", "VOLUNTEER_COORDINATOR");
  }
  canManageOpportunities() {
    return this.context.hasAnyRole(
      "ORG_ADMIN",
      "VOLUNTEER_COORDINATOR",
      "PROGRAM_MANAGER",
    );
  }
  createVolunteer() {
    if (this.volunteerForm.invalid) return;
    const v = this.volunteerForm.getRawValue();
    this.request(
      this.api.createVolunteer(this.organizationId, {
        ...v,
        userId: (this.canLink() && v.userId) || null,
        phone: v.phone || null,
        skills: v.skills
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        status: "ACTIVE",
      }),
      (r) => {
        this.showVolunteer.set(false);
        this.volunteerForm.reset();
        this.profileRequest?.unsubscribe();
        this.linkForm.reset();
        this.selectedVolunteer.set(r);
        this.members.update((rows) =>
          rows.filter((m) => m.userId !== r.userId),
        );
        this.message.set("Volunteer created.");
        this.error.set(null);
        this.load();
      },
    );
  }
  confirmLink() {
    if (this.linkForm.invalid) return;
    this.linking.set(
      this.members().find(
        (m) => m.userId === this.linkForm.controls.userId.value,
      ) ?? null,
    );
  }
  link(profile: string, userId: string) {
    this.linking.set(null);
    this.request(this.api.link(this.organizationId, profile, userId), (v) => {
      if (this.selectedVolunteer()?.id === profile)
        this.selectedVolunteer.set(v);
      this.linkForm.reset();
      if (this.volunteerForm.controls.userId.value === userId)
        this.volunteerForm.controls.userId.reset();
      this.members.update((rows) => rows.filter((m) => m.userId !== userId));
      this.message.set("Member account linked.");
      this.error.set(null);
    });
  }
  createOpportunity() {
    if (this.opportunityForm.invalid) return;
    const v = this.opportunityForm.getRawValue();
    this.request(
      this.api.createOpportunity(this.organizationId, {
        ...v,
        description: v.description || null,
        location: v.location || null,
        startAt: new Date(v.startAt).toISOString(),
        endAt: new Date(v.endAt).toISOString(),
        minimumVolunteers: null,
        eventId: v.eventId || null,
      }),
      (r) => {
        this.showOpportunity.set(false);
        this.openOpportunity(r);
        this.load();
      },
    );
  }
  openVolunteer(id: string) {
    this.profileRequest?.unsubscribe();
    this.selectedVolunteer.set(null);
    this.linkForm.reset();
    this.message.set("Loading volunteer…");
    this.error.set(null);
    this.profileRequest = this.request(
      this.api.volunteer(this.organizationId, id),
      (v) => {
        this.message.set("");
        this.selectedVolunteer.set(v);
      },
    );
  }
  openOpportunity(o: Opportunity, page = 0) {
    this.shiftsRequest?.unsubscribe();
    this.shifts.set(null);
    this.selectedOpportunity.set(o);
    this.shiftsRequest = this.request(
      this.api.shifts(this.organizationId, o.id, page),
      (s) => this.shifts.set(s),
    );
  }
  transition(id: string, action: string) {
    this.request(
      this.api.transitionOpportunity(this.organizationId, id, action),
      (r) => {
        if (this.selectedOpportunity()?.id === id)
          this.selectedOpportunity.set(r);
        this.load();
      },
    );
  }
  createShift(id: string) {
    if (this.shiftForm.invalid) return;
    const v = this.shiftForm.getRawValue();
    this.request(
      this.api.createShift(this.organizationId, id, {
        ...v,
        startAt: new Date(v.startAt).toISOString(),
        endAt: new Date(v.endAt).toISOString(),
      }),
      () => {
        const current = this.selectedOpportunity();
        if (current && current.id === id) this.openOpportunity(current);
      },
    );
  }
  assign(shiftId: string) {
    if (this.assignmentForm.invalid) return;
    this.request(
      this.api.assign(
        this.organizationId,
        shiftId,
        this.assignmentForm.getRawValue().volunteerId,
      ),
      (row) => {
        this.assignmentForm.reset();
        this.error.set(null);
        this.message.set("Volunteer assigned.");
        if (this.selectedVolunteer()?.id === row.volunteerId)
          this.work()?.loadAssignments();
        else this.openVolunteer(row.volunteerId);
        this.load();
      },
    );
  }
  review(h: VolunteerHour, action: "approve" | "reject") {
    this.request(
      this.api.reviewHours(
        this.organizationId,
        h.id,
        action,
        action === "reject" ? "Not approved" : undefined,
      ),
      () => {
        this.message.set(
          action === "approve" ? "Hours approved." : "Hours rejected.",
        );
        this.error.set(null);
        const p = this.hours();
        this.load(
          undefined,
          undefined,
          p && p.content.length === 1 ? Math.max(0, p.page - 1) : p?.page,
        );
      },
    );
  }
  local(value: string) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  }
}
