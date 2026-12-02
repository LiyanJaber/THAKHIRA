# THAKHIRA (ذخيرة) — Smart Personal Finance & Simulated Digital Banking

THAKHIRA (ذخيرة) is a full-stack bilingual (English & Arabic with full RTL support) personal financial management and simulated digital banking platform built to help individuals decide where their money goes before spending it. It pairs a persistent PostgreSQL ledger and simulated bank accounts with intelligent salary/bonus allocation proposals, AI vs. custom budget planning, Safe-to-Spend analytics, multi-year savings forecasting, and a grounded conversational financial assistant.

> **Important Disclosure**: All banking accounts, virtual debit cards, and transfers inside THAKHIRA (ذخيرة) operate in a simulated digital banking environment for personal financial planning. THAKHIRA does not connect to live bank rails, payment networks, or payroll APIs, and never collects real PANs, CVVs, or banking PINs.

---

## Key Features

- **Bilingual English & Arabic (RTL) + Light/Dark/System Themes**:
  - Instant header language switcher (`English` / `العربية`) with full RTL layout mirroring (`dir="rtl"`) and persisted user preference without altering financial numbers or currency.
  - Consistent header Light/Dark mode toggle plus System theme preference in Settings.
- **Authentication & Onboarding**:
  - Firebase Authentication supporting Google Sign-In and Email/Password login, registration, and password reset.
  - Guided 5-step onboarding wizard (Preferences, Income, Fixed Obligations, Financial Goals, Starting Balances/Debts) plus an optional one-click **Explore with Sample Demo Data** action.
- **Simulated Digital Banking (`Accounts & Cards`)**:
  - Dedicated simulated accounts (`Main Everyday Account`, `Savings Vault`, `Emergency Reserve`) with real-time PostgreSQL-backed balances.
  - Virtual debit card controls including instant freeze/unfreeze and configurable daily & monthly spending limits enforced during card transactions.
  - Internal transfers between accounts and simulated external transfers with idempotency keys and atomic balance updates.
- **Smart Guidance (`Paycheck & Bonus Allocation`)**:
  - Recording a salary, bonus, commission, or freelance deposit automatically generates a transparent allocation proposal protecting upcoming bills, debt installments, emergency reserve targets, goal pots, and flexible spending.
  - Users can **Approve & Move Money**, customize amounts, or **Skip** proposals—nothing moves until explicitly confirmed.
- **Hybrid AI & Custom Budgeting**:
  - **AI Suggested Budget**: Deterministic financial engine combined with Gemini AI reasoning to recommend spending limits across categories.
  - **Custom Budget Planner**: User-controlled category caps, weekly/monthly cadence, and savings target calculator.
  - **Budget Comparison**: Side-by-side comparison of AI vs. Custom plans with one-click activation or **Blended Plan** creation.
- **Safe-to-Spend & Smart Alerts**:
  - Computes real-time daily and weekly discretionary spending allowance after subtracting unpaid bills, monthly debt installments, goal commitments, and minimum balance buffer.
  - Generates smart alerts for budget thresholds (80% warning / 100% critical), upcoming due bills, expensive subscriptions, and low balance protection.
- **What-If Planner & Monthly Reports**:
  - Compares 3-month, 6-month, 1-year, 3-year, and 5-year savings trajectories under Current Habits vs. Smart Plan.
  - Interactive What-If sliders (income changes, rent/expense deltas, one-time bonuses, extra savings %) that run read-only simulations without altering real ledger balances, with optional saved scenario snapshots.
- **Savings Goals, Subscriptions, Bills & Installments**:
  - Create savings goals with target dates, deposit/withdraw funds atomically, and track progress.
  - Track recurring subscriptions (normalized to monthly & annual cost), flag high-cost memberships, pay upcoming bills directly into the ledger, and log installment debt repayments.
- **Ask THAKHIRA (اسأل ذخيرة), Financial Reports & Spending Calendar**:
  - Conversational AI assistant strictly grounded in the signed-in user's real PostgreSQL snapshot and transaction history, responding in the user's active language.
  - Month-over-month category comparison reports, transparent **Financial Health Score** (0–100 with weighted factor breakdown), and monthly **Payment Calendar**.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide React, Recharts (`Plus Jakarta Sans`, `IBM Plex Sans Arabic`, & `JetBrains Mono`)
- **Backend**: Node.js (v22+), Express, Zod validation, server-side rate limiting
- **Database**: Cloud SQL (PostgreSQL) with Drizzle ORM (`numeric(14,2)` precision for all monetary values)
- **Authentication**: Firebase Authentication (`firebase` client SDK + `firebase-admin` ID token verification)
- **AI**: Google Gemini API via `@google/genai` using hybrid deterministic-first + validated JSON / grounded Q&A workflows

---

## Environment Variables

Configure runtime variables in your deployment/hosting environment (never commit secrets):

- `GEMINI_API_KEY`: Server-side Gemini API key (configured via AI Studio Secrets). If omitted, THAKHIRA automatically falls back to its deterministic financial engine without crashing.
- `APP_URL`: Hosted application URL.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: Cloud SQL PostgreSQL connection credentials injected by the runtime environment.

---

## Security Practices

- **Server-side token verification**: Firebase ID tokens are held in memory in `AuthContext` (never written to `localStorage`) and verified on every API call via `firebase-admin`.
- **Ownership & input validation**: All requests are validated with Zod schemas and scoped to the authenticated user's `profileId`.
- **Financial safety**: Card numbers (full PAN), CVVs, and banking PINs are never collected or stored; only masked last-4 digits and display labels exist for the simulated card.
- **No exposed secrets**: Gemini API calls run exclusively on the server (`src/server/ai.ts`).
