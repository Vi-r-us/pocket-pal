---
name: pocketpal-backend
description: Implements and modifies PocketPal Express 5 API endpoints, Joi validators, Sequelize models, PostgreSQL migrations, and service-layer logic in backend/. Use when building or debugging backend routes, controllers, services, auth middleware, database schemas, or seeders.
---

# PocketPal Backend

## Step 1: Inspect the existing slice

Read the relevant files for the target domain before editing:
- Entry and app wiring: `backend/src/index.js`, `backend/src/app.js`, `backend/src/constants/constants.js`
- Route and middleware: `backend/src/routes/*.routes.js`, `backend/src/middlewares/` (`auth.middleware.js`, `asyncHandler.js`, `multer.middleware.js`, `requestLogger.js`)
- Validation and controller: `backend/src/validators/*.validation.js`, `backend/src/controllers/*.controller.js`
- Service and helpers: `backend/src/services/*.service.js`, `backend/src/utils/` (`ApiResponse.js`, `ApiError.js`, `handleServerError.js`, `sanitize.js`, `logger.js`, `accountBalance.js`, `savingsTransaction.js`, `amortizationTransaction.js`)
- Models, migrations, and seeders: `backend/src/models/index.js`, `backend/src/models/*.model.js`, `backend/src/migrations/*.cjs`, `backend/src/seeders/*.cjs`

## Step 2: Implement along the backend request pipeline

1. **Routes (`backend/src/routes/*.routes.js`)**:
   - Keep routers thin (HTTP method, path, auth/upload middleware, controller).
   - Use `router.route("/...")` for shared paths, attach `verifyJWT` for authenticated endpoints, use `upload.none()` or `upload.single("file")` from `multer.middleware.js` when multipart/form handling is needed, and mount under `/api/v1/*` in `backend/src/app.js`.
2. **Validators (`backend/src/validators/*.validation.js`)**:
   - Define Joi schemas and export helper functions (e.g., `validateCreateX`, `validateUpdateX`) using `{ abortEarly: false }`.
3. **Controllers (`backend/src/controllers/*.controller.js`)**:
   - Wrap handlers with `asyncHandler`.
   - Validate `req.query`, `req.params`, or `req.body` with Joi before calling services; join `error.details` and throw `new ApiError(400, "Validation error: ...")` on failure.
   - Scope user data using `req.user.user_id` and return `res.status(code).json(new ApiResponse(code, data, message))`.
4. **Services (`backend/src/services/*.service.js`)**:
   - Keep Express `req`/`res` out of services; return plain objects or Sequelize instances.
   - Normalize strings with `backend/src/utils/sanitize.js` (`trim()`, lowercase emails, `capitalizeTitleCase()` for titles).
   - Wrap multi-table mutations in `sequelize.transaction(...)`.
   - Throw `ApiError` for expected failures (400/403/404/409) and wrap unknown errors with `handleServerError(err, message, status)`.
   - Log with `logger` (`backend/src/utils/logger.js`) and record business/audit events via non-blocking `void createLog(...)` (`backend/src/services/log.service.js`) inside `try/catch`. Never log secrets, passwords, tokens, or `.env` values.

## Step 3: Models, migrations, and seeders

- Define models via `class Name extends Model {}`, `Name.init(..., { underscored: true, tableName: "..." })`, and `Name.associate = (models) => { ... }`; register and associate them in `backend/src/models/index.js`.
- Use `snake_case` attributes/columns and preserve existing `as` aliases.
- Put schema changes in CommonJS migrations (`backend/src/migrations/*.cjs`) per `backend/.sequelizerc` and `backend/src/config/env.config.cjs`, adding indexes for foreign keys and frequent filters.
- Keep `backend/src/seeders/*.cjs` idempotent and safe in `down()`.
- Format `backend/` code according to `backend/.prettierrc` (`semi: true`, `singleQuote: false`, `printWidth: 120`, `trailingComma: "es5"`).

## Step 4: Verify

1. From `backend/`, run:
   - `npm run lint` (`eslint src --max-warnings 0`)
2. If migrations or seeders changed (against local/test Postgres only, never production):
   - `npm run db:migrate`
   - `npm run db:seed`
3. Exercise affected endpoints or `/api/v1/health` (`healthCheckDB`) against a local dev/test database when runtime verification is needed. Note that `npm test` in `backend/package.json` is currently a placeholder (`node -e "process.exit(0)"`) and does not replace real integration checks.
