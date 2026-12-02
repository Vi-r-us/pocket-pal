# Spec Delta

## Purpose

Defines transactional persistence, payload validation, category ownership and active-status enforcement, financial-record isolation, and fault-tolerant audit logging for monthly budget mutations and reads.

## ADDED Requirements

### Requirement: Monthly budget writes execute atomically inside database transactions
`PUT /api/v1/budgets/month/:yyyyMm` and `DELETE /api/v1/budgets/month/:yyyyMm/category/:categoryId` SHALL perform all period lookups, creations, upserts, and deletions inside a single managed database transaction.

#### Scenario: Partial write failure rolls back the entire monthly budget update
- **WHEN** `PUT /api/v1/budgets/month/202607` validates multiple `categoryBudgets` rows and an invalid category or persistence error occurs during the batch
- **THEN** no `BudgetPeriod` row or partial subset of `Budget` allocations commits for that request

### Requirement: Budget payload validation rejects duplicate categories and invalid amounts
The request validator for `PUT /api/v1/budgets/month/:yyyyMm` SHALL reject duplicate `category_id` entries, empty arrays, negative amounts, and non-integer `amount_minor` values before database mutation.

#### Scenario: Duplicate category_id in categoryBudgets fails validation
- **WHEN** a client sends two items referencing the same `category_id` inside `categoryBudgets`
- **THEN** the endpoint responds with HTTP `400` validation error without touching database rows

#### Scenario: Non-integer or negative amount_minor fails validation
- **WHEN** a client sends `amount_minor: -100` or `amount_minor: 12.5`
- **THEN** the endpoint responds with HTTP `400` validation error

### Requirement: Budget writes enforce category ownership and active-category status
Budget writes SHALL restrict allocations to system/global or authenticated-user-owned active categories (`user_id IS NULL OR user_id = req.user.user_id` and `is_active = true`).

#### Scenario: Another user's private category is rejected
- **WHEN** User A attempts to allocate a budget using User B's custom `category_id`
- **THEN** the write fails with HTTP `404` and commits no budget records

#### Scenario: Inactive category is rejected for budget allocation
- **WHEN** a user submits a disabled category (`is_active = false`) in `PUT /api/v1/budgets/month/:yyyyMm`
- **THEN** the write fails with an explicit validation error (`400`) without creating or updating the budget allocation

### Requirement: Budget mutations preserve historical transactions and account balances
Creating, updating, cloning, copying, or deleting a monthly budget allocation SHALL affect only `budget_periods` and `budgets` rows and SHALL NEVER create, modify, or delete transactions or account balances.

#### Scenario: Deleting a category budget retains historical spending as unbudgeted
- **WHEN** a user deletes an expense category budget in a month containing transactions for that category
- **THEN** the `Budget` row is deleted, existing transactions and account balances remain untouched, and subsequent summary requests classify those transactions under unbudgeted expenses

### Requirement: Non-critical audit logging failures do not break budget operations
Audit log creation for budget reads and mutations SHALL execute safely without causing `GET`, `PUT`, or `DELETE` budget endpoints to fail if the log backend is unavailable.

#### Scenario: Failed log write does not abort budget summary response
- **WHEN** audit logging throws or rejects during `GET /api/v1/budgets/month/:yyyyMm/summary`
- **THEN** the service handles the logging failure internally and returns the computed budget summary with HTTP `200`
