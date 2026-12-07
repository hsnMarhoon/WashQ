# AI Usage

This file lists the AI tools used in the code phases of the project, as required by the SWE 363 AI Usage Guidelines. Full conversations and intermediate artifacts are submitted on Blackboard with each phase and are not stored in this repository.

## Phase 4 – Front-End

| ID  | Member | Tool (model) | Purpose | Files affected |
|-----|--------|--------------|---------|----------------|
| C01 | Mohamed Bukannan | Claude (Fable 5.2) | Drafting the administrator pages against the existing store and shared components; drafting the README, work division and project setup files | `src/pages/admin/*`, `index.html`, `package.json`, `package-lock.json`, `.gitignore`, `public/favicon.svg`, `README.md`, `WORK-DIVISION.md`, `AI_USAGE.md` |
| C02 | Mazen Hadi R Mdkhali | DeepSeek V4.1 Flash (OpenCode) | Designing the shared application state model and demo seed data; drafting the store provider, its actions and the periodic tick that advances machine cycles, no-shows, claims and announcements | `src/store/AppStore.jsx`, `src/data/seed.js` |
| C03 | Mazen Hadi R Mdkhali | DeepSeek V4.1 Flash (OpenCode) | Writing slot-availability logic (opening hours, cycle length, existing bookings, maintenance and announcement blocks) and the shared date, countdown and formatting helpers | `src/lib/slots.js`, `src/lib/time.js` |
| C04 | Mazen Hadi R Mdkhali | DeepSeek V4.1 Flash (OpenCode) | Implementing the booking/reschedule modal (day switch, taken slots with reasons, inline "slot just taken" error) and the cancel/reschedule flow on My Bookings | `src/components/BookingModal.jsx`, `src/pages/student/MyBookings.jsx` |
| C05 | Mazen Hadi R Mdkhali | DeepSeek V4.1 Flash (OpenCode) | Building the student machine board: type and status filters, announcement banner, queue side panel, machine-details modal and the flag-unattended confirmation | `src/pages/student/MachineBoard.jsx` |
| C06 | Mazen Hadi R Mdkhali | DeepSeek V4.1 Flash (OpenCode) | Scaffolding the router with role guards and redirects for the student, staff and admin areas; adding the live clock and staff building-scope hooks | `src/App.jsx`, `src/main.jsx`, `src/hooks/useNow.js`, `src/hooks/useStaffBuilding.js` |
| C07 | Mazen Hadi R Mdkhali | DeepSeek V4.1 Flash (OpenCode) | Debugging frozen countdowns and time-based states, and adding the Demo shortcuts used to reach cycle-finished, expired claim, expired check-in and slot-conflict states | `src/store/AppStore.jsx`, `src/hooks/useNow.js`, `src/pages/student/MyBookings.jsx` |
| C08 | Hassan Almarhoon | Claude (Sonnet 5.5) | Troubleshooting a `react-router-dom` dependency error; Claude advised installing the package separately and gave troubleshooting steps | `package.json` |
| C09 | Hassan Almarhoon | Claude (Sonnet 5.5) | Generating an inline SVG icon set (`ICONS` object) for the existing `Icon` component, based on the project's list of icon names | `src/components/Icons.jsx` |
| C10 | Hassan Almarhoon | Claude (Sonnet 5.5) | Preparing the project stylesheet from a supplied reference file, matching it as closely as possible | `src/styles.css` |
| C11 | Usman Mir | OpenAI Codex (GPT-6) | Implementing the staff workspace and integration fixes against the wireframes | `src/components/MaintenanceModal.jsx`, `src/pages/staff/*`, `src/App.jsx`, `src/store/AppStore.jsx`, `AI_USAGE.md` |


## Phase 5 – Back-End

| ID  | Member | Tool (model) | Purpose | Files affected |
|-----|--------|--------------|---------|----------------|
| C01 | Mohamed Bukannan | Claude (Opus 5.5) | Checking the Phase 5 and 6 requirements against the course repository; drafting first versions of the notification service, the fault-report, statistics, inventory and demo controllers, the API tests, the endpoint reference, the Postman collection and smoke test, both READMEs and the Docker files, which I then rewrote; drafting this section and my AI declaration | `Backend Server/src/services/notificationService.js`, `Backend Server/src/controllers/{reports,stats,inventory}Controller.js`, `Backend Server/tests/api.test.js`, `Backend Server/docs/*`, `Backend Server/README.md`, `Backend Server/.dockerignore`, `README.md`, `AI_USAGE.md` |
| C02 | Mazen Mdkhali | DeepSeek V4.1 Flash (OpenCode) |Generate the Phase 5 Express/MongoDB backend and connect the Phase 4 front end to it. | Backend code (src/), seed data, README/Postman/Dockerfile, tests (tests/), Phase 4 API client and store.
| C03 | Hassan Almarhoon | Claude (Sonnet 5.5) | Asked how to update the Phase 4 authorization pages (sign-in, sign-up, password reset) and the student pages (report a problem, check-in, notification settings, queue) to work with the new back end; got a list of the changes needed and example code. | SignIn.jsx, SignUp.jsx, ResetPassword.jsx, ReportProblem.jsx, CheckIn.jsx, Settings.jsx, QueuePage.jsx; shared API client and store. |
| C04 | Khuram Mir | ChatGPT (GPT-6.2 Sol) |  Implement and review staff operations and front-end integration.  | Maintenance, announcements, flags, statistics, activity, staff UI and API documentation. |

## Phase 6 – Deployment

No AI used: Mohamed Bukannan, Mazen Mdkhali, Hassan Almarhoon, Khuram Mir
