# Accessibility review for CivicOps

The web application targets [WCAG 2.1 Level AA](https://www.w3.org/TR/WCAG21/). The [Revised Section 508 Standards](https://www.access-board.gov/ict/) cover US federal agency ICT and incorporate WCAG 2.0 Level A and AA for applicable web content and software. A nonprofit should check its own contracts and applicable law. Keep separate findings for 508 requirements such as software, documentation and support.

**Review status** – partial testing. Automated results do not establish conformance. No Accessibility Conformance Report (ACR) or certification has been issued.

## Repeatable checks

From `civicops-web`, run the following commands with Node 22 and npm.

```sh
npm ci
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:a11y
```

The [browser tests](../civicops-web/e2e/accessibility.spec.ts) serve the production build on loopback and use synthetic API responses. They do not need credentials or a running database. Use `CIVICOPS_BROWSER_CHANNEL=chrome` to run against an installed Chrome browser. Run the build again after source changes. CI also runs these checks.

| Area | Evidence in this change | Still to verify |
| --- | --- | --- |
| Page structure and focus (1.3.1, 2.4.1–3, 2.4.7) | A first-tab skip link, titled routes, main landmarks, focus after navigation and a mobile disclosure with Escape handling | Verify the order and visibility of focus with magnification and every role’s navigation |
| Contrast and reflow (1.4.3, 1.4.10–12) | Higher contrast input borders, a narrow-screen menu, keyboard-scrollable data tables and a 320 CSS pixel screen check | Inspect text spacing, clipping, control boundaries, long translations and forced colors |
| Forms and feedback (3.3.1–4, 4.1.2–3) | Labeled controls, required markers, inline error descriptions, status messages and sign-in error focus | Confirm spoken field names and errors, server rejection paths, review and correction before consequential submissions |
| Keyboard and dialogs (2.1.1–2) | A browser check opens an event confirmation, cycles focus in both directions, dismisses it and verifies focus returns | Complete each workflow without a pointer, including tables, paging, date inputs and cancellation |

After retrying a failed report, keyboard focus moves to its heading. Volunteer actions describe the associated assignment and preserve the coordinator's place after refresh. Test both with slow replies and confirm speech and subsequent tab order. The spacing test applies 1.5 line height, two font heights after paragraphs, 0.12 em letter spacing and 0.16 em word spacing on the dashboard, grant form and confirmation. Desktop browser zoom still needs visual review.

### Scope of the local review

The axe checks use the `wcag2a`, `wcag2aa`, `wcag21a` and `wcag21aa` tags. The repeatable suite samples the home page, login and validation, signed-in dashboard, mobile menu, grant form and populated inbox. It also exercises a keyboard-only dialog and navigation in forced colors with reduced motion.

For the [inbox](../civicops-web/src/app/features/inbox/inbox.component.ts), the browser test checks that each **Mark as read** button describes its notice and timestamp. When a successful action removes the focused button, focus moves to the same notice’s link. If someone has already moved to another control, focus stays there. During manual review, listen for the correct description and the success message on two successive notices, then repeat with a slow connection and a failed request.

A separate Chrome run used the production Angular build, Spring Boot and PostgreSQL 16 with a fictional administrator, grants and expenses. The sampled signed-in pages were the dashboard, eleven module entry pages, grant creation, grant detail and event creation. No violations were reported by those axe rules and no document-level horizontal overflow was observed at 320 CSS pixels. Many module lists were empty. This run did not exercise every permission, populated table, detail page, error condition or complete process. Inspect incomplete axe results manually.

### Live workflow checks

Run `npm run test:live` from `civicops-web` with the local web app, API and a disposable PostgreSQL database. The [live suite](../civicops-web/playwright.live.config.ts) creates accounts and records for two synthetic nonprofits. Use a local mail sink for link tests. Record skipped platform and email scenarios when their fixtures are unavailable. Keep tokens, mail and personal information out of test attachments.

| Workflow | Automated coverage | Manual follow-up |
| --- | --- | --- |
| [Events](../civicops-web/e2e-live/events.spec.ts) | Keyboard focus and confirmation during cancellation, re-registration after reload, roster paging and a narrow event detail view | Listen for registration status and refreshed counts. Confirm focus remains useful after a row changes or disappears. |
| [Volunteer work](../civicops-web/e2e-live/volunteer.spec.ts) | Dashboard link, profile linking, attendance, cancellation, assigned and unrelated hours, approval and a 320 CSS pixel personal view | Verify the shift name, date, selected assignment and unassigned option are clear with speech and magnification. |
| [Administration, account and inbox](../civicops-web/e2e-live/administration.spec.ts) | Selected main-content axe checks and narrow layouts, access changes, audit filtering, password change, read status and preferences | Check dialog focus return, dates in UTC, recovery feedback, expired links and instructions in email clients. |

The live Chrome volunteer run against PostgreSQL 16 reported no violations under the selected axe tags and no document-level horizontal overflow on the populated personal page at 320 CSS pixels. The [other module workflows](../civicops-web/e2e-live) exercise business outcomes. They still require full-page review, including controls and exports reached after mutations.

## Manual release review

1. Record the build commit, browser, operating system, assistive technology versions, test account role, viewport, date and reviewer. Use fictional records. Include users with disabilities and provide a private way to report barriers or request another format.
2. With a keyboard, navigate from home through sign-in, organization selection and logout. Try Tab, Shift+Tab, Enter, Space and Escape. Confirm hidden menus stay out of the tab order. Test refresh failures and session expiry while editing. Check for unexpected data loss or time limits.
   On the dashboard, switch organizations during a slow response. Check that old figures disappear, updates are announced in the new context and each failed card has an identifiable retry control. Check that inbox and audit paging preserve orientation.
3. Repeat with NVDA and Firefox or Chrome, then VoiceOver and Safari. Check landmarks, heading levels, page changes, labels, required state, errors, status announcements, dialog names, table headers and focus restoration. Include an empty organization and two organizations with different permissions.
4. At 200% text size and 400% zoom from a 1280-pixel-wide viewport, inspect long names and large amounts. Test high contrast, reduced motion and WCAG text spacing. Verify data tables can scroll independently without hiding actions. Check visible focus and measure color contrast in every state.
5. Exercise each role’s complete workflows with populated records. Include accepting and reversing a donation, a case update, grant submission, reviewing a scholarship, pantry distribution and a board vote. Verify review, correction and confirmation opportunities where required. Inspect exported documents and report authoring separately, including headings, links and reading order.
6. For each applicable criterion, record the steps, expected and observed behavior, redacted evidence, exception, issue owner, due date and retest. Review [full pages and complete processes](https://www.w3.org/TR/WCAG21/#conformance-reqs). Resolve failures before making claims. Follow the [GSA guidance for preparing an ACR](https://www.section508.gov/sell/how-to-create-acr-with-vpat/) if a procurement requires one.
