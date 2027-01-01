# CivicOps Security Model

## Authentication

CivicOps signs HS256 JWT access tokens with a deployment-supplied secret of at least 32 bytes. The API validates issuer (`civicops-api`), signature and time claims. It checks the user ID and session version against the active account. Organization roles stay in the database. Passwords are BCrypt hashes and are never returned.

Refresh tokens are opaque random values. The server stores only SHA-256 hashes. Successful refresh rotates and revokes the presented token. Logout accepts a refresh token so it can revoke credentials even when an access token has expired. Reuse, expiration, revocation, inactive users, and invalid credentials receive generic authentication errors.

The Angular client can read the tokens it uses. A malicious same-origin script could read them too. Use a dedicated origin, require individual sign-ins on shared devices and sign out after each session. Clearing browser state alone cannot revoke a server-side session.

Password changes, resets, account suspension and changes to platform privileges invalidate earlier access and refresh credentials. Restoring an account requires a fresh login. Suspending a nonprofit blocks its direct routes and hides it from active membership lists while preserving access to other nonprofits.

### Account links and mail

[Account links](../src/main/java/org/civicops/core/admin/AccountLinks.java) are random, purpose-specific and single use. PostgreSQL stores a digest, recipient and routing metadata. Invitations expire after 48 hours, email verification after 60 minutes and password resets after 30 minutes. Recovery gives the same response for eligible and unknown addresses. Operators must rate-limit public requests, including recovery and link completion.

Treat the entire email link as a credential. The client reads the token from the URL fragment, clears it from the address bar and submits it in a POST body. Keep links, authorization headers, message contents and request bodies out of logs, telemetry, issue trackers and session recordings. Verify the HTTPS site origin and SMTP transport, sender identity and provider access with a disposable mailbox. [Account email](../src/main/java/org/civicops/core/admin/Delivery.java) is sent after commit. Check delivery failures and issue a replacement link if needed.

## Authorization and tenant isolation

The [API security configuration](../src/main/java/org/civicops/core/security/CoreSecurityConfiguration.java) permits public signup, login, refresh, logout, recovery, account link completion, health checks and API documentation. Other API routes require authentication. Organization routes check active membership in an active organization. Module policies, scoped queries and composite foreign keys enforce further restrictions.

- [Platform administrators](../src/main/java/org/civicops/core/admin/PlatformAccess.java) manage accounts and organizations through a separate account flag. They need an appropriate membership to open a nonprofit’s operating records. Use a new account for first-run provisioning, verify access, remove the bootstrap secrets and arrange a second accountable administrator.
- Organization administrators manage membership, invitations and volunteer account links. They cannot assign `SYSTEM_ADMIN`. [Administration](../src/main/java/org/civicops/core/admin/Administration.java) serializes changes that could remove the last active administrator at either level. Confirm the intended person and organization before granting access. Removal preserves history.
- Event self-service uses the current user, event and organization. Event coordinators can manage the roster and program managers have read-only roster access. Link an existing volunteer profile only to the correct active `VOLUNTEER` member. Their assignment and hour history becomes available immediately. Staff notes are excluded from the personal profile.

## Audit and inbox

[Audit events](../src/main/java/org/civicops/core/audit/AuditLog.java) cover account, membership and platform changes, volunteer linking, event cancellations and waitlist promotions. Successful records commit with the change. [MVC access denials](../src/main/java/org/civicops/core/audit/AuditRequests.java) are recorded separately on HTTP 403. Monitor failed sign-ins, gateway denials and infrastructure failures separately.

Platform administrators review platform history. Active organization administrators review their own organization’s history. [Reviewers](../src/main/java/org/civicops/core/audit/AuditController.java) can page through records and filter by UTC date and action. Entries include time, scope, action, outcome, correlation ID and available actor and target IDs. Keep credentials, contact details, private notes and payloads out. Treat the identifiers as sensitive. [Database triggers](../src/main/resources/db/migration/V15__audit_history.sql) restrict updates and deletes. The daily retention job defaults to 365 days (`civicops.audit.retention-days`). Restrict database owner access and verify expiry and backup retention separately.

The [inbox](../src/main/java/org/civicops/core/notifications/Inbox.java) stores notices for waitlist promotion, event cancellation and approaching grant deadlines. Access depends on the recipient’s current membership and role. A unique source key prevents duplicate inbox items. Optional email alerts require a verified address, configured delivery and user opt-in. The message directs users to sign in for details. Delivery retries stop after five attempts. Test provider outages and duplicate delivery, monitor failures and maintain a separate process for critical deadlines.

## Privacy

Controllers return purpose-specific DTOs. Protect donor records, case notes, event contacts, household details, scholarship reviews and private board material. Grant reporting uses aggregate evidence and frozen snapshots. Review small group counts, manually entered citations and narrative text for identifying information before sharing exports.

## Secrets and operations

Never commit `.env`, database credentials, signing secrets, production logs, tokens or backups. Use separate, randomly generated values for `CIVICOPS_JWT_SECRET` and `CIVICOPS_DATABASE_PASSWORD`. Supply them through the runtime environment or a secret manager. Only health and info Actuator endpoints are exposed.

### Before entering real records

1. **Restrict the network.** The [Compose configuration](../docker-compose.yml) binds the web app, API and database to IPv4 loopback. Use a current Docker release and [verify firewall rules](https://docs.docker.com/engine/network/port-publishing/). For remote staff, put an HTTPS reverse proxy in front of the web app. Keep PostgreSQL and the API port private. The web container forwards `/api/` to the API. For Kubernetes, protect both ingress paths with TLS and configure certificate verification for the managed database.
2. **Control enrollment.** After initial setup, restrict `POST /api/v1/users` to the approved enrollment process at the gateway. Apply rate limits to public authentication routes. Arrange MFA through an access gateway or equivalent control before granting privileged remote access.
3. **Protect deployment credentials.** Compose rejects empty secrets. Provision the two keys listed in [the Kubernetes example](../k8s/secret.example.yaml) privately. Never deploy the empty example. Deploy a reviewed image digest in place of each `latest` tag. Plan credential rotation, including database password changes on existing volumes.
4. **Verify browser protections.** Inspect `/`, `/login` and a deep link in the deployed app. Expect `Cache-Control: no-store` on the HTML shell and the [Nginx security headers](../civicops-web/nginx.conf). The policy permits same-origin scripts and inline styles for Angular. [Critical CSS inlining](https://angular.dev/best-practices/security#content-security-policy) is disabled to avoid requiring inline script execution. Verify that sign-in, navigation and report downloads work without policy errors.
5. **Minimize logs.** The web container records time, HTTP method, status, response size and duration in access logs. Review gateway, error, application and database logs separately. Exclude tokens, submitted forms, search text and identifiable client records. Control log access and set retention periods.

## NIST CSF 2.0 readiness for nonprofits

Use [NIST's small-organization guide](https://csrc.nist.gov/pubs/sp/1300/final) and the [CSF 2.0 Core](https://csrc.nist.gov/projects/cybersecurity-framework/filters) to choose outcomes for your organization. The following are suggested checks for a deployment. [NIST does not certify CSF implementations](https://www.nist.gov/cyberframework/faqs).

| Function | Action for the nonprofit and its operator | Evidence to retain privately |
| --- | --- | --- |
| Govern | Assign owners for access decisions, security updates, incident handling and backups. Agree on obligations with funders and hosting providers. | Named owners, review date and outstanding risks |
| Identify | Inventory modules, account links, audit and inbox identifiers, client and donor records, exports, backups, mail vendors and retention periods. | Data inventory and system diagram |
| Protect | Test last-administrator protection, expired links, revocation after reset and suspension, and access across two nonprofits after a role change. | Redacted access review and test results |
| Detect | Monitor authentication failures, denials, unexpected privilege changes, mail failures and missed cleanup jobs. Confirm a test alert reaches the on-call contact. | Redacted correlation IDs, review time and escalation outcome |
| Respond | Rehearse a lost volunteer device. Disable affected access, revoke sessions, contain exposure, preserve evidence and assess notification duties. | Exercise notes, decisions and corrective actions |
| Recover | Encrypt backups, restrict access and restore a copy into an isolated environment. Check record counts, permissions and recovery time against agreed targets. | Dated restore result and follow-up actions |

Record the tested release, environment, reviewer, open findings and next review date. Repeat checks after significant changes. Use synthetic data in demonstrations and keep evidence containing operational details out of public repositories.

### Release review

The [source inventory workflow](../.github/workflows/component-review.yml) collects a CycloneDX SBOM without running application code and checks it against advisory data. Download the source inventory within 30 days and use `grype sbom:source.cdx.json` privately for details. A successful run can include warnings. Reconcile the inventory with the built API, client and container images.

Assign a maintainer and deputy to review findings weekly and before each release. Record the affected version, exposure, owner, mitigation and next review date. Block promotion for unresolved unacceptable risk. Test migration and rollback on an isolated database, publish support dates and update instructions, and notify operators through a monitored channel. For active exploitation, follow the [separate incident and notification checks](EU_READINESS.md#release-and-incident-checklist).
