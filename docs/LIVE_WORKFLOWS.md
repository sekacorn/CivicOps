# Browser checks against PostgreSQL

The [live Playwright tests](../civicops-web/e2e-live/) exercise the [roadmap workflows](ROADMAP.md) through Angular and the running CivicOps API. Tests create prerequisite records through the API, sign in through the browser and check the resulting screen and persisted state. The [fixtures](../civicops-web/e2e-live/fixtures.ts) give each test its own Harbor and Upland nonprofits, unique synthetic accounts and separate memberships.

## Run the suite

1. Start the web app and API with a **disposable local PostgreSQL database** using the [local development instructions](../README.md#local-development). Leave outbound mail disconnected. The suite creates persistent data, including audit history. Discard the test database after use.
2. Confirm that the web app proxies `/api` to the same API used by the tests. The [configuration](../civicops-web/playwright.live.config.ts) accepts loopback addresses. `CIVICOPS_WEB_URL` defaults to `http://localhost:4200` and `CIVICOPS_API_URL` defaults to `http://localhost:8080/api/v1`. Changing a test URL does not reconfigure the web proxy.
3. From the repository root, use Node 22 and run the following commands. For an installed Chrome browser, set `CIVICOPS_BROWSER_CHANNEL=chrome` and omit the Chromium download.

```sh
cd civicops-web
npm ci
npx playwright install chromium
npm run test:live
```

Use `npm run test:live -- privacy.spec.ts` to rerun a single file. Run `npm run test:a11y` separately after a production build for the isolated accessibility checks with mocked responses. Live tests do not mock API responses. Traces are off by default. Keep screenshots, error contexts, account links and credentials out of version control.

### Optional administration fixtures

Two [administration tests](../civicops-web/e2e-live/administration.spec.ts) need extra configuration. Check the skipped count before reporting a complete run.

- **Platform administration** requires a fresh test database bootstrapped with `CIVICOPS_BOOTSTRAP_EMAIL=platform-test@example.invalid` and a randomly generated test-only `CIVICOPS_BOOTSTRAP_PASSWORD`. Supply that password to Playwright as `CIVICOPS_TEST_PLATFORM_PASSWORD`. Remove the bootstrap settings after provisioning.
- **Single-use links** require the API and Playwright to share the same loopback network. Set `SPRING_MAIL_HOST=127.0.0.1`, `SPRING_MAIL_PORT=25219`, `CIVICOPS_MAIL_FROM=test@example.invalid` and `CIVICOPS_SITE_URL` to the local web origin on the API process. For this isolated test only, append `--spring.mail.properties.mail.smtp.starttls.required=false` to the API launch command. Set `CIVICOPS_TEST_MAIL=true` on the test runner. The test starts an in-memory SMTP listener for its duration and never forwards messages. Keep the default TLS requirement for deployed mail services.

## Workflow matrix

The browser action column distinguishes the screens under test from API setup and verification. The second nonprofit supplies a separate authorization scope, including checks by an administrator who belongs to both organizations.

| Module and role | Browser action | Expected result and API checks | Test |
| --- | --- | --- | --- |
| Grants and Grant Reporting · `GRANT_MANAGER` | Record a $125.25 expense, generate the report, approve its required section and finalize. Record another $24.75. | A $1,000 grant has $150 spent and $850 left. The report still shows $125.25, rejects regeneration and returns the same JSON export. | [Finance](../civicops-web/e2e-live/finance.spec.ts) |
| Donations · `DONATION_MANAGER` | Open a $75.50 gift, supply a reason and confirm the reversal. Reload and return to the summary. | The history retains the reversal. Two gifts totaling $100.50 become one counted gift of $25. | [Finance](../civicops-web/e2e-live/finance.spec.ts) |
| Events · `VOLUNTEER`, `EVENT_COORDINATOR`, `PROGRAM_MANAGER` | Cancel, re-register, reload and cancel again. Manage attendee 51 as coordinator and inspect the read-only roster as program manager. | Members cannot open the roster. The first waiting person takes the released seat. Concurrent API edits and signups preserve capacity and queue order. | [Events](../civicops-web/e2e-live/events.spec.ts) |
| Volunteers · `ORG_ADMIN`, `VOLUNTEER_COORDINATOR`, `VOLUNTEER` | Link an existing profile, record attendance, enter assigned and unrelated hours, then approve both. | Only personal work is visible to the volunteer. After event cancellation, three approved hours remain and two count toward grant evidence. | [Volunteers](../civicops-web/e2e-live/volunteer.spec.ts) |
| Cases · `CASE_WORKER` | Open the assigned case from the list, add a private note, reload and try the same link as an unassigned worker. | Only the assigned worker sees the case. The other worker's list is empty and direct case, note and client requests return 403. | [Privacy](../civicops-web/e2e-live/privacy.spec.ts) |
| Scholarships · `SCHOLARSHIP_MANAGER`, `SCHOLARSHIP_REVIEWER` | Assign a reviewer. Open the assignment from that reviewer's queue and start the review. Try the link with another reviewer's account. | The assigned reviewer sees the statement without contact details or household income. The other reviewer gets 403 and has no review controls. | [Privacy](../civicops-web/e2e-live/privacy.spec.ts) |
| Equipment · `EQUIPMENT_MANAGER` | Check out a projector and check it in with a changed condition. | The asset returns to available inventory in fair condition and the checkout history shows a return after reload. | [Resources](../civicops-web/e2e-live/resources.spec.ts) |
| Facilities · `FACILITY_MANAGER` | Approve the first of two overlapping reservations, try to approve the second, then reject it. | The conflict returns 422 and leaves the second request pending until explicitly rejected. The first approval remains in force. | [Resources](../civicops-web/e2e-live/resources.spec.ts) |
| Food Pantry · `FOOD_PANTRY_MANAGER` | Add four cans to a visit, complete distribution and inspect both lot histories. | The earlier expiry supplies two cans first. The next lot supplies two more. Seven cans become three, and the stock report flags one low-stock item. | [Pantry](../civicops-web/e2e-live/pantry.spec.ts) |
| Board · `BOARD_MANAGER`, `BOARD_MEMBER` | Add members' terms, record personal attendance, start a meeting, vote, retry after a reload, then save, submit and approve minutes. | Two attendees establish quorum. The duplicate returns 409 and leaves one vote. The member cannot read draft minutes. The approved minutes are read-only and accessible through the member API. | [Board](../civicops-web/e2e-live/board.spec.ts) |

## Screens and follow-up tasks

The minimum actions above have browser controls. The tests use the API to prepare records such as the grant and report template, linked opportunity, submitted application, pending reservations, inventory receipts and motion. The matrix does not claim end-to-end browser creation of every prerequisite.

- [x] Allow managers to enter a board term and save the first minutes before a draft exists.
- [x] Allow board members to attend and vote without requesting manager-only attendance or vote lists.
- [x] Show assigned reviews without requesting restricted applicant and award data. Render reviewer assignments from the API list.
- [x] Render pantry transactions for each lot and hide distribution controls after completion.
- [x] Give board members a read-only view of approved minutes and keep draft minutes private.
- [x] Allow the meeting manager to record another director's attendance from the active member list.
