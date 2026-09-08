# KIPRO — Queens Wharf Hotel

A workforce-operations MVP for Queens Wharf Hotel: staff access, kitchen/bar rostering, leave and cover, a shared iPad clock, timesheets and team communication.

The primary interface is intentionally focused on the manager demo journey. Earlier invoice, catalogue, reservation and customer experiments remain isolated in the repository but are no longer primary navigation. See [the product scope](docs/PRODUCT_SCOPE.md), [architecture](docs/ARCHITECTURE.md), and [Deputy gap analysis](docs/DEPUTY_GAP_ANALYSIS.md).

## Run in VS Code

### Requirements

- Node.js 22.13 or newer
- VS Code
- Git

### First run

1. Clone the repository and open the `KIPRO` folder in VS Code.
2. Open **Terminal → New Terminal**.
3. Install the locked dependencies:

   ```bash
   npm ci
   ```

4. Start KIPRO:

   ```bash
   npm run dev
   ```

5. Open the local address printed in the terminal (normally `http://localhost:5173`).

`npm run dev` applies all committed database migrations before starting. Local development uses a development-only owner identity and local D1/R2 storage under `.wrangler/`; it does not connect to the live KIPRO database or files. To use a different local display identity, copy `.env.example` to `.env.local` and edit its values.

### Useful checks

```bash
npm run build
npm test
npm run lint
```

The production Site still uses ChatGPT authentication headers supplied by the hosting platform. The local identity helper is active only in Vite development mode and is excluded from production builds.

The private Site project identifier is intentionally not stored in this public repository. If you connect a separate ChatGPT Site deployment, copy `.openai/hosting.example.json` to `.openai/hosting.json` and replace the placeholder project ID with the identifier supplied for that Site.

## Included

- Four initial service-menu groups based on the venue's public menu page.
- Fourteen selected dish names, prices and portions imported as drafts. These are a starting selection, not a complete menu import or a claim of current availability.
- Editable service-menu names, categories, dish descriptions, prices, recipe notes, allergen notes, availability and status.
- Ingredient, supplier and task records with the same save, archive and restore workflow.
- Persistent SQLite/D1 data, server-side permissions, attributable history, and optimistic version checks against conflicting writes.
- Configurable permissions for managers, head chefs, supervisors and team members. The owner retains full access.

## Rosters and staff workflows

- Weekly rosters with kitchen stations, staff assignments, open shifts, unpaid breaks, shift notes, cancellations and per-person scheduled hours.
- Draft shifts remain hidden from ordinary staff until published in the app. Editing a published shift updates it immediately. Publishing a roster does not send emails, texts or push notifications.
- Copy the previous week into an empty week as drafts. Local times are preserved across daylight saving, with fresh conflict checks before saving.
- Repeating weekly availability and date-specific time-off requests. Existing shifts must be reassigned or cancelled before overlapping leave can be approved.
- Open-shift applications and offers for cover. The original staff member stays assigned until a manager approves a replacement. Editing the shift invalidates pending cover applications.
- Staff records can be entered before accounts exist. A user with team permission can link an approved account to its staff record. Linked users can manage their own availability, requests and timesheets. The app does not invite anyone.
- Clock in/out and unpaid break tracking use server timestamps. Manual timesheets and corrections require manager review. Approved entries must be reopened before editing. Approved hours can be downloaded as CSV.
- Separate configurable permissions for roster management and timesheet review. Managers receive both by default; head chefs receive roster management. Supervisors and staff use their own linked records unless permissions are changed.
- Private availability and requests are filtered on the server. Staff see only their own timesheets unless granted timesheet permission. Roster activity is separate from general kitchen history.
- All scheduling uses Australia/Sydney. Nonexistent or ambiguous local times at daylight-saving transitions are rejected with an explanation. Overnight shifts check availability on both calendar days.

## Staff clock, profiles and announcements

- The staff-room kiosk is available at `/kiosk`. Workers tap their profile photo, enter a personal four-digit PIN, and start work, begin or finish a break, or end the shift.
- PINs are salted and hashed on the server. Five incorrect attempts lock that profile for ten minutes. The kiosk records server time rather than trusting the iPad clock.
- Workers may upload their own JPG, PNG or WebP profile photo up to 5 MB. Roster managers may help update a staff profile. Photos remain in private object storage and are served only to approved venue members.
- Managers, head chefs and supervisors can publish, edit, pin or remove announcements for everyone, the kitchen or the bar. Workers can confirm required-read posts.
- The repository includes original, non-venue-specific hospitality imagery so the project can be shared safely. Replace it with venue-approved Queens Wharf photography before operational release.

Scheduling data is stored in D1. A venue revision and transaction guard make validation plus multi-record writes atomic, including cover reassignment and cancelling competing requests. A stale submission leaves no partial changes. Every successful action is retained in a separate roster audit trail. The first release loads the venue's roster records together; pagination and retention should be added before extending this to large or multi-site deployments.

## Identity and access

The initial Site publication is private to its owner. The first authenticated owner visit establishes the app owner. Later authenticated visitors start as pending and receive no kitchen data until an owner or authorized manager assigns a role. Platform Site sharing and app role approval are separate requirements. This app does not send invitations or change Site sharing.

API identity comes only from the Sites dispatcher headers. Do not deploy the Worker directly on an origin that allows visitors to inject these headers. Every write is authorized on the server, validated, and checked for cross-origin requests.

## Data boundaries

One Site represents one venue. This release supports private invoice uploads and local browser OCR. It has no POS/accounting integration, payment system, or automatic publishing to the existing QWH website. Recipes, allergen information, supplier details and ingredient costs must be entered and verified by the kitchen. Active menu records are projected to the private customer preview with only guest-facing fields.

Deputy's public documentation informed the roster, availability, cover and timekeeping workflows. This is an independent implementation with no Deputy connection, account access, employee import, copied interface assets, unattended roster publication, payroll, award-rate calculations, leave balances, GPS attendance verification or external notifications. Weekly hour targets are planning preferences, not legal or payroll limits. Actual Queens Wharf staff details and schedules must be entered by an authorized manager; none are seeded.

References reviewed on 5 September 2026:
- https://help.deputy.com/hc/en-au/articles/5943784368655-How-do-I-manage-last-minute-changes-to-the-schedule
- https://help.deputy.com/hc/en-au/articles/4614772805135-How-to-let-your-manager-know-you-re-available-or-unavailable-to-work-on-a-specific-date
- https://help.deputy.com/hc/en-au/articles/4688731978639-Creating-shifts-on-your-schedule

Menu source links are stored with imported items. Drafts are sourced from the bistro, weekday lunch, afternoon and Sunday night PDFs linked at https://www.queenswharfhotel.com.au/menu/ and checked on 5 September 2026. No full menu descriptions or unverified allergen declarations were imported.

## Development

The application uses the existing Vinext starter with React, Shadcn primitives and the Sites D1 binding. Schema definitions live in db/schema.ts; committed Drizzle migrations own schema changes. The API is app/api/kitchen/route.ts and the working interface is app/workspace.tsx.

Run `node --test tests/kitchen-workflows.test.mjs tests/roster-workflows.test.mjs` for focused API tests. These execute the actual API handlers against SQLite with simulated platform identity headers, checking unauthorized access, role changes, persistent edits, stale writes, validation, archival and restoration. Scheduling checks cover privacy, atomic conflict rejection, overnight availability, DST conversion, copying a week, leave approval, cover reassignment, server timestamps, breaks, timesheet corrections and approval locks. Browser testing has not been performed.

Use the Sites build and publishing flow for this repository. Keep migrations append-only after publication. The generated Worker and migration bundle are produced by the preserved build scripts.

## Reservations and easier roster planning

- `/login` explains staff entry; `/staff` opens the personal roster with My shifts selected. Identity still comes from the hosted ChatGPT sign-in. The owner must grant Site access first; a manager then approves the member and links their roster person. No independent email/password provider or invitation mailer is installed.
- Reservations supports manager/head-chef/supervisor-entered bookings and configurable tables, capacity checks, overlapping-table protection, waitlists, cancellations, service notes and an append-only change log. Guest booking details are not exposed to ordinary staff. Tables start empty: enter actual venue names and capacities. Existing online bookings and guest confirmations are not synchronized.
- The manager roster includes a staff-by-day grid, avatars, weekly target-hours progress, quick service presets and live shift-hour calculations. Recorded booking covers appear above each day.
- Set each person's qualified stations before using Suggest assignments. Suggestions fill unassigned drafts using station qualification, availability, leave, overlap checks and target-hour balance. Applying is guarded by the roster revision and remains draft until published. This is a deterministic planning helper; it does not calculate payroll, award rules or rest-period compliance.
- The existing photo/PIN kiosk remains available. It uses an authorized manager session; it is not an independently enrolled, restricted device credential. Use personal staff access on phones and supervise shared-device access.
- Original hospitality images are stored locally in `public/images/`. Motion respects reduced-motion preferences.

Validation added for reservation capacity, collision, stale edits, audit persistence, restricted guest details, qualification/leave/hour-aware suggestions and the guarded auto-fill endpoint. No booking or employee test records are added to production by these tests.


## Invoice intake and customer preview

- Invoices accepts JPG, PNG, WebP and PDF originals up to 12 MB in private R2 storage. Tesseract runs on the user's device using locally served worker, language and WASM assets. PDFs use text extraction first and OCR for scanned pages (up to ten pages). Scanning produces suggestions, not verified data.
- Review supplier, invoice number, date, quantities, units, pack sizes, prices before tax, tax and total against the original. Approval requires a manager, an explicit review confirmation and reconciled totals. Unclear fields stay editable. Original files remain available if OCR fails.
- Approval creates missing supplier and ingredient records with attributable history. Existing ingredient prices and stock are not overwritten. No supplier contact details, pack sizes, allergens or purchase orders are guessed. Duplicate originals and duplicate supplier/invoice numbers are blocked; approved imports are immutable.
- `/visit` is a PRIVATE customer preview with Home, Eat & Drink, What's On, Upcoming Events, Functions, Contact, Book Now, Gift Vouchers and Careers. Only active menu dishes are shown, with a safe field projection. Existing venue bookings, vouchers, events and careers link to the official services. External bookings do not sync to the internal reservation book. Site audience remains owner-only.
- `/staff` now opens a dedicated employee dashboard with next shift, personal requests, team announcements and profile controls. `/login` explains access requirements. No new independent authentication provider was added.
- Staff setup creates the manager's own linked clock profile and PIN in one form, and shows which staff still need linked accounts, photos or PINs. Existing PINs need a reset to the Workers-compatible version (100,000 PBKDF2 iterations). Setup explicitly identifies this rather than failing silently. Kiosk offers split-shift selection and hides shifts already clocked.
- The roster supports desktop drag-to-move, multi-selection and reviewed bulk move, copy, reassignment or start/end adjustment. Selection controls also work on touch devices. Changes validate together, reject stale versions and leave no partial writes on conflicts. Editing published shifts takes effect immediately; copies remain drafts.
- Supplier and ingredient pages now show real record cards, manual creation shortcuts and a direct invoice-intake path. Empty states explain how to populate real venue data; no fabricated suppliers or costs are seeded.

Verification uses SQLite-backed route integration tests for invoice approval/duplicates/privacy, kiosk PIN setup/lockout, bulk roster edits, public menu projection and existing workflows. A synthetic image was successfully recognized with the installed OCR engine. Physical iPad and browser visual testing have not been performed. The kiosk still runs within an authorized private Site session; independently enrolled kiosk devices and standalone employee accounts remain future work.


## Department, gallery and attendance update

- Managers can switch between Kitchen and Bar. Kitchen roles are Chef and Kitchen hand; bar work areas are Wharf, Skiff Bar and Main Bar. Explicit department fields and optional maximum weekly hours are stored on people. Existing records remain compatible through conservative department inference until a manager reviews them. Head chefs are restricted to kitchen roster records on the server.
- A new `kiosk` account role has no operations permissions. Share the private Site with the dedicated account first, then assign this role in Team & permissions. It can access the clock and active staff avatars; all other authenticated operations contexts reject it. The platform sign-in remains ChatGPT-based, and device ownership is not enforced. Use the actual restricted account before leaving an iPad unattended.
- Kiosk includes name search, browser camera preview, capture/retake, a photo requirement in the kiosk UI, server-side photo requirement for kiosk-role clock-in, server timestamps, idle profile reset and offline messaging. Camera capture requires a secure browser context and device permission. Attendance photos are private and saved with the timesheet; a failed roster commit cleans the uploaded photo. No facial recognition is used. Physical iPad testing remains outstanding.
- Timesheet Activity & photo shows employee-visible history and recorded corrections, with access limited to that employee and managers. Daily gallery albums are separate from attendance photos and restricted by department. Multiple photos upload sequentially with progress and partial-success feedback; no successful files are silently discarded if a later upload fails.
- Customer booking, function, contact, careers and voucher requests remain in KIPRO and enter a private manager inbox. They are requests, not confirmations or purchases. No payment, email delivery, ticketing or external booking synchronization has been connected.
- Six menu PDF categories can be uploaded and published inside KIPRO, then read by customers without leaving the app. Source PDF downloads from the official venue server returned HTTP 502 during development, so PDFs are not prepopulated. Wine and cocktail sources could not be fetched. An authorized venue editor must upload the current approved PDFs. Individual dishes require both active status and an explicit customerPublished flag.
- Invoice review now warns before dismissing unsaved manual corrections. KIPRO still needs supplier-specific OCR trials, delivery/credit workflows and accounting integration. Published roster edits still take effect immediately; staged roster publication, notifications, service templates and undo remain pending.

No app-owned email/password authentication or publicly accessible customer deployment has been added. The existing private audience is preserved. These remaining integrations and live-device checks must be completed before operational rollout.
