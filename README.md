# stafflow

A local HR and payroll application built with Next.js 16, React 19, Prisma 7, SQLite, and React PDF.

## Run locally

```powershell
npm install
npm run db:migrate
npm run db:seed
npm run dev -- --hostname 0.0.0.0
```

Open http://127.0.0.1:3000. The database is `dev.db` in the project root. `npm run db:seed` adds synthetic demo organisations, users, clients, policies, and requests. Re-seeding updates demo account profiles and passwords; it does not clear business records.

## Demo accounts

The separate **platform owner** is `owner@stafflow.local` in this local demo and uses the default demo password below. It signs in through the same login page and opens `/platform`. Create it once with `npm run platform:setup`. For a real deployment, set `PLATFORM_OWNER_EMAIL` and a strong `PLATFORM_OWNER_PASSWORD` in `.env.local` before running setup; production setup requires a configured password. Setup never grants an existing company account platform-owner privileges or overwrites an existing owner's password.

Default demo password: `StaffFlow2026!`. Set `DEMO_PASSWORD` before seeding to change it.

| Email                    | Role                                      | Organisation       |
| ------------------------ | ----------------------------------------- | ------------------ |
| admin@staffflow.com      | HR / payroll administrator (Aditi Sharma) | Nexus Advisory     |
| reviewer@staffflow.com   | Second payroll administrator (Vikram Rao) | Nexus Advisory     |
| manager@staffflow.com    | Assigned manager (Jane Manager)           | Nexus Advisory     |
| employee@staffflow.com   | Employee (John Employee)                  | Nexus Advisory     |
| contractor@staffflow.com | Hourly contractor (Sam Contractor)        | Nexus Advisory     |
| priya@staffflow.com      | Employee (Priya Mehta)                    | Nexus Advisory     |
| lead@staffflow.com       | Senior manager (Ishaan Mehta)             | Nexus Advisory     |
| associate@staffflow.com  | Junior analyst (Ananya Verma)             | Nexus Advisory     |
| admin@apex.demo          | Administrator                             | Apex Design Studio |

Development mode offers one-click demo login to Nexus accounts. Password login also works. Production disables one-click login unless `DEMO_MODE=true` is explicitly set; do not enable that flag for real employee data.

## Working modules

- Organisation profiles, with platform-owner-only creation of independent organisations and their first administrator.
- Staff creation/editing, designation, department, joining date, employee code, salary/hourly rate, fixed deductions, leave allowance, masked bank account, account status, and assigned approver. Reporting cycles and self-demotion are rejected.
- Employee profile and personal contact updates.
- Daily attendance clock-in/out in Asia/Kolkata, with one record per person per day.
- Organisation reporting tree and department directory, with Junior / Senior / Lead / Head / Director levels separate from access roles. Active reports must be reassigned before disabling their approver.
- Project charge codes, leads, assigned teams, billing flags, hour budgets, status, search and approved budget consumption. An empty member list allows all organisation staff to charge time.
- Weekly timesheets with daily project rows, internal work, draft saving, submission, withdrawal, rejection, correction and approval. Daily totals cannot exceed 24 hours. New sheets start on Monday; legacy weekly summaries are retained.
- Assigned tasks with priorities, due dates and progress, including demo onboarding tasks.
- Team calendar with administrator-managed holidays and approved leave for the permitted team.
- Monthly billable time and team utilisation reports with CSV exports respecting role permissions.
- Start here walkthrough, personal onboarding progress, responsive phone navigation and a web app manifest.
- Paid/unpaid leave, annual calendar-day allowance, overlap checks, pending balance reservations, cancellation, and approval.
- Expense claims with receipt uploads, approval, and inclusion in payroll once.
- Approver inbox: managers see their own records and direct reports; administrators can review across the organisation. Self-approval is prohibited.
- Monthly payroll snapshots, pending-input checks, salary/starting-date/unpaid-leave proration, approved hourly earnings, reimbursements, configured deductions, CSV export, and publication by a different administrator.
- Published employee payslips with downloadable PDF. Draft payslips are available only to administrators. Published payroll cannot be discarded or edited.
- Company, private employee, and restricted client documents. Upload PDF/PNG/JPEG/TXT up to 5 MB or create text documents. Downloads require authentication and organisation access.
- Policy text revisions preserve old versions and acknowledgements; each new version needs fresh acknowledgement. Prior versions remain available through their existing protected download URLs.
- Audit log of successful business changes, without passwords or document binary content.

## Payroll rules

All amounts are stored as integer paise. Currency is INR. Monthly earnings are the configured base salary, prorated for calendar days before joining and approved unpaid leave. Hourly earnings use approved daily entries dated in the selected month; a week spanning two months is split by actual work date. Legacy weekly summaries without daily entries retain week-start-month attribution. Approved expense claims dated before the end of that month are reserved for a draft and released if that draft is discarded. A second administrator publishes the snapshot; publication does not transfer funds.

Paid vacation, sick, and personal leave share one configured annual allowance. Leave spanning two years must be split. Pending and approved leave reserve the balance. Attendance is tracked separately; it does not automatically change payroll. Payroll preparation locks that period against new or changed timesheets, leave, and expenses. Discard an unpublished draft to change inputs and prepare again.

This is a complete local demo of the core HR/payroll workflow, not a certified statutory payroll engine. PF/ESI/PT/LWF/TDS calculations and filing, investment declarations, bank payment integrations, biometric/geofenced attendance, email/WhatsApp delivery, recruitment, and full-and-final settlement are not implemented. Deductions must be supplied as reviewed fixed amounts. Review payroll policy and implement jurisdiction-specific rules before using real payroll. Passwords are hashed with scrypt; sessions use random tokens stored as hashes and HTTP-only cookies. Internet deployment additionally needs HTTPS, managed secrets, durable backups, shared rate limiting, monitoring, and a review of access/data retention. The per-organisation mutation queue is designed for this single-process SQLite deployment; horizontal scaling needs database-level concurrency controls.

## Platform owner and organisation access

Sign in as the platform owner and open `/platform` to create organisations, set their initial access days, grant/extend access, suspend immediately, or resume access. Company administrators cannot create organisations or change access periods. The platform account has no access to company workforce, salaries, payslips, documents or payroll exports. Company roles cannot grant platform access.

Each access day is 24 hours. A new organisation defaults to 30 days. Set days from now replaces the deadline, allowing you to shorten or lengthen access. Extending active access adds days to its expiry; renewing expired access starts from now. Suspension revokes company sessions immediately. Expiry is checked on every authenticated server request, including protected downloads. Open workspaces check their session every 30 seconds and on focus. Suspension and expiry preserve records; neither records nor payment history are deleted. Resuming expired access does not extend its deadline. Existing organisations retain access until the platform owner sets an expiry, shown as "Not set" in the owner dashboard. Company administrators see their expiry in Organisation settings.

## Email recovery

**Forgot password or login email?** on the sign-in page opens recovery. Username means login email; forgotten emails must be looked up by the company administrator in People using the person's name or employee code. Account email addresses are not exposed by a public search.

Password recovery uses Resend. Create a Resend account, verify your sending domain/address, create a sending API key, and fill in `.env.local`:

```dotenv
RESEND_API_KEY=your-resend-api-key
RESEND_FROM_EMAIL="stafflow <support@your-domain.com>"
APP_URL=https://your-stafflow-domain.com
```

Use `http://localhost:3000` for local testing. Real users need a reachable HTTPS app URL. Restart the server after changing configuration. `.env.example` documents the fields without secrets. The app shows email recovery as unavailable until all required settings are present; no live email delivery has been verified without a configured service. The integration follows [Resend's email API](https://resend.com/docs/api-reference/emails/send).

Reset links expire after 30 minutes, are single-use, store only a token hash, and revoke existing sessions after a successful reset. Tokens are carried in the URL fragment so they do not appear in server URL logs. Requests return a generic response for eligible, unknown and disabled accounts, are rate-limited, and never enable access to an expired or suspended organisation. A new request invalidates prior links. The `test:platform` suite verifies delivery request format with a mocked provider and does not send emails.

## Roles and weekly timesheets

Administrators can open **Organisation → Roles & module access** to configure the built-in roles or define a named role such as Junior analyst or Team lead. Choose an Admin, Manager, Employee or Contractor permission level and select the visible modules. Assign the role through **People → Add member / Edit**. Settings are saved separately for each organisation and apply to staff when their workspace reloads.

Module selections control navigation, dashboard shortcuts and access to module screens. They do not replace backend data permissions: Admin retains organisation-wide administration, Manager retains direct-report approval and team access, and Employee/Contractor retains personal access. The permission level cannot be changed on an existing role; define another role and reassign staff instead. Overview is always available, and administrators retain Organisation settings to prevent lockout. Only administrators create or edit project job codes.

**Timesheets → Log time** opens a weekly grid with seven dated columns, daily/weekly totals and a searchable job-code picker on the right (above the grid on smaller screens). Add job rows, enter hours and daily descriptions, save a draft or submit to the assigned approver. Blank and zero-hour cells are omitted; daily totals remain capped at 24 hours. Only active codes available to the person can be selected. Existing daily entries and their descriptions are preserved when editing.

Run `npm run test:roles` against the running server to check role creation, assignment, permission boundaries, live configuration changes and organisation isolation. It creates synthetic fixtures removable by `npm run test:cleanup`.

## Verification commands

With the local server running and seeded demo data:

```powershell
npm run test:unit
npm run test:cleanup
npm run test:workflows
npm run test:extended
npm run test:roles
npm run test:platform
npm run test:cleanup
npm run lint
npm run build
```

The workflow suite writes `artifacts/workflow-results.json` and `artifacts/demo-payslip.pdf`. It uses synthetic QA records in the demo organisation, and exercises authentication, role/organisation boundaries, staff management, concurrent leave, timesheet review/resubmission, documents/receipts, policy revisions, attendance, payroll validation/publication, PDF downloads, reimbursement release, and logout. The cleanup script removes only named synthetic QA fixtures. The suite leaves published September demo payroll available for exploration; its initial run also approves existing September demo leave.

Before schema expansion the original database was copied to `backups/dev-before-expansion.db`. The repository folder currently has no Git metadata.

## Product reference

The implementation uses public HRMTHREAD feature descriptions as workflow inspiration; it is an independent stafflow application, with its own interface and implementation.

- https://www.hrmthread.com/key-benefits/
- https://www.hrmthread.com/hrmthread-on-cloud-payroll-software/

The neighbouring WorkPulse master plan and recovered stafflow development conversation also confirmed the local SQLite and React PDF choices.

## Review in one go

Open `/guide` and follow the numbered walkthrough. The seeded reporting chain is Aditi Sharma → Jane Manager → Ishaan Mehta (Senior) → Ananya Verma (Junior). Sign out and choose a demo user to switch perspectives. Ananya has a daily draft split between two projects and internal onboarding work. Ishaan reviews Ananya's requests; Jane reviews Ishaan's own requests. Managers see only their own records and direct reports. Everyone can see the non-sensitive organisation chart. Published September payroll is retained.

The extended suite adds 16 checks covering reporting cycles, senior/junior access, project memberships, daily validation, drafts and withdrawal, approval, payroll spanning December/January, project status, task permissions, holidays and public manifest/icon. Results are in `artifacts/extended-workflow-results.json`. `npm run test:cleanup` removes its isolated QA organisation.

## Phone access

The current local Wi-Fi link is **http://192.168.1.4:3000/guide**. Your phone must be on the same Wi-Fi; this computer and the server must remain running. The address may change after reconnecting. `.env.local` sets `MOBILE_DEMO_URL`, shown on Start here. `next.config.ts` permits this address and 127.0.0.1 for development assets. Update both if the Wi-Fi IP changes. No firewall rules were modified. If the phone cannot connect, check Windows firewall access and Wi-Fi client isolation.

This is a LAN link, not a publicly hosted URL. For access outside this Wi-Fi and reliable home-screen installation, deploy on HTTPS with the production controls above. A manifest is included; employee data is not cached offline and push notifications are not implemented. This is a responsive web app rather than an App Store / Play Store native package.

## Dependency audit (6 October 2026)

Next.js was upgraded to 16.3.8 and Prisma packages aligned at 7.10.0. Unused starter packages were removed. Patched `deepmerge-ts` and `mysql2` transitive versions are pinned under npm overrides; Prisma generation and migration commands have been verified with these overrides. `npm audit --omit=dev` reports no known vulnerabilities in the installed runtime dependency tree. The full audit still reports five high-severity findings in the ESLint tooling chain (`braces` / `micromatch` / `fast-glob` / Next ESLint packages); the suggested automatic fix downgrades framework tooling and was not applied. Do not run the development tooling on untrusted projects or expose this development server publicly. Recheck advisories before deployment.
