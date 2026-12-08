# Spec Delta

## Purpose

Defines the backward-compatible `/api/v1/goals` HTTP contract, strict Joi input validation, per-user authentication and cross-user isolation, non-sensitive structured logging, and query-efficiency expectations.

## ADDED Requirements

### Requirement: Existing authenticated Goals endpoints remain backward-compatible
The backend SHALL preserve `GET /api/v1/goals`, `POST /api/v1/goals`, `GET /api/v1/goals/:id`, `PATCH /api/v1/goals/:id`, and `DELETE /api/v1/goals/:id` behind JWT authentication, returning standard `ApiResponse` / `ApiError` envelopes and UUID `public_id` identifiers without changing any unrelated endpoints.

#### Scenario: Existing goal fields remain present alongside additive Phase 1 fields
- **WHEN** an authenticated client fetches `GET /api/v1/goals` or `GET /api/v1/goals/:id`
- **THEN** the response keeps all existing top-level fields (`public_id`, `name`, `target_amount_minor`, `target_currency`, `category_id`, `category`, `start_date`, `end_date`, `status`, `progress_minor`, `created_at`, `updated_at`, and `contributing_transactions` on detail) while adding `priority`, `monthly_plan_minor`, `icon_key`, derived health/planning fields, funding breakdown, and `attribution_warning`

### Requirement: Create and update payloads enforce strict validation on amounts, dates, and extensions
Goal create and update validators SHALL reject invalid UUID `:id` params, `target_amount_minor <= 0`, non-integer or oversized monetary values, invalid `YYYY-MM-DD` date strings, `end_date <= start_date` (including when updating `end_date` against a goal's persisted `start_date`), invalid `priority`, negative `monthly_plan_minor`, and unapproved `icon_key` values with HTTP `400`.

#### Scenario: Updating end_date on or before persisted start_date is rejected
- **WHEN** a user calls `PATCH /api/v1/goals/:id` with an `end_date` on or before the goal's persisted `start_date`
- **THEN** the API rejects the update with HTTP `400`

#### Scenario: Zero or non-integer target_amount_minor is rejected
- **WHEN** a user calls `POST /api/v1/goals` or `PATCH /api/v1/goals/:id` with `target_amount_minor = 0`, `-500`, or `12.5`
- **THEN** the API rejects the request with HTTP `400`

### Requirement: Per-user ownership and isolation are strictly enforced across goals, categories, and transactions
All Goals endpoints SHALL require a valid authenticated user and SHALL scope every goal lookup, category validation, and contributing-transaction query strictly to `req.user.user_id`.

#### Scenario: Cross-user access, update, archive, or foreign-category linkage is denied
- **WHEN** User B attempts to `GET`, `PATCH`, or `DELETE` User A's goal `public_id`, or attempts to create a goal referencing User A's `category_id`
- **THEN** the API returns HTTP `404` (for User A's goal) or HTTP `400` (for foreign category) and exposes zero details of User A's goals, categories, accounts, or transactions

### Requirement: Goal service logging omits unnecessary sensitive payloads
Goal create, update, read, and delete logs SHALL record only non-sensitive operational identifiers and field names without logging raw request bodies, credentials, or tokens.

#### Scenario: Creating or updating a goal logs safe metadata only
- **WHEN** `createGoal` or `updateGoal` executes
- **THEN** application logs and audit log rows exclude raw request payload objects, tokens, and user secrets
