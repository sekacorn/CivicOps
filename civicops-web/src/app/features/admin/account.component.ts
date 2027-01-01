import { Component, inject, signal } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { FormsModule } from "@angular/forms";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { AuthService } from "../../core/auth/auth.service";
import { API_BASE_URL } from "../../core/http/api-url";
import { ApiErrorService } from "../../core/http/api-error.service";

@Component({
  selector: "cop-account",
  imports: [FormsModule, RouterLink],
  template: `
    @if (mode === "account") {
      <h1>My account</h1>
      <section class="panel">
        <h2>Email address</h2>
        <p>
          {{ auth.currentUser()?.email }} ·
          {{ auth.currentUser()?.emailVerified ? "Verified" : "Unverified" }}
        </p>
        @if (!auth.currentUser()?.emailVerified) {
          <button
            class="button button--secondary"
            [disabled]="busy()"
            (click)="send('verify', {})"
          >
            Send verification email
          </button>
        }
      </section>
      <section class="panel">
        <h2>Change password</h2>
        <p>Changing your password signs you out of all sessions.</p>
        <form
          ngNativeValidate
          (ngSubmit)="send('password', { currentPassword, password })"
        >
          <label
            >Current password<input
              name="current"
              type="password"
              autocomplete="current-password"
              required
              maxlength="128"
              [(ngModel)]="currentPassword"
          /></label>
          <label
            >New password<input
              name="password"
              type="password"
              autocomplete="new-password"
              required
              minlength="12"
              maxlength="72"
              aria-describedby="password-help"
              [(ngModel)]="password"
          /></label>
          <small id="password-help"
            >Use at least 12 characters and at most 72 UTF-8 bytes.</small
          >
          <button class="button button--primary" [disabled]="busy()">
            Change password and sign out
          </button>
        </form>
        <p role="status">{{ message() }}</p>
        <p role="alert">{{ failure() }}</p>
      </section>
    } @else {
      <main id="main-content" tabindex="-1" class="panel">
        <a routerLink="/">CivicOps home</a>
        @if (mode === "recover") {
          <h1>Reset your password</h1>
          <form ngNativeValidate (ngSubmit)="send('recover', { email })">
            <label
              >Email address<input
                type="email"
                name="email"
                required
                maxlength="320"
                autocomplete="email"
                [(ngModel)]="email"
            /></label>
            <button class="button button--primary" [disabled]="busy()">
              Request reset link
            </button>
          </form>
        } @else {
          <h1>
            {{
              purpose === "INVITE"
                ? "Accept invitation"
                : purpose === "VERIFY"
                  ? "Verify email"
                  : "Choose a new password"
            }}
          </h1>
          @if (!message()) {
            <form
              ngNativeValidate
              (ngSubmit)="
                send('complete', {
                  purpose,
                  token,
                  password,
                  firstName,
                  lastName,
                })
              "
            >
              @if (purpose === "INVITE") {
                <p>
                  Use the account associated with the invited email address.
                </p>
                <label
                  ><input
                    type="checkbox"
                    name="existing"
                    [(ngModel)]="existing"
                  />
                  I already have an account</label
                >
                @if (!existing) {
                  <label
                    >First name<input
                      name="first"
                      autocomplete="given-name"
                      maxlength="100"
                      required
                      [(ngModel)]="firstName"
                  /></label>
                  <label
                    >Last name<input
                      name="last"
                      autocomplete="family-name"
                      maxlength="100"
                      required
                      [(ngModel)]="lastName"
                  /></label>
                }
              }
              @if (purpose !== "VERIFY") {
                <label
                  >{{ existing ? "Current password" : "New password"
                  }}<input
                    type="password"
                    name="password"
                    required
                    minlength="12"
                    [attr.maxlength]="existing ? 128 : 72"
                    [attr.autocomplete]="
                      existing ? 'current-password' : 'new-password'
                    "
                    aria-describedby="password-help"
                    [(ngModel)]="password"
                /></label>
                <small id="password-help">{{
                  existing
                    ? "Enter your CivicOps password."
                    : "Use at least 12 characters and at most 72 UTF-8 bytes."
                }}</small>
              }
              <button class="button button--primary" [disabled]="busy()">
                {{
                  purpose === "INVITE"
                    ? "Join organization"
                    : purpose === "VERIFY"
                      ? "Verify email"
                      : "Reset password"
                }}
              </button>
            </form>
          }
        }
        <p role="status">{{ message() }}</p>
        <p role="alert">{{ failure() }}</p>
        <a routerLink="/login">Sign in</a>
      </main>
    }
  `,
  styles: `
    main {
      max-width: 32rem;
      margin: 8vh auto;
    }
    form,
    label {
      display: grid;
      gap: 0.7rem;
    }
    section {
      max-width: 38rem;
      margin-bottom: 1rem;
    }
    p {
      overflow-wrap: anywhere;
    }
    input {
      min-width: 0;
    }
    label:has([type="checkbox"]) {
      display: flex;
      align-items: center;
    }
    [role="alert"] {
      color: #932b24;
    }
  `,
})
export class AccountComponent {
  readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly errors = inject(ApiErrorService);
  private readonly base = inject(API_BASE_URL);
  private readonly route = inject(ActivatedRoute).snapshot;
  readonly mode = this.route.url[0].path;
  readonly purpose = this.route.paramMap.get("purpose");
  readonly token = this.route.fragment;
  readonly message = signal("");
  readonly failure = signal("");
  readonly busy = signal(false);
  email = "";
  password = "";
  currentPassword = "";
  firstName = "";
  lastName = "";
  existing = false;
  constructor() {
    if (this.token && this.mode === "complete")
      history.replaceState(history.state, "", location.pathname);
  }
  send(action: string, body: object) {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set("");
    this.failure.set("");
    this.http.post<void>(this.base + "/account/" + action, body).subscribe({
      next: () => {
        this.busy.set(false);
        this.password = this.currentPassword = "";
        if (action === "password") {
          this.auth.handleAuthenticationFailure();
          return;
        }
        if (action === "complete") this.auth.clearSession();
        this.message.set(
          action === "recover"
            ? "If the address is eligible and mail delivery is enabled, a reset link will arrive shortly."
            : action === "verify"
              ? "Check your email for a verification link."
              : "Your account has been updated. Sign in to continue.",
        );
      },
      error: (e) => {
        this.busy.set(false);
        this.failure.set(this.errors.from(e).message);
      },
    });
  }
}
