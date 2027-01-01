# EU privacy and product security readiness

Use this checklist before entering real records or distributing a CivicOps release in the EU. Record the organization, release, decision owner, evidence, open risks and next review date privately. This is a deployment guide. It provides no certification or declaration of conformity.

## GDPR decisions before launch

1. **Assign responsibility.** Check whether your organization has an EU establishment, offers goods or services to people in the EU or monitors their behavior there. Identify who decides how and why to process data and who acts on instructions. Agree roles with partners, sign required processor agreements and review hosting, subprocessors and international transfers. Assess whether you need a data protection officer. See [GDPR Articles 3, 26, 28, 37 and Chapter V](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679) and the [European Data Protection Board’s role guide](https://www.edpb.europa.eu/sme/learn-the-basics/data-controller-or-data-processor_en).
2. **Justify each use.** Record purpose, data source, recipients, lawful basis and retention. Identify an additional Article 9 condition before processing special categories such as health data. Complete a data protection impact assessment before likely high-risk processing and seek prior consultation for unresolved high risk. See [lawful processing guidance](https://www.edpb.europa.eu/sme/be-compliant/process-personal-data-lawfully_en).
3. **Design for privacy.** Collect only necessary fields and limit access by default. Publish an accessible notice with your identity, contact channels, uses, transfers, retention and rights, including complaints. Cover people whose details someone else supplies. See [GDPR Articles 5–6, 9, 13–14, 25, 30 and 35–36](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679).

### Inventory and retention worksheet

Publish the local notice before collecting data. Set the `content` attribute of `meta[name="civicops-privacy-notice"]` in [the web entry point](../civicops-web/src/index.html) to a public HTTPS URL and rebuild the web app. Check the link from **Privacy & access** without signing in. For shared deployments, the notice should direct people to the appropriate controller. Provide accessible notices through intake and offline channels too.

Start with the [database schema](../src/main/resources/db/migration). For every row, assign an owner, review trigger, justified expiry period, legal hold rules and disposal method. The triggers below prompt review. CivicOps has no universal automatic purge.

| Records to inventory | When to review | Action for the operator |
| --- | --- | --- |
| Accounts, memberships, session records and security logs | Role change, departure or session expiry | Revoke access promptly. Limit log access and expire stale records separately. |
| Volunteer contacts, emergency contacts, hours, attendance, loans and bookings | End of service or return of equipment | Remove unnecessary contact details. Keep only justified evidence of participation. |
| Case notes, pantry households, scholarship applications and reviews | Case closure, final distribution or end of appeal window | Limit access to assigned roles. Avoid sensitive details in free text and delete or anonymize expired records. |
| Donors, transactions, grant evidence and board minutes | Financial close, grant closeout or term end | Check applicable accounting and governance duties. Review frozen narratives and small-group totals for identification risks before export. |
| Downloaded reports, logs and backups | Sharing ends or backup rotates | Track recipients and copies. Encrypt and expire backups. Reapply approved erasures before returning restored data to service. |

Use synthetic data in demos. Follow the [deployment safeguards](SECURITY.md) and test denied access across organizations. On shared devices, sign out and remove downloads. CivicOps uses [session storage](../civicops-web/src/app/core/auth/token-storage.service.ts) for tokens. Closing a tab alone cannot revoke server credentials.

### Requests and breaches

- **Rights requests.** Publish a private request channel. Log receipt and deadlines, verify identity proportionately, find related records across modules and processors, protect third parties and respond securely. Assess access, correction, erasure, restriction, portability, objections and consent withdrawal as applicable. Explain any refusal and complaint and court options. Respond promptly within one month. For complex or numerous requests, explain any necessary extension of up to two further months within the first month. A [grant report export](../src/main/java/org/civicops/grantreporting/export/GrantReportExportService.java) cannot fulfill a complete access request. Rehearse this manual process, including how to handle immutable records and notify recipients of corrections or deletions. See [EDPB rights guidance](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en).
- **Personal data breaches.** Contain exposure, preserve evidence and record awareness time, affected people and records, risks, actions and decisions. Processors alert their controller without undue delay. The controller documents every breach and notifies the competent authority without undue delay, where feasible within **72 hours of awareness**, unless risk to individuals is unlikely. Explain delays and supply missing information in stages. Inform affected people promptly in plain language when high risk is likely, subject to Article 34 exceptions. See [EDPB breach guidance and notification template](https://www.edpb.europa.eu/sme/assess-the-risks/data-breaches_en).

## Cyber Resilience Act (CRA)

Record the distribution model and review it when funding, branding, packaging or distribution changes. A nonprofit label or [Apache license](../LICENSE) alone cannot settle applicability. See the [European Commission’s open-source guidance](https://digital-strategy.ec.europa.eu/en/policies/cra-open-source).

- **Internal operator.** Self-hosting for your own staff ordinarily does not place a product on the EU market. Free and open-source software supplied outside commercial activity generally falls outside manufacturer obligations.
- **Commercial supplier.** Assess manufacturer, importer or distributor duties if supplying a connected product in the EU. Check rebranding and substantial modifications. Manufacturers should document risks, secure defaults, testing, component inventories, update delivery, support duration and conformity assessment. Resolve the applicable declaration and CE marking requirements before release.
- **Open-source software steward.** A legal entity sustaining development and viability of a specific open-source product intended for commercial activity may qualify. Document a security policy and cooperate with oversight authorities. From **11 December 2027**, check Article 24(3) reporting limits for development involvement and incidents affecting steward-provided development systems.

### Release and incident checklist

1. Assign a release owner. Archive Java and frontend dependency inventories from [CI](../.github/workflows/ci.yml) for each shipped build. Reconcile them against shipped packages and container layers. Review dependency alerts, test fixes and record decisions. Inventories alone cannot show conformity.
2. Publish and test a monitored private vulnerability channel and coordinated disclosure policy. Acknowledge reports, assess affected versions, coordinate upstream fixes, issue mitigations and notify affected users. Keep personal data and sensitive technical details out of public issues.
3. **Manufacturer reporting applies from 11 September 2026**, including earlier in-scope products. Most remaining duties apply from **11 December 2027**, subject to transition rules. For actively exploited vulnerabilities or severe incidents affecting product security, use [ENISA’s Single Reporting Platform](https://www.enisa.europa.eu/topics/product-security/single-reporting-platform-srp). Act without delay. Send early warning within **24 hours** of awareness and notification within **72 hours**. File the final vulnerability report within 14 days of a corrective measure becoming available, or the final severe incident report within one month of the incident notification. Assess GDPR reporting independently. See [Commission reporting guidance](https://digital-strategy.ec.europa.eu/en/policies/cra-reporting) and [CRA Articles 13–14, 24, 69 and 71 and Annex I](https://eur-lex.europa.eu/eli/reg/2024/2847/oj/eng).
