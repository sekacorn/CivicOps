# CivicOps roadmap

The five milestones below implement the scope agreed after the [initial review](https://github.com/sekacorn/CivicOps/commit/fd8a53bb0c7e4f69facaaf1d3ed6807e4bcb437f). The [live workflow matrix](LIVE_WORKFLOWS.md) lists roles, actions and expected results. The [operator guide](../README.md#first-administrator-and-mail-setup) explains first-run setup, upgrades and mail delivery.

## 1. Events and volunteers

- [x] Stop new registrations and waitlist promotions at event end. Distinguish total, upcoming and currently open events in the summary.

- [x] Members can see their registration after a reload, cancel it and register again. [Registration lookup](../src/main/java/org/civicops/events/registration/EventRegistrationService.java) checks organization, event and current user.
- [x] [Capacity changes](../src/main/java/org/civicops/events/event/EventService.java) and registration use the same event lock. Opening seats promotes waiting attendees in order. Coordinators can page through rosters and cancel a waiting entry. Program managers have read-only roster access.
- [x] Organization administrators can link existing profiles to active volunteer members. Volunteers can view their assignments, cancel eligible shifts and record hours. Coordinators handle attendance and approval. Assignments connect approved hours to a grant through a shift, opportunity and event.

[Event checks](../civicops-web/e2e-live/events.spec.ts) cover competing requests, re-registration, the second roster page and role boundaries. The [volunteer check](../civicops-web/e2e-live/volunteer.spec.ts) verifies that two assigned hours and one unassigned hour produce three volunteer hours and two grant hours, even after event cancellation.

## 2. Audit history

- [x] [Audit records](../src/main/java/org/civicops/core/audit/AuditLog.java) capture time, actor when available, scope, action, target, outcome and correlation ID. Successful changes commit with the business record. Denied MVC requests are recorded separately.
- [x] Platform and organization administrators can filter and page through their own histories. [PostgreSQL](../src/main/resources/db/migration/V15__audit_history.sql) blocks edits and restricts deletion to retention cleanup. The default is 365 days.

[Database tests](../src/test/java/org/civicops/integration/PostgreSqlCoreIntegrationTest.java) check rollback, retained fields, immutability and expiry. Monitor gateway denials and failed authentication separately.

## 3. Platform administration and account lifecycle

- [x] Provision the first platform administrator without an organization membership. Platform permissions are separate from membership roles. Suspend and restore accounts or organizations, and prevent the last active administrator from being removed at either level.
- [x] [Organization administrators](../civicops-web/src/app/features/admin/administration.component.ts) can invite members, revoke an invitation, change roles and remove or restore access. A member's other nonprofit memberships remain independent.
- [x] [Account links](../src/main/java/org/civicops/core/admin/AccountLinks.java) support verification, recovery and invitation acceptance. The database stores token digests. Links expire and work once. Password changes, resets, platform privilege changes and account suspensions invalidate previous credentials.

[Administration tests](../civicops-web/e2e-live/administration.spec.ts) use an isolated platform account and local SMTP fixture. Database tests cover expired links and simultaneous attempts to remove the last administrators.

## 4. Role-specific dashboards and notifications

- [x] [Dashboard cards](../civicops-web/src/app/features/dashboard/dashboard-reports.service.ts) use authorized reports or the member's own work. Each card handles loading, empty data and failures independently. Switching organizations clears old summaries.
- [x] The [inbox](../src/main/java/org/civicops/core/notifications/Inbox.java) records waitlist promotions, event cancellations and upcoming grant reporting deadlines. Members can mark items read and choose preferences. A unique source key prevents duplicate inbox entries.
- [x] Email alerts require a verified address, configured delivery and opt-in. The worker retries failed alerts up to five attempts in total. Emails direct recipients to sign in. Inbox records expire after 90 days.

[Dashboard tests](../civicops-web/src/app/features/dashboard/dashboard.component.spec.ts) cover role changes and report states. The live tests check totals, organization switching, read status and preferences. Database tests exercise duplicate delivery, role changes and retries.

## 5. Civic operations verification

- [x] Run synthetic browser workflows for Grants, Grant Reporting, Donations, Volunteers, Events, Cases, Equipment, Facilities, Scholarships, Food Pantry and Board.
- [x] Correct the workflow gaps found in testing, including reviewer queues, inventory history, board terms, attendance, voting and minutes. See the [role and workflow matrix](LIVE_WORKFLOWS.md).
- [x] Include the live suite in [CI](../.github/workflows/ci.yml) alongside Java verification, PostgreSQL integration tests, frontend lint, unit tests, production build, accessibility tests and dependency inventories. The live CI job treats skipped and flaky tests as failures.

## Release checks

The implementation supports readiness. Each nonprofit still needs to review its deployment and collect evidence before using real records.

Local verification covered 430 Java tests including 58 PostgreSQL integration tests, 118 frontend unit tests, six accessibility tests and 19 live browser workflows. The Java build ran without Docker locally, so the PostgreSQL tests ran separately on an isolated PostgreSQL 16 instance. The CI workflow uses Testcontainers.

Angular 22.3.2, TypeScript 6 and the updated build tools cleared the previously reported 22 moderate and five high development findings in the January 2027 npm audit. Repeat the full audit after dependency changes. Review the separate component inventories before release.

- [ ] Verify backup recovery and rehearse upgrades with a representative copy of the deployment. Local testing covered a clean schema and an upgrade from V14 to V17.
- [ ] Test keyboard and screen-reader operation with actual staff and supported browsers. Record exceptions and remediation in the [accessibility checklist](ACCESSIBILITY.md). Automated checks cover selected screens.
- [ ] Review [security operations](SECURITY.md), access controls, privileged sign-in protection, mail configuration, outstanding dependency advisories and incident response. Retain the release inventories and test alert delivery with the selected provider.
- [ ] Review [EU readiness](EU_READINESS.md) for the nonprofit's data, purposes, retention, service providers, rights requests and software distribution. Record the applicable obligations and the accountable operator.

No certification, accreditation or legal conformity determination is implied.
