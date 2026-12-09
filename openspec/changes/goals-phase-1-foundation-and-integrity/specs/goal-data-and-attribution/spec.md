# Spec Delta

## Purpose

Defines the persisted Goal data model extensions, dedicated 1:1 savings-category attribution and ownership rules, atomic goal-and-category creation, category-deletion safeguards, and safe non-destructive detection of legacy shared-category records.

## ADDED Requirements

### Requirement: Goal records persist priority, optional monthly savings plan, and allowlisted icon identifier
Each goal record SHALL support `priority` (`high`, `medium`, or `low`, defaulting to `medium`), an optional `monthly_plan_minor` integer in the goal's `target_currency` minor units (`>= 0` or `null`, defaulting to `null`), and an optional allowlisted `icon_key` (`null` or an approved Lucide icon key, defaulting to `null`), without storing arbitrary presentation colors or cached progress totals.

#### Scenario: Creating a goal without new fields applies backward-compatible defaults
- **WHEN** a client creates a goal supplying only legacy required fields (`name`, `target_amount_minor`, `target_currency`, `start_date`)
- **THEN** the goal is persisted with `priority = "medium"`, `monthly_plan_minor = null`, `icon_key = null`, and `status = "active"`

#### Scenario: Existing goals remain valid after schema migration
- **WHEN** existing goals created prior to the schema migration are queried after migration
- **THEN** every existing goal preserves its original `public_id`, `name`, `target_amount_minor`, `target_currency`, `category_id`, `start_date`, `end_date`, and `status` and defaults cleanly to `priority = "medium"`, `monthly_plan_minor = null`, and `icon_key = null`

#### Scenario: Invalid priority, negative monthly plan, or unapproved icon key is rejected
- **WHEN** a client submits `priority = "urgent"`, `monthly_plan_minor = -100`, or an `icon_key` outside the approved allowlist on create or update
- **THEN** the API rejects the request with HTTP `400` and makes no database changes

### Requirement: Lifecycle status remains limited to active and archived
Persisted goal `status` SHALL remain restricted to `active` and `archived`, while progress-derived states (`completed`, `on_track`, `needs_attention`, `not_started`) are computed dynamically rather than persisted.

#### Scenario: Archiving and restoring a goal preserves history without altering balances or transactions
- **WHEN** an active goal is archived via delete or patch and later restored to `active`
- **THEN** its `status` transitions between `archived` and `active` without modifying any linked transactions, category ownership, or account balances

### Requirement: Each goal owns a dedicated user-owned savings category (1:1 attribution)
Every goal SHALL be attributed via a dedicated user-owned `savings` category (`type = "savings"`, `is_system = false`, owned by the goal's user) that cannot be shared with any other active or archived goal.

#### Scenario: Creating a goal without category_id atomically provisions a unique savings category
- **WHEN** a user creates a goal without specifying `category_id`, even if another active or archived goal has the same or similar name
- **THEN** the system creates a distinct user-owned `savings` category and the goal in a single atomic database transaction without reusing any existing goal's category

#### Scenario: Failed goal creation does not leave an orphaned category
- **WHEN** goal creation fails after category provisioning (for example due to invalid currency, constraint failure, or unexpected error)
- **THEN** the database transaction rolls back completely and no orphaned `savings` category remains persisted

#### Scenario: Linking an existing eligible unlinked user savings category succeeds
- **WHEN** a user creates a goal with a `category_id` belonging to that user (`user_id = current user`, `is_system = false`, `type = "savings"`, `is_active = true`) that is not referenced by any other active or archived goal
- **THEN** the goal links to that category and preserves any eligible existing savings transactions in that category according to the goal's `start_date`

#### Scenario: System categories, inactive categories, foreign categories, and already-linked categories are rejected
- **WHEN** a user attempts to create a goal with a system category (`user_id = null`), an inactive category (`is_active = false`), a non-savings category, another user's category, or a category already linked to another active or archived goal
- **THEN** goal creation is rejected (`400` for invalid/system/inactive/wrong-type category, `409` for already-linked category) without modifying existing goals or transactions

#### Scenario: Concurrent goal creations cannot bind two goals to the same category
- **WHEN** two concurrent goal-creation requests attempt to bind to the same `category_id` or generate a category for identical goal names
- **THEN** at most one goal binds to any single `category_id`, and auto-created goals receive distinct categories rather than failing or sharing attribution

### Requirement: Linked goal categories cannot be deleted while referenced
Users SHALL be blocked from deleting a category that is referenced by any active or archived goal or by any transaction (including soft-deleted transactions).

#### Scenario: Deleting a goal-linked category returns a conflict error
- **WHEN** a user requests deletion of a category currently linked to an active or archived goal
- **THEN** the request fails with HTTP `409` instructing the user to deactivate the category instead, leaving the goal and its historical progress intact

### Requirement: Legacy ambiguous attribution is detected and surfaced without rewriting history
If legacy records created prior to uniqueness enforcement share a `category_id` across multiple goals or reference a system/null category, the system SHALL NOT silently reassign transactions, split amounts, or alter balances, and SHALL expose an explicit non-silent attribution warning on affected goal responses.

#### Scenario: Legacy shared-category goals retain read access with explicit attribution warning
- **WHEN** two legacy goals created before uniqueness enforcement reference the same `category_id`
- **THEN** reading either goal returns `attribution_warning` identifying shared-category attribution ambiguity rather than fabricating ownership or rewriting transactions
