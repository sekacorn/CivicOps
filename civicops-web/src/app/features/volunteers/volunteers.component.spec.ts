import { provideHttpClient } from "@angular/common/http";
import {
  HttpTestingController,
  provideHttpClientTesting,
} from "@angular/common/http/testing";
import { TestBed } from "@angular/core/testing";
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from "@angular/router";
import { BehaviorSubject } from "rxjs";
import { Role } from "../../core/models/organization.models";
import { OrganizationContextService } from "../../core/organization/organization-context.service";
import { VolunteersComponent } from "./volunteers.component";

const page = (content: object[]) => ({
  content,
  page: 0,
  size: 20,
  first: true,
  last: true,
  totalElements: content.length,
  totalPages: 1,
});
const profile = {
  id: "profile",
  firstName: "Ada",
  lastName: "Test",
  skills: [],
  status: "ACTIVE",
};
const row = {
  id: "assignment",
  shiftTitle: "Sort supplies",
  status: "REGISTERED",
  shiftStartAt: "2026-05-01T12:00:00Z",
  shiftEndAt: "2026-05-01T14:00:00Z",
};

function setup(role: Role) {
  const route = new BehaviorSubject(
    convertToParamMap({ organizationId: "one" }),
  );
  TestBed.configureTestingModule({
    imports: [VolunteersComponent],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: route } },
      {
        provide: OrganizationContextService,
        useValue: {
          selectedRole: () => role,
          hasAnyRole: (...roles: Role[]) =>
            roles.includes(role) || role === "ORG_ADMIN",
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(VolunteersComponent);
  const http = TestBed.inject(HttpTestingController);
  const request = (path: string, org = "one") =>
    http.expectOne((req) => req.url === "/api/v1/organizations/" + org + path);
  const root: HTMLElement = fixture.nativeElement;
  const button = (label: string) =>
    Array.from(root.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === label,
    )!;
  const render = () => fixture.detectChanges();
  const staff = () => {
    request("/volunteers").flush(page([profile]));
    request("/volunteer-opportunities").flush(page([]));
    request("/volunteer-reports/summary").flush({});
    request("/volunteer-hours").flush(page([]));
    render();
  };
  render();
  return {
    http,
    route,
    request,
    root,
    button,
    render,
    staff,
    component: fixture.componentInstance,
  };
}

describe("Volunteer work", () => {
  it("uses only personal routes, omits ineligible assignments, submits linked and unrelated hours", () => {
    const { request, http, root, button, render } = setup("VOLUNTEER");
    request("/volunteers/me").flush(profile);
    render();
    request("/volunteers/me/assignments").flush(
      page([
        row,
        { ...row, id: "bad", status: "CANCELLED" },
        { ...row, id: "missed", status: "NO_SHOW" },
      ]),
    );
    request("/volunteers/me/hours").flush(page([]));
    render();
    expect(root.textContent).not.toMatch(
      /Volunteer directory|Pending hours|Check in|Member account/,
    );
    const select = root.querySelector("select")!;
    expect(Array.from(select.options, (o) => o.value)).toEqual([
      "",
      "assignment",
    ]);
    select.value = "assignment";
    select.dispatchEvent(new Event("change"));
    button("Record hours").click();
    const linked = request("/volunteer-hours");
    expect(linked.request.body).toMatchObject({
      volunteerId: "profile",
      assignmentId: "assignment",
    });
    linked.flush({});
    request("/volunteers/me/hours").flush(
      page([{ id: "entry", status: "SUBMITTED", hours: 1 }]),
    );
    render();
    expect(root.textContent).toContain("SUBMITTED");
    button("Record hours").click();
    expect(request("/volunteer-hours").request.body.assignmentId).toBeNull();
    http.verify();
  });

  it("clears the prior profile and cancels outstanding data on organization changes", () => {
    const { request, http, route, render, root } = setup("VOLUNTEER");
    request("/volunteers/me").flush(profile);
    render();
    const delayed = request("/volunteers/me/assignments");
    request("/volunteers/me/hours").flush(page([]));
    route.next(convertToParamMap({ organizationId: "two" }));
    render();
    expect(root.textContent).not.toContain("Ada");
    expect(delayed.cancelled).toBe(true);
    request("/volunteers/me", "two").flush(
      {},
      { status: 403, statusText: "Forbidden" },
    );
    render();
    expect(root.textContent).toContain("link your volunteer profile");
    http.verify();
  });

  it("lets coordinators check attendance and choose hours for the selected profile without accessing accounts", () => {
    const { request, http, staff, button, render, root } = setup(
      "VOLUNTEER_COORDINATOR",
    );
    staff();
    button("Ada Test").click();
    request("/volunteers/profile").flush(profile);
    render();
    request("/volunteers/profile/assignments").flush(page([row]));
    render();
    button("Check in").click();
    request("/volunteer-assignments/assignment/check-in").flush({});
    request("/volunteers/profile/assignments").flush(
      page([
        { ...row, status: "CONFIRMED", checkedInAt: "2026-05-01T12:00:00Z" },
      ]),
    );
    render();
    expect(button("Check out")).toBeTruthy();
    expect(button("Cancel assignment")).toBeUndefined();
    const select = root.querySelector("select")!;
    select.value = "assignment";
    select.dispatchEvent(new Event("change"));
    button("Record hours").click();
    expect(request("/volunteer-hours").request.body).toMatchObject({
      volunteerId: "profile",
      assignmentId: "assignment",
    });
    http.verify();
  });

  it("describes attendance actions and retains focus only on the affected shift", () => {
    const { request, http, staff, button, render, root } = setup(
      "VOLUNTEER_COORDINATOR",
    );
    staff();
    button("Ada Test").click();
    request("/volunteers/profile").flush(profile);
    render();
    const shifts = () => request("/volunteers/profile/assignments");
    const later = { ...row, id: "later", shiftTitle: "Serve lunch" };
    shifts().flush(page([row, later]));
    render();
    const checkIn = button("Check in");
    const card = checkIn.closest("article");
    const description = checkIn.getAttribute("aria-describedby")!;
    expect(document.getElementById(description)?.textContent).toContain(
      row.shiftTitle,
    );
    checkIn.focus();
    checkIn.click();
    render();
    expect(checkIn.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(checkIn);
    checkIn.click();
    request("/volunteer-assignments/assignment/check-in").flush({});
    const checkedIn = { ...row, checkedInAt: "2026-05-01T12:00:00Z" };
    shifts().flush(page([checkedIn, later]));
    render();
    expect(document.activeElement).toBe(card);
    expect(card?.textContent).toContain("Checked in");
    const checkOut = button("Check out");
    expect(checkOut.getAttribute("aria-describedby")).toBe(description);
    checkOut.focus();
    checkOut.click();
    request("/volunteer-assignments/assignment/check-out").flush({});
    const select = root.querySelector("select")!;
    select.focus();
    shifts().flush(
      page([{ ...checkedIn, checkedOutAt: "2026-05-01T14:00:00Z" }, later]),
    );
    render();
    expect(document.activeElement).toBe(select);
    http.verify();
  });

  it("confirms links to existing profiles and supports linking at creation", () => {
    const { request, http, staff, button, render, component } =
      setup("ORG_ADMIN");
    const member = { firstName: "Ada", lastName: "User", userId: "member" };
    request("/volunteers/linkable-members").flush([
      member,
      { ...member, userId: "second" },
    ]);
    staff();
    button("Ada Test").click();
    request("/volunteers/profile").flush(profile);
    render();
    request("/volunteers/profile/assignments").flush(page([]));
    component.linkForm.setValue({ userId: "member" });
    button("Link member").click();
    render();
    http.expectNone((req) => req.url.endsWith("/link"));
    component.link("profile", "member");
    const link = request("/volunteers/profile/link");
    expect(link.request.body).toEqual({ userId: "member" });
    link.flush({ ...profile, userId: "member" });
    render();
    expect(component.members().map((m) => m.userId)).toEqual(["second"]);
    component.volunteerForm.patchValue({
      firstName: "Sam",
      lastName: "Test",
      email: "sam@example.org",
      userId: "second",
    });
    component.createVolunteer();
    expect(request("/volunteers").request.body.userId).toBe("second");
    http.verify();
  });
});
