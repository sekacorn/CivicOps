import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from "@angular/router";
import { BehaviorSubject } from "rxjs";
import { OrganizationContextService } from "../../core/organization/organization-context.service";
import { EventDetailComponent } from "./event-detail.component";

const event = {
  name: "Cleanup",
  startDateTime: "2030-03-01T12:00:00Z",
  endDateTime: "2030-03-01T13:00:00Z",
  registrationRequired: true,
  waitlistEnabled: true,
  status: "REGISTRATION_OPEN",
};
const row = {
  id: "entry",
  attendeeName: "Sample guest",
  status: "WAITLISTED",
  registrationDate: "2030-02-10T11:00:00Z",
};

describe("Event detail", () => {
  function render(role: string) {
    const org = signal("first");
    const params = new BehaviorSubject(
      convertToParamMap({ organizationId: org(), eventId: "event" }),
    );
    TestBed.configureTestingModule({
      imports: [EventDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: {}, paramMap: params },
        },
        {
          provide: OrganizationContextService,
          useValue: {
            selectedOrganizationId: org,
            hasAnyRole: (...roles: string[]) => roles.includes(role),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(EventDetailComponent);
    const http = TestBed.inject(HttpTestingController);
    const root: HTMLElement = fixture.nativeElement;
    const request = (path: string) =>
      http.expectOne(
        (r) => r.url === `/api/v1/organizations/${org()}/events/event${path}`,
      );
    function refresh(waitlisted = 0) {
      request("").flush(event);
      request("/report").flush({
        capacity: 1,
        registered: 1,
        remainingCapacity: 0,
        waitlisted,
      });
    }
    function click(label: string) {
      const button = Array.from(root.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === label,
      );
      expect(button).toBeDefined();
      button!.click();
      fixture.detectChanges();
    }
    fixture.detectChanges();
    refresh();
    return { org, params, fixture, http, root, refresh, request, click };
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date(event.startDateTime));
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it.each(["VOLUNTEER", "EVENT_COORDINATOR"])(
    "closes registration at the event end without an optional deadline for %s",
    (role) => {
      const staff = role === "EVENT_COORDINATOR";
      const label = staff ? "Register attendee" : "Register myself";
      vi.setSystemTime(Date.parse(event.endDateTime) - 1);
      const { fixture, request, root } = render(role);
      const component = fixture.componentInstance;
      if (staff) {
        request("/registrations").flush({ content: [], totalElements: 0 });
        component.registrationForm.setValue({
          attendeeName: "Guest",
          attendeeEmail: "guest@example.org",
          attendeePhone: "",
        });
      } else {
        request("/registrations/me").flush(null, {
          status: 404,
          statusText: "Not found",
        });
      }
      fixture.detectChanges();
      expect(root.textContent).toContain(label);
      const time = root.querySelector("time")!;
      const status = time.closest('[role="status"]');
      expect(time.getAttribute("datetime")).toBe(event.endDateTime);
      expect(status?.textContent).toContain("Registration cutoff");
      const control = staff
        ? root.querySelector("form input")
        : Array.from(root.querySelectorAll("button")).find(
            (button) => button.textContent?.trim() === label,
          );
      (control as HTMLElement).focus();
      vi.advanceTimersByTime(1);
      // A submission queued before the page refresh must never issue a request.
      if (staff) component.register();
      else component.selfRegister();
      fixture.detectChanges();
      expect(root.textContent).not.toContain(label);
      expect(status?.textContent).toContain("Registration has ended.");
      expect(document.activeElement).toBe(status);
      vi.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(root.textContent).not.toContain(label);
    },
  );

  it("keeps the optional signup deadline inclusive", () => {
    const { fixture, request, root } = render("VOLUNTEER");
    const missing = { status: 404, statusText: "Not found" };
    request("/registrations/me").flush(null, missing);
    fixture.componentInstance.load();
    request("").flush({ ...event, registrationDeadline: event.startDateTime });
    request("/report").flush({ remainingCapacity: 1 });
    request("/registrations/me").flush(null, missing);
    fixture.detectChanges();
    expect(root.textContent).toContain("Register myself");
    expect(root.querySelector("time")?.getAttribute("datetime")).toBe(
      event.startDateTime,
    );
    const focused = document.activeElement;
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(root.textContent).not.toContain("Register myself");
    expect(document.activeElement).toBe(focused);
  });

  it("fails closed when the registration deadline cannot be parsed", () => {
    const { fixture, request, root } = render("EVENT_COORDINATOR");
    request("/registrations").flush({ content: [], totalElements: 0 });
    fixture.componentInstance.load();
    request("").flush({ ...event, registrationDeadline: "invalid" });
    request("/report").flush({ remainingCapacity: 1 });
    request("/registrations").flush({ content: [], totalElements: 0 });
    fixture.detectChanges();
    expect(root.textContent).toContain("Registration is unavailable.");
    expect(root.querySelector("form")).toBeNull();
  });

  it("allows an existing registration to be cancelled after the event ends", () => {
    vi.setSystemTime(Date.parse(event.endDateTime) + 1);
    const { fixture, request, click, refresh, root } = render("VOLUNTEER");
    request("/registrations/me").flush({ ...row, status: "REGISTERED" });
    fixture.detectChanges();
    click("Cancel my registration");
    click("Confirm cancellation");
    request("/registrations/me/cancel").flush({ ...row, status: "CANCELLED" });
    refresh();
    request("/registrations/me").flush(null, {
      status: 404,
      statusText: "Not found",
    });
    fixture.detectChanges();
    expect(root.textContent).toContain("Your registration was cancelled.");
    expect(root.textContent).not.toContain("Register myself");
  });

  it("refreshes a member's own status and report after joining and cancelling the waitlist", () => {
    const { fixture, request, root, click, refresh } = render("VOLUNTEER");
    const path = "/registrations/me";
    const missing = { status: 404, statusText: "Not found" };
    request(path).flush(null, missing);
    fixture.detectChanges();
    click("Register myself");
    const join = request(path);
    expect(join.request.method).toBe("POST");
    join.flush(row);
    refresh(1);
    request(path).flush(row);
    fixture.detectChanges();
    expect(root.querySelector('[role="status"]')?.textContent).toContain(
      "You are waitlisted.",
    );
    expect(root.textContent).toContain("WAITLISTED");
    expect(root.textContent).not.toContain(row.attendeeName);
    expect(root.querySelector("table")).toBeNull();
    click("Cancel my registration");
    click("Confirm cancellation");
    const cancel = request(path + "/cancel");
    expect(cancel.request.method).toBe("POST");
    cancel.flush({ ...row, status: "CANCELLED" });
    refresh();
    request(path).flush(null, missing);
    fixture.detectChanges();
    expect(root.textContent).toContain("Your registration was cancelled.");
    expect(root.textContent).toContain("Register myself");
    expect(fixture.componentInstance.report()?.waitlisted).toBe(0);
  });

  it("restores a member's registration on a closed event", () => {
    const { fixture, request, root, click } = render("VIEWER");
    request("/registrations/me").flush({ ...row, status: "REGISTERED" });
    fixture.detectChanges();
    fixture.componentInstance.load();
    request("").flush({ ...event, status: "REGISTRATION_CLOSED" });
    request("/report").flush({ registered: 1 });
    request("/registrations/me").flush({ ...row, status: "REGISTERED" });
    fixture.detectChanges();
    expect(root.textContent).toContain("REGISTERED");
    expect(root.textContent).not.toContain("Register myself");
    click("Cancel my registration");
    click("Cancel");
    expect(root.querySelector("dialog")).toBeNull();
  });

  it("does not present an unavailable lookup as permission to register", () => {
    const { fixture, request, root } = render("VIEWER");
    request("/registrations/me").flush(null, {
      status: 403,
      statusText: "Forbidden",
    });
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.textContent).not.toContain("Register myself");
  });

  it("lets coordinators reach and cancel a waitlisted entry without losing the current page", () => {
    const { fixture, request, root, refresh, http, click } =
      render("EVENT_COORDINATOR");
    const page = {
      page: 0,
      first: true,
      last: false,
      totalPages: 2,
      totalElements: 51,
      content: [{ ...row, attendeeName: "First" }],
    };
    request("/registrations").flush(page);
    fixture.detectChanges();
    click("Next");
    refresh(1);
    const next = request("/registrations");
    expect(next.request.params.get("page")).toBe("1");
    expect(next.request.params.get("size")).toBe("50");
    const last = { ...page, page: 1, first: false, last: true, content: [row] };
    next.flush(last);
    fixture.detectChanges();
    expect(root.querySelector("table")?.textContent).toContain(
      row.attendeeName,
    );
    expect(root.querySelector("table")?.textContent).not.toContain("Check in");
    click("Cancel");
    click("Confirm cancellation");
    http
      .expectOne("/api/v1/organizations/first/event-registrations/entry/cancel")
      .flush({ ...row, status: "CANCELLED" });
    refresh();
    const reload = request("/registrations");
    expect(reload.request.params.get("page")).toBe("1");
    reload.flush({ ...last, content: [{ ...row, status: "CANCELLED" }] });
    fixture.detectChanges();
    expect(root.querySelector("table")?.textContent).toContain("CANCELLED");
  });

  it("renders a read-only roster for program managers and drops stale responses", () => {
    const { org, params, fixture, request, refresh, root } =
      render("PROGRAM_MANAGER");
    request("/registrations").flush({
      page: 0,
      content: [row],
      totalElements: 1,
      totalPages: 1,
      first: true,
      last: true,
    });
    fixture.detectChanges();
    expect(root.querySelector("table")?.textContent).toContain(
      row.attendeeName,
    );
    expect(
      root.querySelector("table button, form, a, button:not([disabled])"),
    ).toBeNull();
    fixture.componentInstance.load();
    refresh();
    const delayed = request("/registrations");
    org.set("second");
    fixture.detectChanges();
    expect(root.textContent).not.toContain(row.attendeeName);
    params.next(
      convertToParamMap({ organizationId: "second", eventId: "event" }),
    );
    expect(delayed.cancelled).toBe(true);
    refresh();
    request("/registrations").flush({
      page: 0,
      content: [],
      totalElements: 0,
      totalPages: 0,
      first: true,
      last: true,
    });
    fixture.detectChanges();
    expect(root.textContent).toContain("No registrations yet");
  });
});
