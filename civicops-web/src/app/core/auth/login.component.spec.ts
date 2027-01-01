import { HttpErrorResponse } from "@angular/common/http";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { Subject } from "rxjs";
import { AuthService } from "./auth.service";
import { LoginComponent } from "./login.component";

describe("LoginComponent", () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { login: vi.fn() } },
      ],
    }).compileComponents();
  });

  it("describes errors and focuses the first field still needing correction", () => {
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector("form")
      .dispatchEvent(new Event("submit"));
    fixture.detectChanges();

    const email = fixture.nativeElement.querySelector("#email");
    const password = fixture.nativeElement.querySelector("#password");
    expect(email.required).toBe(true);
    expect(password.required).toBe(true);
    expect(document.activeElement).toBe(email);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe("email-error");
    expect(password.getAttribute("aria-invalid")).toBe("true");
    expect(password.getAttribute("aria-describedby")).toBe("password-error");
    expect(fixture.nativeElement.querySelector("#email-error")).not.toBeNull();
    expect(
      fixture.nativeElement.querySelector("#password-error"),
    ).not.toBeNull();
    fixture.componentInstance.form.controls.email.setValue(
      "someone@example.org",
    );
    fixture.nativeElement
      .querySelector("form")
      .dispatchEvent(new Event("submit"));
    expect(document.activeElement).toBe(password);
    expect(email.hasAttribute("aria-invalid")).toBe(false);
    expect(email.hasAttribute("aria-describedby")).toBe(false);
  });

  it("keeps focus during sign-in, blocks repeat requests and announces errors", () => {
    const request = new Subject<never>();
    const auth = TestBed.inject(AuthService);
    vi.mocked(auth.login).mockReturnValue(request);
    const fixture = TestBed.createComponent(LoginComponent);
    fixture.detectChanges();
    fixture.componentInstance.form.setValue({
      email: "someone@example.org",
      password: "example",
    });
    const button = fixture.nativeElement.querySelector("button");
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
    expect(
      fixture.nativeElement.querySelector('[role="status"]').textContent,
    ).toContain("Signing in");
    button.click();
    expect(auth.login).toHaveBeenCalledTimes(1);

    request.error(
      new HttpErrorResponse({
        status: 401,
        error: { status: 401, message: "Invalid email or password" },
      }),
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[role="alert"]').textContent,
    ).toContain("Invalid email or password");
    expect(button.getAttribute("aria-disabled")).toBe("false");
    expect(document.activeElement).toBe(button);
  });
});
