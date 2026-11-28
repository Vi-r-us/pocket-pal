---
trigger: glob
globs: "**/backend/src/**/*.js"
---

# Backend: Security, Auth, and Logging

## Auth, Cookies, and Identifiers
- `verifyJWT` (`backend/src/middlewares/auth.middleware.js`) attaches `req.user`. Use `req.user.user_id` internally and prefer `public_id` in external URLs and API responses instead of internal numeric IDs.
- Keep JWTs in `httpOnly: true` cookies; enable `secure: true` behind HTTPS (production) and set `sameSite` intentionally (e.g., `Lax` unless strict cross-site rules apply).
- Validate and sanitize file uploads (size limits + MIME checks in `multer.middleware.js`).

## Application and Error Logging (`pino`)
- Use the shared `pino` logger (`backend/src/utils/logger.js`) or request-scoped `req.log` (with `req.requestId` / `req.id` from `requestLogger.js`).
- Log structured context on service entry points, key branches (conflicts/not found), and unexpected errors (`{ err, requestId, method, path, user }`).
- Let the global error handler in `backend/src/app.js` send error responses; never return stack traces to clients in production.
- Never log or return secrets (passwords, access/refresh tokens, Cloudinary secrets, `.env` values); redact sensitive keys when logging payloads.

## Audit Logs (`logs` table)
- Record business/audit events via `createLog(...)` (`backend/src/services/log.service.js`).
- Keep audit logging non-blocking (`try/catch` with `void createLog(...)`) so log failures never break primary user flows.
- Use consistent fields: `log_type` (`audit | change | error | system`), `action`, `entity`, `entity_id` (prefer `public_id`), and compact `details` (truncate large blobs).
