# CivicOps Security Model

## Authentication

CivicOps signs HS256 JWT access tokens with a deployment-supplied secret of at least 32 bytes. Tokens validate issuer (`civicops-api`), signature, and standard time claims. Access tokens contain the user ID rather than cached organization roles. Passwords are BCrypt hashes and are never returned.

Refresh tokens are opaque random values. The server stores only SHA-256 hashes. Successful refresh rotates and revokes the presented token. Logout accepts a refresh token so it can revoke credentials even when an access token has expired. Reuse, expiration, revocation, inactive users, and invalid credentials receive generic authentication errors.

The Angular client can read the tokens it uses. A malicious same-origin script could read them too. Use a dedicated origin, require individual sign-ins on shared devices and sign out after each session. Clearing browser state alone cannot revoke a server-side session.

## Authorization and tenant isolation

The [API security configuration](../src/main/java/org/civicops/core/security/CoreSecurityConfiguration.java) allows public access to registration, login, refresh, logout, the two health endpoints and API documentation. Other API routes require authentication. Organization authorization requires a live active membership. Module access services enforce role policy. Organization-scoped repository methods and composite database foreign keys help enforce tenant isolation. `SYSTEM_ADMIN` is reserved in 0.1.0.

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
| Identify | Inventory modules, client and donor records, report exports, backups, vendors and retention periods. | Data inventory and system diagram |
| Protect | Review roles when staff or volunteers join, change jobs or leave. Use test accounts to verify cross-organization restrictions and denied access after removal. | Redacted access review and test results |
| Detect | Set alerts for unusual authentication failures, access denials and service outages. Confirm a test alert reaches the on-call contact. | Alert test with delivery time and recipient role |
| Respond | Rehearse a lost volunteer device. Disable affected access, revoke sessions, contain exposure, preserve evidence and assess notification duties. | Exercise notes, decisions and corrective actions |
| Recover | Encrypt backups, restrict access and restore a copy into an isolated environment. Check record counts, permissions and recovery time against agreed targets. | Dated restore result and follow-up actions |

Record the tested release, environment, reviewer, open findings and next review date. Repeat checks after significant changes. Use synthetic data in demonstrations and keep evidence containing operational details out of public repositories.
