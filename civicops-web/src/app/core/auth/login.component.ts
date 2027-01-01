import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { FormBuilder, ReactiveFormsModule, Validators } from "@angular/forms";
import { Router, RouterLink } from "@angular/router";
import { finalize } from "rxjs";
import { ApiErrorComponent } from "../../shared/components/api-error.component";
import { ApiErrorService } from "../http/api-error.service";
import { ApiError } from "../models/api.models";
import { AuthService } from "./auth.service";

@Component({
  selector: "cop-login",
  imports: [ReactiveFormsModule, ApiErrorComponent, RouterLink],
  template: `
    <main id="main-content" class="login-page" tabindex="-1">
      <section class="login-card" aria-labelledby="login-title">
        <a routerLink="/" class="home-link">
          <span class="brand-mark" aria-hidden="true">CO</span>
          CivicOps home
        </a>
        <h1 id="login-title">Welcome to CivicOps</h1>
        <p class="intro">
          Sign in to manage your organization’s programs, funding, and outcomes.
        </p>
        <cop-api-error [error]="error()" />
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <p class="required-note">Both fields are required.</p>
          <label for="email">Email address</label>
          <input
            #email
            id="email"
            type="email"
            formControlName="email"
            autocomplete="username"
            required
            [attr.aria-invalid]="
              form.controls.email.touched && form.controls.email.invalid
                ? 'true'
                : null
            "
            [attr.aria-describedby]="
              form.controls.email.touched && form.controls.email.invalid
                ? 'email-error'
                : null
            "
          />
          @if (form.controls.email.touched && form.controls.email.invalid) {
            <p class="field-error" id="email-error">
              Enter an email address such as name@example.org.
            </p>
          }
          <label for="password">Password</label>
          <input
            #password
            id="password"
            type="password"
            formControlName="password"
            autocomplete="current-password"
            required
            [attr.aria-invalid]="
              form.controls.password.touched && form.controls.password.invalid
                ? 'true'
                : null
            "
            [attr.aria-describedby]="
              form.controls.password.touched && form.controls.password.invalid
                ? 'password-error'
                : null
            "
          />
          @if (
            form.controls.password.touched && form.controls.password.invalid
          ) {
            <p class="field-error" id="password-error">Password is required.</p>
          }
          <button
            class="button button--primary button--wide"
            type="submit"
            [attr.aria-disabled]="submitting()"
          >
            Sign in
          </button>
          <span role="status">{{ submitting() ? "Signing in…" : "" }}</span>
        </form>
        <p><a routerLink="/recover">Forgot your password?</a></p>
        <a routerLink="/" fragment="privacy">Privacy &amp; access</a>
      </section>
    </main>
  `,
  styles: `
    .login-page {
      min-height: 100vh;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      place-items: center;
      padding: clamp(0.75rem, 4vw, 2rem);
      background:
        radial-gradient(circle at top left, #dce9e6, transparent 40%),
        var(--canvas);
    }
    .login-card {
      width: min(100%, 27rem);
      padding: clamp(1rem, 5vw, 2.25rem);
      background: white;
      border: 1px solid var(--line);
      border-radius: 1rem;
      box-shadow: var(--shadow);
    }
    .home-link {
      display: inline-flex;
      align-items: center;
      gap: 0.7rem;
      margin-bottom: 0.75rem;
    }
    .brand-mark {
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      color: white;
      background: var(--brand);
      border-radius: 0.65rem;
      font-weight: 800;
    }
    h1 {
      margin: 0.3rem 0 0.6rem;
      font-size: 1.8rem;
    }
    .intro {
      margin: 0 0 1.5rem;
      color: var(--ink-muted);
    }
    form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.55rem;
      margin-top: 1.25rem;
    }
    .required-note {
      margin: 0;
      color: var(--ink-muted);
      font-size: 0.9rem;
    }
    input {
      min-width: 0;
    }
    label[for="password"] {
      margin-top: 0.55rem;
    }
    button[aria-disabled="true"] {
      cursor: progress;
    }
    .button--wide {
      margin-top: 0.8rem;
      width: 100%;
    }
  `,
})
export class LoginComponent {
  private readonly email =
    viewChild.required<ElementRef<HTMLInputElement>>("email");
  private readonly password =
    viewChild.required<ElementRef<HTMLInputElement>>("password");
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly builder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly errors = inject(ApiErrorService);
  private readonly router = inject(Router);
  readonly submitting = signal(false);
  readonly error = signal<ApiError | null>(null);
  readonly form = this.builder.nonNullable.group({
    email: ["", [Validators.required, Validators.email]],
    password: ["", Validators.required],
  });

  submit(): void {
    if (this.submitting()) return;
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      // Render the field's description before focus prompts a screen reader to read it.
      this.changeDetector.detectChanges();
      const firstInvalid = this.form.controls.email.invalid
        ? this.email()
        : this.password();
      firstInvalid.nativeElement.focus();
      return;
    }
    this.submitting.set(true);
    this.auth
      .login(this.form.getRawValue())
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: () => void this.router.navigateByUrl("/dashboard"),
        error: (error) => this.error.set(this.errors.from(error)),
      });
  }
}
