# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
The PR team of Prometeo'27, IIT Jodhpur's tech and entrepreneurial fest (26 to 28 Feb 2027): about 30 to 100 students. Volunteers (first years) phone contacts at other colleges and record each call's result. AHs (second years) hand volunteers blocks of contacts, call some themselves, and send a daily report. Heads (third years) assign blocks to AHs, add sheets and set college priorities. Mentors (fourth years) watch, read-only. Confirmed: the site is used mostly on a laptop at a desk; volunteers may still open it on a phone.

## Product Purpose
A web app over the team's Google Sheets calling lists so nobody has to hunt through tabs: each person sees exactly their contacts, the team's progress is live, and the daily report writes itself. Success: fewer missed or double-called contacts, AHs seeing their team at a glance, and the nightly WhatsApp report taking seconds.

## Positioning
The sheets stay the source of truth and stay hand-editable; the site works on its own copies, matches rows by a hidden Lead ID and keeps both in sync.

## Operating Context
Calling happens in the evenings and in free hours, in batches. Results are four statuses: Interested (green), Follow up (blue/cyan), Not interested (red), Busy/not answering (yellow). AHs post a daily report to WhatsApp in a fixed "Out of N (College), X Green / Y Blue / Z Red / W Yellow" format and record it in the "AHs daily calling data" sheet.

## Capabilities and Constraints
Google Apps Script web app, plain HTML/CSS/JS, no build framework, served through HtmlService (no `<?`/`?>` in client JS). Roles come from the roll number batch. Screens: volunteer leads, follow-ups, calendar and leave; AH dashboard, assign, team, calendar, report; Head overview, assign, priorities, add sheet, approvals; Mentor read-only. In the Google Sheets the status colours must stay pure (#FFFF00, #00FFFF, #00FF00, #FF0000). Confirmed: in the website they may be softened.

## Brand Commitments
Product name "Prometeo PR Hub". The user asked for a site that uses only one or two main colours, with clear hierarchy, generous space and well-chosen type, not compact or crammed to the top.

## Evidence on Hand
All screen content comes from live sheet data; screenshots use synthetic fake data (tests/ui/seed.js). No real contact numbers in fixtures.

## Product Principles
- Each person sees only their next job first.
- The sheet is the truth; the site never surprises the sheet.
- Progress is visible at a glance, numbers before prose.
- Calm under volume: hundreds of contacts must not feel like noise.
