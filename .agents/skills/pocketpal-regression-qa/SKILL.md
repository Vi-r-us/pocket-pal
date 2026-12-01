---
name: pocketpal-regression-qa
description: Plans and executes end-to-end verification, regression checks, and release-readiness audits across PocketPal backend/, frontend/, database migrations, and CI workflows. Use before completing changes, verifying bug fixes, or auditing for regressions.
---

# PocketPal Regression QA

## Step 1: Map the regression surface

1. Identify every changed module and its downstream consumers across:
   - `backend/` (routes, Joi validators, controllers, services, Sequelize models, migrations, seeders, balance/savings/amortization/FX utilities)
   - `frontend/` (routes in `App.tsx`, `AuthGuard`, `AppShell`, pages, `features/`, `lib/api.ts`, `lib/errors/`, Zustand stores, UI components)
   - Config and CI (`backend/package.json`, `frontend/package.json`, `.github/workflows/backend-ci.yml`, `.github/workflows/frontend-ci.yml`, `docker-compose.yml`)
2. If financial calculations, balances, transfers, budgets, goals, amortization, currencies, or `accounting_date` changed, also follow `pocketpal-financial-review`.

## Step 2: Run automated checks

Run verification commands from the respective package directories (Node `20.19.0` per `.nvmrc`):

1. **Backend (`backend/`)**:
   - `npm run lint` (`eslint src --max-warnings 0`)
   - Check Prettier formatting against `backend/.prettierrc` on touched backend files.
   - Against a disposable local/test PostgreSQL database only (e.g., `docker-compose.yml` or `TEST_DATABASE_URL`, never production): run `npm run db:migrate` and `npm run db:seed` when schema, models, or seeders changed.
   - Do **not** treat `backend/` `npm test` as behavioral verification—it is currently a placeholder (`node -e "process.exit(0)"`).
2. **Frontend (`frontend/`)**:
   - `npm run lint` (`eslint .`)
   - `npm run build` (`tsc -b && vite build`)
   - Note that `frontend/package.json` currently has no `test` script even though `.github/workflows/frontend-ci.yml` invokes `npm run test`.
3. **CI alignment**:
   - Confirm any script, environment variable, or migration change remains compatible with `.github/workflows/backend-ci.yml` and `.github/workflows/frontend-ci.yml`.

## Step 3: Verify runtime and integration behavior

Exercise only the scenarios relevant to the change (against local/test data only):
- **Backend API & DB**:
  - Health endpoint (`GET /api/v1/health` returning `200` when Postgres is up and `503` when unreachable)
  - Auth & ownership (`verifyJWT`, cookie handling, `req.user.user_id` isolation across users)
  - Validation & error shape (Joi 400 `ApiError`, consistent `ApiResponse` JSON envelope, no stack traces leaked in production mode)
  - Data integrity (multi-table `sequelize.transaction` rollbacks, `accounting_date` filtering, idempotent `.cjs` seeders)
- **Frontend UI & state**:
  - `api.ts` 401 refresh retry and `lib/errors/normalize.ts` error messages
  - Loading skeletons, empty vs. filtered-empty states, and error retry actions
  - Light/dark theme rendering, `tabular-nums` alignment, keyboard/ARIA behavior, and zero console/network regressions

## Step 4: Report results accurately

Summarize:
1. Exact commands executed and their observed pass/fail output (after the final edit)
2. Verified behavioral and regression scenarios
3. Coverage gaps (including missing automated backend/frontend test suites)
4. Remaining risks or manual product-owner checks required
