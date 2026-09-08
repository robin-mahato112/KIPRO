# Deputy gap analysis

Reviewed against Deputy Help Centre material on 9 September 2026. This is a product comparison, not an instruction to copy Deputy's interface or proprietary implementation.

## What KIPRO can demonstrate now

| Workflow | KIPRO status |
|---|---|
| Kitchen and bar roster views | Working |
| Draft/published shifts and open shifts | Working |
| Availability, leave and shift-cover requests | Working |
| Conflict, overlap and approved-leave checks | Working |
| Copy week, move/copy/reassign and bulk time changes | Working |
| Staff PIN clock, breaks and server timestamps | Working |
| Start and end attendance photos | Implemented; physical iPad test outstanding |
| Timesheet review, correction and approval | Working |
| Team announcements and acknowledgement | Working |
| Read-only manager operational brief | Working with focused questions; not a general AI agent |

## Competitive gaps

| Priority | Missing or incomplete capability | Why it matters |
|---|---|---|
| P0 | Independent staff invitations, activation and recovery | Hosted ChatGPT access is too complicated for a real workforce rollout. |
| P0 | One manager approval flow that creates the employee profile and issues a PIN | Current account approval, roster linking and PIN setup are still separate steps. |
| P0 | Full onboarding packet and document review | Managers need emergency contacts, availability, employment details, certificates, policies and expiry tracking in one review. |
| P0 | Physical iPad enrolment and camera testing | Browser support alone does not prove reliable kiosk operation. |
| P1 | Staged roster changes, notifications and acknowledgement | Published edits currently change immediately and do not notify affected workers. |
| P1 | Required staffing by area/time, reusable templates and undo | These reduce roster-building effort more than extra dashboard cards. |
| P1 | Fatigue/rest rules, training checks and onboarding-complete checks in suggestions | Deputy uses more suitability signals than KIPRO's availability/leave/qualification checks. |
| P1 | Timesheet exception queue and scheduled-vs-actual comparison | Managers should review late starts, early finishes and missed breaks first. |
| P1 | Leave balances and accrual/payroll connection | Requests alone are not a complete workforce system. |
| P2 | Notifications, calendar sync and available-shift alerts | Staff currently have to return to the app to discover changes. |
| P2 | Payroll export/integration and award-aware costing | CSV approved hours are useful, but are not payroll. |
| P2 | Reporting, multi-site support and retention controls | Needed for a commercial product beyond one venue. |

## Features deliberately not copied into the MVP

- Full payroll and award interpretation
- GPS/geofence attendance
- Demand forecasting and automatic roster generation
- Large integration marketplace
- Multi-site workforce administration
- Employee performance management

These are expensive, regulated or integration-heavy. A manager demo should prove the QWH workflow first.

## Official sources

- Scheduling and creating shifts: https://help.deputy.com/hc/en-au/articles/4688731978639-Creating-shifts-on-your-schedule
- Employee mobile functions: https://help.deputy.com/hc/en-au/articles/4614717563919-Getting-started-as-an-Employee-in-Deputy
- Availability: https://help.deputy.com/hc/en-au/articles/4614772805135-How-to-let-your-manager-know-you-re-available-or-unavailable-to-work-on-a-specific-date
- Open shifts and approval: https://help.deputy.com/hc/en-au/articles/4688744642703-Open-shifts
- Shift swaps and manager approval: https://help.deputy.com/hc/en-au/articles/5943784368655-How-do-I-manage-last-minute-changes-to-the-schedule
- Kiosk/time clock: https://help.deputy.com/hc/en-au/articles/4621252016911-What-is-the-Deputy-Kiosk-or-Deputy-Time-Clock
- Timesheet approval: https://help.deputy.com/hc/en-au/articles/4688874313871-Approve-timesheets
- Copying schedules: https://help.deputy.com/hc/en-au/articles/4688750279183-Copy-a-schedule
- News Feed: https://help.deputy.com/hc/en-au/articles/4689257989903-News-Feed-and-posts

URL titles can change. Recheck product behaviour before using this document for release planning.
