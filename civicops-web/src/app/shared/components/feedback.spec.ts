import { TestBed } from "@angular/core/testing";
import { ApiErrorComponent } from "./api-error.component";
import { AsyncStateComponent } from "./async-state.component";
import { PaginationComponent } from "./pagination.component";

describe("Accessible feedback", () => {
  it("includes the field and correction in API error alerts", () => {
    const fixture = TestBed.createComponent(ApiErrorComponent);
    fixture.componentRef.setInput("error", {
      status: 400,
      message: "Request validation failed",
      fieldErrors: { endDateTime: "End must be after start" },
    });
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert.textContent).toContain("End Date Time");
    expect(alert.textContent).toContain("End must be after start");
  });

  it("reserves urgent announcements for error and forbidden states", () => {
    const fixture = TestBed.createComponent(AsyncStateComponent);
    for (const state of ["loading", "empty", "forbidden", "error"]) {
      fixture.componentRef.setInput("state", state);
      fixture.detectChanges();
      const role =
        state === "forbidden" || state === "error" ? "alert" : "status";
      expect(
        fixture.nativeElement.querySelector("[role]").getAttribute("role"),
      ).toBe(role);
    }
  });

  it("announces the new page and total record count together", () => {
    const fixture = TestBed.createComponent(PaginationComponent);
    const set = (name: string, value: number | boolean) =>
      fixture.componentRef.setInput(name, value);
    set("page", 0);
    set("totalPages", 2);
    set("totalElements", 23);
    set("first", true);
    set("last", false);
    fixture.detectChanges();
    const status = fixture.nativeElement.querySelector('[role="status"]');
    expect(status.getAttribute("aria-atomic")).toBe("true");
    expect(status.textContent).toContain("Page 1 of 2");
    set("page", 1);
    set("first", false);
    set("last", true);
    fixture.detectChanges();
    expect(status.textContent).toContain("Page 2 of 2");
    expect(status.textContent).toContain("23 records");
  });
});
