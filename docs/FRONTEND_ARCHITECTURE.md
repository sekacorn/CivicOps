# CivicOps frontend architecture

## Scope

The Angular application uses strict TypeScript and standalone components to access CivicOps `/api/v1`. It covers eleven program modules, role-specific dashboards, account and membership administration, audit history and a personal inbox. The API enforces permissions and owns business decisions.

## Structure

```text
civicops-web/src/app
├── core
│   ├── auth          session and token storage
│   ├── guards        authentication, organization, and grant-management UX guards
│   ├── http          API base URL, authentication interceptor, safe error mapping
│   ├── layout        responsive authenticated shell
│   ├── models        exact backend-facing contracts
│   └── organization  selected organization and membership context
├── shared
│   └── components    async states, errors, pagination, status, and confirmation
└── features
    ├── landing       public program overview, sign-in and privacy information
    ├── admin         account links, platform and member administration, audit
    ├── dashboard     role-specific reports, personal work and grant metrics
    ├── inbox         personal updates, read status and delivery preferences
    ├── grants        list, form, detail, lifecycle, expenses, and financial summary
    ├── grant-reporting templates, frozen evidence, review, finalization, exports
    ├── volunteers    profiles, opportunities, shifts, assignment, hours, reports
    ├── events        list, detail, lifecycle, registration, attendance, reports
    ├── donations     donors, campaigns, immutable gifts, reversals, reports
    ├── cases         clients, assigned cases, notes, tasks, services, reports
    ├── equipment     inventory, checkout, maintenance, lifecycle, reports
    ├── facilities    spaces, hours, blackouts, reservations, availability, reports
    ├── scholarships  programs, applicants, reviewer queues, awards, reports
    ├── food-pantry   locations, catalog, lots, households, distributions, reports
    └── board         members, meetings, attendance, motions, minutes, reports
```

## Routing and guards

The public landing page at `/` links to sign-in and to privacy information at `/#privacy`. The dashboard shortcut for a returning visitor still goes through the authentication guard. The root component provides a skip link and focuses the main content or target section after client-side navigation.

The [route map](../civicops-web/src/app/app.routes.ts) exposes `/login`, `/recover` and `/complete/:purpose` publicly. The [account screen](../civicops-web/src/app/features/admin/account.component.ts) reads the one-time credential from the URL fragment, removes the fragment from the address bar and submits the token with the purpose. Keep these credentials out of browser storage and diagnostics.

The application shell protects `/dashboard`, `/account`, `/platform` and organization routes with `authGuard`. A platform administrator can open `/platform` without joining a nonprofit. Under `/organizations/:organizationId`, `organizationGuard` checks the active organization and membership. The [administration guard](../civicops-web/src/app/features/admin/admin.guard.ts) checks the platform flag for the platform console and the selected membership’s `ORG_ADMIN` role for `/members`. Each console has a scoped audit view with action and UTC date filters. The org-specific `/inbox` links to authenticated program screens.

Program routes include `/grants`, `/grant-reporting`, `/volunteers`, `/events`, `/donations`, `/cases`, `/equipment`, `/facilities`, `/scholarships`, `/food-pantry` and `/board`. Grant and event management guards restrict write screens. Case client detail is nested under `/cases/clients/:clientId` and reservation detail under `/facilities/reservations/:reservationId`. Scholarship, pantry and board detail routes load on demand.

## Authentication and refresh

The client stores tokens and the selected organization in session storage for this tab. Managed devices that block storage use memory until a reload. The first visit after upgrade removes the old CivicOps token and organization keys from local storage. Log out on shared devices to request server-side revocation of the refresh token.

`AuthService` implements login, `/auth/me` bootstrap, refresh, backend logout, and authenticated state. `TokenStorageService` is the only code that reads or writes browser token storage. This encapsulates the current backend contract in which both tokens are returned to JavaScript.

The [HTTP interceptor](../civicops-web/src/app/core/http/auth.interceptor.ts) attaches an access token only for the configured CivicOps API base path. It excludes login, refresh, logout, recovery and account link completion. The first eligible `401` starts a refresh. Concurrent failures wait and retry with the replacement token. If refresh fails, the client clears tokens and organization state and redirects to login. Password changes sign the user out. The API checks the session version on access and refresh, so restored accounts must sign in again.

## Organization context and authorization UX

After authentication, `OrganizationContextService` loads `/organizations` and `/auth/me/memberships`. It validates the persisted organization against both responses, selects the first valid organization when necessary, exposes the selected membership and role as signals, and clears stale selections. The shell derives visible navigation from the role. Spring Security checks the current permissions on each protected request.

[Dashboard reports](../civicops-web/src/app/features/dashboard/dashboard-reports.service.ts) depend on organization and role. The async pipe replaces previous subscriptions when those inputs change. Each card has independent loading, empty, failure and retry states. The dashboard uses authorized reports for seat availability, pending hours, pantry stock, overdue equipment and other program priorities. Volunteers, case workers and reviewers see counts from their own assignment endpoints. Grant portfolio metrics are limited to grant readers.

The [inbox](../civicops-web/src/app/features/inbox/inbox.component.ts) receives paged notices with a kind, identifier, timestamp and read state. The client displays generic wording and loads the underlying record only through an authorized program route. Email alerts require opt-in, verified email and configured delivery. Preferences are per user and organization.

## API integration

Program modules use handwritten Angular services. Administration and inbox components also use `HttpClient` directly. Both share a configurable `API_BASE_URL`. Development uses the Angular proxy and production uses Nginx same-origin proxying.

`PageResponse<T>` exactly represents `content`, `page`, `size`, `totalElements`, `totalPages`, `first`, and `last`. `ApiError` represents `timestamp`, `status`, `code`, `message`, `path`, and `fieldErrors`. Central error handling preserves safe backend messages, provides safe fallbacks for 400/401/403/404/409/422/500, and maps field errors onto reactive form controls.

## Shared UI and feature pattern

Standalone components provide loading, empty, error, forbidden, status and pagination views. Program forms use reactive controls. Account, administration and notification preferences use template-driven forms. Shared confirmation dialogs protect actions such as account suspension, member removal, registration cancellation and linking an existing profile.

[Event detail](../civicops-web/src/app/features/events/event-detail.component.ts) reloads personal registration status and counts after changes. Staff use a paginated roster. Program managers have a read-only view. The API serializes seat changes and promotes existing waitlisted registrations in order.

[Volunteer work](../civicops-web/src/app/features/volunteers/volunteer-work.component.ts) uses personal assignments and hour history for linked volunteers. Coordinators can check attendance and review submitted hours. Staff and volunteers can select an eligible assignment or leave service hours unassigned. Only approved entries linked through assignment, shift, opportunity and event contribute to the corresponding grant evidence.

The API supplies financial balances, utilization, capacity, attendance and totals. The client formats amounts for display, shows `null` event capacity as `Unlimited` and uses identifiers from API responses for links between modules. Grant reporting dates remain date-only strings. Event times are timestamps.

Grant Reporting distinguishes `VERIFIED`, `MISSING`, `NOT_APPLICABLE` and manual evidence. Finalized reports preserve JSON and Markdown exports and disable editing. Donation reversals require confirmation and retain transaction history. Donor and volunteer tables load summaries. Authorized detail requests supply contact information.

Case workers see their assigned cases. Program managers receive aggregate reports. The service validates the user ID, membership and role for assignments. Notes and service records are append-only, tasks use explicit complete or cancel actions and terminal case transitions require confirmation.

Equipment collection and report DTOs omit borrower detail. Checkout and maintenance histories are requested only for `EQUIPMENT_MANAGER` or `ORG_ADMIN`. Checkout, check-in, mark-lost, retire, start-maintenance, and complete-maintenance remain explicit server-authorized commands. The client refreshes authoritative asset state after every command and displays 409/422 business errors instead of predicting availability from stale state.

Facilities convert `datetime-local` values using each facility’s IANA time zone. The server checks operating hours, blackouts, overlap and capacity. Users load their requests from `/facility-reservations/me`. Only `FACILITY_MANAGER` and `ORG_ADMIN` receive organization-wide private details and approval controls. A reservation link leaves the event lifecycle unchanged.

Scholarship managers assign reviewers and manage applications, document metadata, decisions and awards. Reviewers see only assigned work. Their review materials exclude applicant contact, financial and other private fields. Deadlines stay date-only strings.

Food Pantry separates household contact details from inventory and reporting views. After a distribution the client reloads inventory, lot transactions and reports. The server calculates stock, expiry and first-expiring-first-out allocation in the pantry’s configured time zone.

Board members can record attendance and vote on eligible motions. Managers review the vote ledger, edit draft minutes and approve them. The server checks quorum, prevents duplicate votes and calculates results. General member lists omit contact details.

## Accessibility and responsive behavior

Use semantic headings, labelled controls, table headers, native buttons and links, text status labels and visible focus. Shared confirmation dialogs use `alertdialog`, `aria-modal`, `aria-labelledby` and `aria-describedby`. Keep wide tables scrollable within their containers and verify narrow layouts with populated records.

## Development baseline

Use the Node 22 version in [`.nvmrc`](../civicops-web/.nvmrc) and the Angular 22 dependencies in [package.json](../civicops-web/package.json). Run `npm ci` to install from the lockfile.

## Testing

Run `npm run lint`, `npm test` and `npm run build` from `civicops-web`. Vitest uses the Analog Angular Vite adapter and jsdom. Tests cover session handling, API contracts, guards, role-specific rendering, delayed dashboard responses, personal workflows and confirmations.

`npm run test:a11y` checks the production build with synthetic responses. `npm run test:live` uses [Playwright workflows](../civicops-web/e2e-live) with real local services and writes synthetic data for two nonprofits. The latter exercises account and membership changes, scoped audit and inbox behavior, registration, grant evidence, financial reversals, restricted records, equipment, reservations, distribution and board votes. Review [accessibility checks](ACCESSIBILITY.md) and retain a record of fixture-dependent skips and manual follow-up.
