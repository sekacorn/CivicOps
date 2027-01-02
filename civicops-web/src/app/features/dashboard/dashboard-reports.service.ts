import { inject, Injectable } from "@angular/core";
import {
  catchError,
  map,
  Observable,
  of,
  startWith,
  Subject,
  switchMap,
} from "rxjs";
import { Role } from "../../core/models/organization.models";
import { BoardApiService } from "../board/board-api.service";
import { CaseApiService } from "../cases/case-api.service";
import { DonationApiService } from "../donations/donation-api.service";
import { EquipmentApiService } from "../equipment/equipment-api.service";
import { EventApiService } from "../events/event-api.service";
import { FacilityApiService } from "../facilities/facility-api.service";
import { FoodPantryApiService } from "../food-pantry/food-pantry-api.service";
import { GrantApiService } from "../grants/grant-api.service";
import { ScholarshipApiService } from "../scholarships/scholarship-api.service";
import { VolunteerApiService } from "../volunteers/volunteer-api.service";

// The async pipe owns these subscriptions. Replacing a report cancels its previous
// request and any retries, including when the selected organization changes.
function report<T>(source: Observable<T>) {
  const retry = new Subject<void>();
  return {
    retry: () => retry.next(),
    state: retry.pipe(
      startWith(undefined),
      switchMap(() =>
        source.pipe(
          map((data) => ({ data, failed: false })),
          catchError(() => of({ data: null, failed: true })),
          startWith({ data: null, failed: false }),
        ),
      ),
    ),
  };
}

type Metrics = Record<string, number>;

function card(
  title: string,
  path: string,
  empty: string,
  source: Observable<Metrics>,
) {
  return {
    title,
    path,
    empty,
    ...report(
      source.pipe(
        map((values) => {
          const rows = Object.entries(values);
          return rows.some(([, value]) => value !== 0) ? rows : [];
        }),
      ),
    ),
  };
}

@Injectable({ providedIn: "root" })
export class DashboardReportsService {
  private readonly grants = inject(GrantApiService);
  private readonly events = inject(EventApiService);
  private readonly volunteers = inject(VolunteerApiService);
  private readonly pantry = inject(FoodPantryApiService);
  private readonly equipment = inject(EquipmentApiService);
  private readonly facilities = inject(FacilityApiService);
  private readonly donations = inject(DonationApiService);
  private readonly cases = inject(CaseApiService);
  private readonly scholarships = inject(ScholarshipApiService);
  private readonly board = inject(BoardApiService);

  forOrganization(org: string, role: Role) {
    const allowed = (...roles: Role[]) =>
      role === "ORG_ADMIN" || roles.includes(role);
    const grants = allowed("GRANT_MANAGER", "PROGRAM_MANAGER", "VIEWER")
      ? report(this.grants.portfolioSummary(org))
      : null;
    const cards: ReturnType<typeof card>[] = [];
    const now = new Date();
    const year = now.getFullYear();
    if (role === "VOLUNTEER") {
      cards.push(
        card(
          "My volunteer work",
          "volunteers",
          "No assignments yet.",
          this.volunteers.myAssignments(org).pipe(
            map((page) => ({
              "My assignments": page.totalElements,
            })),
          ),
        ),
      );
    }
    if (allowed("VOLUNTEER_COORDINATOR", "PROGRAM_MANAGER", "VIEWER")) {
      cards.push(
        card(
          "Volunteers",
          "volunteers",
          "No volunteer activity yet.",
          this.volunteers.report(org, `${year}-01-01`, `${year}-12-31`).pipe(
            map((data) => {
              const metrics: Metrics = {
                "Upcoming shifts": data.upcomingShifts,
                "Open shift places": data.openShiftCapacity,
                [`Approved hours in ${year}`]: data.approvedHours,
              };
              if (allowed("VOLUNTEER_COORDINATOR"))
                metrics["Hour entries awaiting approval"] =
                  data.pendingHourEntries;
              return metrics;
            }),
          ),
        ),
      );
    }
    if (
      allowed(
        "EVENT_COORDINATOR",
        "VOLUNTEER_COORDINATOR",
        "PROGRAM_MANAGER",
        "GRANT_MANAGER",
        "DONATION_MANAGER",
        "VIEWER",
        "VOLUNTEER",
      )
    ) {
      cards.push(
        card(
          "Events from today (UTC)",
          "events",
          "No open registrations, upcoming events or active waiting lists.",
          this.events.summary(org, now.toISOString().slice(0, 10)).pipe(
            map((data) => ({
              "Upcoming events": data.upcomingEvents,
              "Registration open": data.openRegistrationEvents,
              "Seats available": data.availableSeats,
              "Events with unlimited capacity": data.unlimitedEvents,
              "Waitlisted attendees": data.activeWaitlist,
            })),
          ),
        ),
      );
    }
    if (allowed("FOOD_PANTRY_MANAGER", "PROGRAM_MANAGER")) {
      cards.push(
        card(
          "Food pantry",
          "food-pantry",
          "No low stock or expiration alerts.",
          this.pantry.inventoryReport(org).pipe(
            map((data) => ({
              "Low stock items": data.lowStockItemCount,
              "Lots expiring soon": data.expiringSoonLotCount,
              "Expired lots": data.expiredLotCount,
            })),
          ),
        ),
      );
    }
    if (
      allowed(
        "EQUIPMENT_MANAGER",
        "EVENT_COORDINATOR",
        "VOLUNTEER_COORDINATOR",
        "PROGRAM_MANAGER",
        "VIEWER",
      )
    ) {
      cards.push(
        card(
          "Equipment",
          "equipment",
          "No checkouts or maintenance in progress.",
          this.equipment.inventoryReport(org).pipe(
            map((data) => ({
              "Overdue checkouts": data.overdueCheckouts,
              "Assets checked out": data.checkedOutAssets,
              "Assets in maintenance": data.maintenanceAssets,
            })),
          ),
        ),
      );
    }
    if (
      allowed(
        "FACILITY_MANAGER",
        "EVENT_COORDINATOR",
        "PROGRAM_MANAGER",
        "VIEWER",
      )
    ) {
      cards.push(
        card(
          "Facilities",
          "facilities",
          "No pending or approved reservations.",
          this.facilities.report(org).pipe(
            map((data) => ({
              "Pending reservations": data.pendingReservations,
              "Approved reservations": data.approvedReservations,
            })),
          ),
        ),
      );
    }
    if (allowed("DONATION_MANAGER", "PROGRAM_MANAGER", "VIEWER")) {
      cards.push(
        card(
          "Donations",
          "donations",
          "No donations or active campaigns.",
          this.donations.summary(org).pipe(
            map((data) => ({
              "Active campaigns": data.activeCampaigns,
              "Total donations": data.totalDonations,
            })),
          ),
        ),
      );
    }
    if (role === "CASE_WORKER") {
      cards.push(
        card(
          "My cases",
          "cases",
          "No cases assigned.",
          this.cases
            .cases(org, { page: 0 })
            .pipe(map((page) => ({ "Assigned cases": page.totalElements }))),
        ),
      );
    } else if (allowed("CASE_MANAGER", "PROGRAM_MANAGER")) {
      cards.push(
        card(
          "Cases",
          "cases",
          "No active cases or overdue tasks.",
          this.cases.report(org).pipe(
            map((data) => ({
              "Overdue tasks": data.overdueTasks,
              "Open cases": data.openCases,
              "Cases in progress": data.inProgressCases,
              "Cases on hold": data.onHoldCases,
            })),
          ),
        ),
      );
    }
    if (role === "SCHOLARSHIP_REVIEWER") {
      cards.push(
        card(
          "My scholarship reviews",
          "scholarships",
          "No reviews assigned.",
          this.scholarships
            .myReviews(org)
            .pipe(map((page) => ({ "Assigned reviews": page.totalElements }))),
        ),
      );
    } else if (allowed("SCHOLARSHIP_MANAGER", "PROGRAM_MANAGER")) {
      cards.push(
        card(
          "Scholarships",
          "scholarships",
          "No active programs or pending applications.",
          this.scholarships.summary(org).pipe(
            map((data) => ({
              "Active programs": data.activePrograms,
              "Submitted applications": data.applicationsSubmitted,
              "Applications under review": data.applicationsUnderReview,
            })),
          ),
        ),
      );
    }
    if (role === "BOARD_MEMBER") {
      cards.push(
        card(
          "Board meetings",
          "board",
          "No published meetings.",
          this.board.meetings(org, { page: 0, status: "PUBLISHED" }).pipe(
            map((page) => ({
              "Published meetings": page.totalElements,
            })),
          ),
        ),
      );
    } else if (allowed("BOARD_MANAGER", "PROGRAM_MANAGER")) {
      cards.push(
        card(
          "Board",
          "board",
          "No board activity yet.",
          this.board.summaryReport(org).pipe(
            map((data) => ({
              "Active board members": data.activeBoardMembers,
              "Active committees": data.activeCommittees,
              "Meetings without quorum": data.quorumFailures,
            })),
          ),
        ),
      );
    }
    return { org, grants, cards };
  }
}
