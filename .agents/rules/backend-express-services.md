---
trigger: glob
globs: "**/backend/src/app.js, **/backend/src/routes/**/*.js, **/backend/src/controllers/**/*.js, **/backend/src/services/**/*.js, **/backend/src/validators/**/*.js, **/backend/src/middlewares/**/*.js, **/backend/src/utils/**/*.js"
---

# Backend: Express, Services, and Validation

## Module System and Formatting
- `backend/` uses ES Modules (`"type": "module"`). Use `import`/`export`.
- Follow `backend/.prettierrc` (`printWidth: 120`, `tabWidth: 2`, `semi: true`, `singleQuote: false`, `trailingComma: "es5"`). Do not mix frontend no-semicolon style into `backend/`.

## Layering (Respect `AGENTS.md` Separation)
- **Routes (`backend/src/routes/*.routes.js`)**: thin Express routers only (HTTP method, path, middleware, controller). Prefer `router.route("/path").get(...).post(...)` for shared paths; mount under `/api/v1/*` in `backend/src/app.js`.
- **Controllers (`backend/src/controllers/*.controller.js`)**: wrap handlers with `asyncHandler`; validate inputs before calling services; call service functions (avoid direct Sequelize calls in controllers); return `res.status(X).json(new ApiResponse(X, data, message))`; throw `ApiError` for client/permission failures.
- **Services (`backend/src/services/*.service.js`)**: contain business logic and Sequelize queries; never depend on Express `req`/`res`; return plain objects or model instances; throw `ApiError` for expected failures and wrap unexpected errors with `handleServerError(err, message, status)`. Never swallow errors by returning `null`/`undefined`. Use `sequelize.transaction(...)` when multi-table writes require atomicity.
- **Middlewares (`backend/src/middlewares/*.js`)**: use `verifyJWT` for authenticated endpoints; throw `ApiError` or pass errors to `next(err)`.

## Validation and Normalization
- Put Joi schemas and helpers (`validateCreateX(data)`) in `backend/src/validators/*.validation.js` using `{ abortEarly: false }`.
- On Joi validation failure, format `error.details` and throw `new ApiError(400, "Validation error: ...")`.
- Normalize strings in services via `backend/src/utils/sanitize.js` (`trim()`, lowercase emails, `capitalizeTitleCase()` for category/group names).

## HTTP and API Compatibility
- Prefer query parameters (`?type=expense`) for `GET` filters; preserve backward compatibility if an existing endpoint reads differently.
- Prefer additive, non-breaking API changes; return JSON errors via the global error handler in `app.js`, never HTML.
