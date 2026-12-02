# SpendGuard Development Log

This log records architectural decisions, milestone progress, and issues encountered and resolved during the construction of SpendGuard.

---

## 1. Architecture & Provisioning Decisions

1. **Database & Schema Design (Cloud SQL PostgreSQL + Drizzle ORM)**
   - Provisioned Cloud SQL PostgreSQL instance (`ai-studio-37084dee`, region `europe-west3`).
   - Designed 22 normalized relational tables in `src/db/schema.ts` using `numeric(14,2)` for all monetary fields to avoid floating-point rounding drift.
   - Configured Drizzle (`src/db/drizzle.config.ts`) and `pg.Pool` (`src/db/index.ts`) using `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME`.
   - Pushed and verified all 22 tables in the `public` schema via `information_schema.columns`.

2. **Authentication & Security Model (Firebase Auth + Server Middleware)**
   - Provisioned Firebase OAuth for Google Sign-In and added `firebase` + `firebase-admin` SDKs.
   - Kept Firebase ID tokens strictly in React memory (`AuthContext` `useRef`) rather than `localStorage`.
   - Implemented `requireAuth` (`src/middleware/auth.ts`) to verify Bearer tokens on all `/api/*` endpoints and lazily provision/map `profiles` + `user_preferences` rows.

3. **Hybrid AI Architecture (`src/server/finance-engine.ts` + `src/server/ai.ts`)**
   - Separated deterministic financial calculations (Safe-to-Spend, allocation proposals, 5-year forecast math, Financial Health Score) from Gemini (`gemini-4-hydrogen`) reasoning enhancement and Q&A.
   - Added strict schema validation and deterministic fallback so the platform remains reliable even if `GEMINI_API_KEY` is absent or an AI call fails.

4. **Frontend Experience (18 Views)**
   - Implemented clean light fintech aesthetic (`#F7F9FC` canvas, `#172B4D` navy, `#2563EB` blue, `#20BBD6` cyan, `Plus Jakarta Sans` + `JetBrains Mono` with `tabular-nums`).
   - Built modular pages across `src/pages/` covering Login/Register/Reset, 5-Step Onboarding (with explicit Sample Demo Data loader), Dashboard, My Banking, Transactions, Income Management, AI Money Manager, Custom Budget, Budget Comparison, Savings Simulator + What-If sandbox, Savings Goals, Subscriptions, Bills & Debts, Ask SpendGuard, Financial Reports, Spending Calendar, and Settings & Profile.
   - Wired root `src/App.tsx` with Quick Add Transaction and Quick Deposit Salary/Bonus modals.

---

## 2. Issues Encountered & Resolved

- **Dev server pre-warming failure (`dev server process died`)**:
  - *Cause*: `package.json` `"dev"` script pointed to `tsx server.ts` before `server.ts`, `src/server/db-helpers.ts`, `src/server/routes.ts`, and `src/App.tsx` had been created.
  - *Resolution*: Completed all backend modules (`db-helpers.ts`, `routes.ts`, `server.ts`) and root `src/App.tsx`, followed by full compilation, lint, and runtime verification.
