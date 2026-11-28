---
trigger: model_decision
description: Apply when modifying package.json scripts, CI workflows, Docker config, ESLint/Prettier config, or adding new API endpoints, models, or seeders.
---

# Tooling, CI/CD, and Feature Checklists

## Tooling and CI Alignment
- Target Node.js `20.19.0` (`.nvmrc`, `engines.node >= 20.19.0`, and CI `node-version: 20.19`).
- Keep `.github/workflows/backend-ci.yml` and `.github/workflows/frontend-ci.yml` aligned with `backend/package.json` (`lint`, `db:migrate`, `db:seed`, `test`) and `frontend/package.json` (`lint`, `build`). Note: `backend` `test` is currently a no-op placeholder and `frontend` currently has no `test` script in `frontend/package.json`; do not claim tests ran unless meaningful tests actually executed.
- Maintain lockfile consistency (`npm ci` in CI) and Prettier/ESLint compatibility (`backend/.prettierrc`, `backend/eslint.config.js`, `frontend/eslint.config.js`).

## New Backend Endpoint / Model Checklist
1. **Route**: add route in `backend/src/routes/` and mount under `/api/v1/*` in `backend/src/app.js`.
2. **Validator**: add Joi schema in `backend/src/validators/`.
3. **Controller**: use `asyncHandler`, validate first, call service, return `ApiResponse`, throw `ApiError` on expected failures.
4. **Service**: implement logic + Sequelize queries, structured `logger` calls, non-blocking `createLog(...)` for audit events, and `handleServerError` for unexpected errors.
5. **Model / Migration / Seeder**: follow `Model.init` + `associate`, register in `backend/src/models/index.js`, add `.cjs` migration with FK/filter indexes, and keep `.cjs` seeders idempotent.
