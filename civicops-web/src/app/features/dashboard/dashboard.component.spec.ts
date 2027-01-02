import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { Role } from "../../core/models/organization.models";
import { OrganizationContextService } from "../../core/organization/organization-context.service";
import { DashboardComponent } from "./dashboard.component";

describe("Dashboard", () => {
  function render(role: Role) {
    const org = signal("first");
    const selectedRole = signal(role);
    TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: OrganizationContextService,
          useValue: {
            selectedOrganizationId: org,
            selectedOrganization: () => ({ name: org() }),
            selectedRole,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
    const http = TestBed.inject(HttpTestingController);
    const root: HTMLElement = fixture.nativeElement;
    const request = (path: string) =>
      http.expectOne((r) => r.url === `/api/v1/organizations/${org()}/${path}`);
    return { fixture, org, selectedRole, root, http, request };
  }
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it("shows only personal volunteer work and public event totals to a volunteer", () => {
    const { fixture, root, request } = render("VOLUNTEER");
    request("volunteers/me/assignments").flush({
      content: [{ shiftTitle: "Private shift" }],
      totalElements: 37,
    });
    const events = request("event-reports/summary");
    expect(events.request.params.get("from")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    events.flush({
      totalEvents: 9,
      upcomingEvents: 4,
      openRegistrationEvents: 2,
      availableSeats: 8,
      unlimitedEvents: 1,
      activeWaitlist: 5,
    });
    fixture.detectChanges();
    expect(root.textContent).toContain("My assignments37");
    expect(root.textContent).toContain("Upcoming events4");
    expect(root.textContent).toContain("Registration open2");
    expect(root.textContent).toContain("Seats available8");
    expect(root.textContent).toContain("Waitlisted attendees5");
    expect(root.textContent).not.toContain("Private shift");
    expect(root.textContent).not.toContain("awaiting approval");
    expect(
      root.querySelector('a[href="/organizations/first/volunteers"]'),
    ).not.toBeNull();
  });

  it("keeps pending, empty, failed and retried reports independent", () => {
    const { fixture, root, request } = render("VOLUNTEER_COORDINATOR");
    request("volunteer-reports/summary").flush({
      pendingHourEntries: 14,
      upcomingShifts: 23,
      openShiftCapacity: 8,
      approvedHours: 100,
    });
    request("equipment-reports/summary").flush(
      { reason: "Private failure" },
      { status: 500, statusText: "Error" },
    );
    fixture.detectChanges();
    expect(root.textContent).toContain("Hour entries awaiting approval14");
    expect(root.textContent).toContain("Loading Events");
    expect(root.textContent).not.toContain("Private failure");
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      "Equipment",
    );
    root
      .querySelector<HTMLButtonElement>('button[aria-label="Retry Equipment"]')!
      .click();
    request("equipment-reports/summary").flush({
      overdueCheckouts: 7,
      checkedOutAssets: 9,
      maintenanceAssets: 1,
    });
    request("event-reports/summary").flush({
      totalEvents: 3,
      upcomingEvents: 0,
      openRegistrationEvents: 0,
      availableSeats: 0,
      unlimitedEvents: 0,
      activeWaitlist: 0,
    });
    fixture.detectChanges();
    expect(root.textContent).toContain("Overdue checkouts7");
    expect(root.textContent).toContain("No open registrations");
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it("clears rendered and in-flight data on a switch, even for the same role", () => {
    const { fixture, root, org, request, selectedRole } =
      render("GRANT_MANAGER");
    request("grant-reports/summary").flush({
      totalGrants: 1,
      activeGrants: 1,
      totalAwarded: 98000,
      totalSpent: 0,
      remainingBalance: 98000,
      reportsDueSoon: 1,
    });
    const delayed = request("event-reports/summary");
    fixture.detectChanges();
    expect(root.textContent).toContain("98,000");
    org.set("second");
    fixture.detectChanges();
    expect(delayed.cancelled).toBe(true);
    expect(root.textContent).not.toContain("98,000");
    expect(root.querySelector('a[href*="/first/"]')).toBeNull();
    const staleGrants = request("grant-reports/summary");
    const staleEvents = request("event-reports/summary");
    selectedRole.set("FOOD_PANTRY_MANAGER");
    fixture.detectChanges();
    expect(staleGrants.cancelled && staleEvents.cancelled).toBe(true);
    request("food-pantry-reports/inventory-summary").flush({
      lowStockItemCount: 4,
      expiredLotCount: 0,
      expiringSoonLotCount: 1,
    });
    fixture.detectChanges();
    expect(root.textContent).toContain("Low stock items4");
    expect(
      root.querySelector('a[href="/organizations/second/food-pantry"]'),
    ).not.toBeNull();
  });

  it.each([
    ["CASE_WORKER", "cases", "Assigned cases"],
    ["SCHOLARSHIP_REVIEWER", "scholarship-reviews/me", "Assigned reviews"],
    ["BOARD_MEMBER", "board-meetings", "Published meetings"],
  ] as const)("uses the authorized work list for %s", (role, path, label) => {
    const { fixture, root, request } = render(role);
    request(path).flush({ content: [], totalElements: 22 });
    fixture.detectChanges();
    expect(root.textContent).toContain(label + "22");
  });

  it("shows no coordinator-only hour counts to a viewer", () => {
    const { fixture, root, http, request } = render("VIEWER");
    request("grant-reports/summary").flush({ totalGrants: 0 });
    request("volunteer-reports/summary").flush({
      pendingHourEntries: 12,
      upcomingShifts: 1,
      openShiftCapacity: 2,
      approvedHours: 3,
    });
    const others = http.match(() => true);
    expect(others.map((r) => r.request.url.split("/").at(-2)).sort()).toEqual([
      "donation-reports",
      "equipment-reports",
      "event-reports",
      "facility-reports",
    ]);
    fixture.detectChanges();
    expect(root.textContent).not.toContain("awaiting approval");
    expect(root.textContent).toContain("No grants yet");
  });
});
