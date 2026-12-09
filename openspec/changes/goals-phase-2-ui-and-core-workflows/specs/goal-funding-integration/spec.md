# Spec Delta

## Purpose
Defines how adding savings to a goal reuses PocketPal's existing transaction creation workflow (`POST /api/v1/transactions`), enforces attribution/category integrity guards before submission, and keeps cached Goals, Transactions, Accounts, and Budgets views synchronized.

## ADDED Requirements

### Requirement: Add Savings reuses PocketPal's verified transaction creation pipeline with goal context
Invoking "Add savings" from a goal card, list row, Goal Detail drawer, or workspace toolbar SHALL open PocketPal's two-stage transaction modal preconfigured for that goal (`type = "savings"`, the goal's linked `category_id` preselected, and default `savings_mode = "allocate"`) and persist contributions exclusively through `POST /api/v1/transactions`.

#### Scenario: Funding an active goal via Allocate or Transfer through the reused transaction modal
- **WHEN** the user activates "Add savings" on an active goal that has a linked active savings category
- **THEN** the transaction modal opens in `create` mode showing the goal name, `target_currency`, and remaining minor amount, preselects `type = "savings"` and that goal's category, supports `allocate` vs `transfer` (internal same-currency or external), validates and reviews details in two stages, and posts via `POST /api/v1/transactions`

#### Scenario: User selects a transaction date earlier than the goal's start date
- **WHEN** the user opens "Add savings" for a goal whose `start_date` is later than a chosen entry date
- **THEN** the modal displays a clear non-blocking informational notice reminding the user that contributions dated before the goal's `start_date` will post to the ledger but will not count toward that goal's progress

### Requirement: Goals without an active linked savings category prevent invalid Add Savings attempts
The Goals UI SHALL prevent initiating unattributable savings contributions when a goal has no linked category (`category_id === null`), references a deactivated category (`category.is_active === false`), or is `archived`.

#### Scenario: Legacy goal missing a category or having a deactivated category
- **WHEN** an active goal has `category_id === null` or `category.is_active === false`
- **THEN** "Add savings" is disabled on that goal's card/row and detail drawer with accessible helper text explaining that a linked active savings category is required before attributing new savings (directing users with deactivated categories to Settings -> Categories or Transactions as appropriate)

#### Scenario: Archived goal cannot receive direct Add Savings shortcut
- **WHEN** viewing an archived goal (`status === "archived"`)
- **THEN** the UI hides or disables direct "Add savings" triggers and encourages restoring the goal first before tracking new contributions

### Requirement: Completed savings and goal mutations synchronize all affected frontend query caches
Every successful goal creation, update, monthly-plan edit, archive, restore, or Add Savings transaction from `/goals` SHALL invalidate and refresh all affected financial views and user feedback notifications.

#### Scenario: Savings transaction completes from the Goals workspace
- **WHEN** "Add savings" completes `POST /api/v1/transactions`
- **THEN** the Goals workspace immediately invalidates goal list queries, the active goal detail query, transaction list and summary queries, account queries, and budget queries so progress bars, remaining amounts, account balances, and Activity feeds reflect the committed ledger state without manual page reload
