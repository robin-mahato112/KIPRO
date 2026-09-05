# KitchenProof — Queens Wharf Hotel

A private internal kitchen workspace with editable menus, ingredients, suppliers, shift tasks and staff scheduling.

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

Scheduling data is stored in D1. A venue revision and transaction guard make validation plus multi-record writes atomic, including cover reassignment and cancelling competing requests. A stale submission leaves no partial changes. Every successful action is retained in a separate roster audit trail. The first release loads the venue's roster records together; pagination and retention should be added before extending this to large or multi-site deployments.

## Identity and access

The initial Site publication is private to its owner. The first authenticated owner visit establishes the app owner. Later authenticated visitors start as pending and receive no kitchen data until an owner or authorized manager assigns a role. Platform Site sharing and app role approval are separate requirements. This app does not send invitations or change Site sharing.

API identity comes only from the Sites dispatcher headers. Do not deploy the Worker directly on an origin that allows visitors to inject these headers. Every write is authorized on the server, validated, and checked for cross-origin requests.

## Data boundaries

One Site represents one venue. This release has no invoice uploads, OCR provider, POS/accounting integration, payment system, or automatic public-website menu publishing. Recipes, allergen information, supplier details and ingredient costs must be entered and verified by the kitchen. Menu status describes the internal record only.

Deputy's public documentation informed the roster, availability, cover and timekeeping workflows. This is an independent implementation with no Deputy connection, account access, employee import, copied interface assets, automated rostering, payroll, award-rate calculations, leave balances, GPS attendance verification or external notifications. Weekly hour targets are planning preferences, not legal or payroll limits. Actual Queens Wharf staff details and schedules must be entered by an authorized manager; none are seeded.

References reviewed on 5 September 2026:
- https://help.deputy.com/hc/en-au/articles/5943784368655-How-do-I-manage-last-minute-changes-to-the-schedule
- https://help.deputy.com/hc/en-au/articles/4614772805135-How-to-let-your-manager-know-you-re-available-or-unavailable-to-work-on-a-specific-date
- https://help.deputy.com/hc/en-au/articles/4688731978639-Creating-shifts-on-your-schedule

Menu source links are stored with imported items. Drafts are sourced from the bistro, weekday lunch, afternoon and Sunday night PDFs linked at https://www.queenswharfhotel.com.au/menu/ and checked on 5 September 2026. No full menu descriptions or unverified allergen declarations were imported.

## Development

The application uses the existing Vinext starter with React, Shadcn primitives and the Sites D1 binding. Schema definitions live in db/schema.ts; committed Drizzle migrations own schema changes. The API is app/api/kitchen/route.ts and the working interface is app/workspace.tsx.

Run `node --test tests/kitchen-workflows.test.mjs tests/roster-workflows.test.mjs` for focused API tests. These execute the actual API handlers against SQLite with simulated platform identity headers, checking unauthorized access, role changes, persistent edits, stale writes, validation, archival and restoration. Scheduling checks cover privacy, atomic conflict rejection, overnight availability, DST conversion, copying a week, leave approval, cover reassignment, server timestamps, breaks, timesheet corrections and approval locks. Browser testing has not been performed.

Use the Sites build and publishing flow for this repository. Keep migrations append-only after publication. The generated Worker and migration bundle are produced by the preserved build scripts.
