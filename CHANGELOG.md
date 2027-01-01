# Changelog

## 0.1.0 - Unreleased

### Roadmap implementation

- Added member event status, cancellation, roster paging, capacity changes and volunteer account linking. Approved hours can be assigned to shifts for grant reporting.
- Added scoped audit history, platform access, administrator safeguards, invitations, account recovery and session invalidation.
- Added program dashboards, a personal inbox and optional email alerts. Flyway V15–V17 upgrade existing installations.
- Added live browser coverage for the 11 program modules and account workflows. Corrected board attendance, voting and minutes, reviewer queues and pantry inventory history.
- See [operator setup](README.md#first-administrator-and-mail-setup) and [release checks](docs/ROADMAP.md#release-checks).

Initial CivicOps backend release candidate:

- Core organization, user, membership, JWT, refresh-token, and RBAC foundations
- Volunteer Management
- Grant Management
- Donation Management
- Event Management
- Case Management
- Equipment Checkout
- Facility Reservation
- Scholarship Management
- Food Pantry Management
- Board Management
- Evidence-grounded Grant Reporting Assistant
- Stable paginated collection and safe error response contracts
- PostgreSQL/Flyway persistence, Docker packaging, OpenAPI, health checks, privacy controls, and concurrency verification

This version has been prepared locally as a release candidate; it has not been published externally.
