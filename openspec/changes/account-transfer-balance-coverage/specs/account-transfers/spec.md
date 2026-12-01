# Spec Delta

## Purpose

Defines the observable account balance, validation, atomicity, deletion, reconciliation, and summary reporting behavior for PocketPal savings transfers and allocations so automated regression tests can verify combined account balance preservation without modifying existing financial logic.

## ADDED Requirements

### Requirement: Internal account transfers preserve combined user account balance

When an internal transfer is created between two distinct active user accounts using the same currency, the system SHALL debit the source account and credit the destination account by the exact same minor-unit amount within a single atomic transaction, leaving the combined balance across all user accounts unchanged.

#### Scenario: Single internal transfer moves funds without changing combined balance
- **WHEN** a user with Account A (`balance_minor = 50000`, `USD`) and Account B (`balance_minor = 10000`, `USD`) creates a savings transfer of `15000` from Account A to Account B
- **THEN** Account A's balance becomes `35000`, Account B's balance becomes `25000`, two linked transfer records (primary and mirror) are persisted, and the combined balance `A + B` remains `60000`

#### Scenario: Sequential multi-account transfers preserve combined balance across hops
- **WHEN** a user executes sequential internal transfers from Account A to Account B (`15000`), Account B to Account C (`8000`), and Account C to Account A (`3000`)
- **THEN** the combined balance across Accounts A, B, and C after every step equals the initial combined balance

### Requirement: External transfers and allocate savings preserve expected combined-balance semantics

The system SHALL distinguish internal transfers (`0` net combined delta), external transfers (`-amount` net combined delta), and allocate-mode savings (`0` account balance delta).

#### Scenario: Allocate-mode savings leaves account and combined balances unchanged
- **WHEN** a user creates a savings transaction in `allocate` mode for `10000` against Account A
- **THEN** Account A's balance and the combined balance across all user accounts remain unchanged

#### Scenario: External transfer reduces source and combined balance by the transfer amount
- **WHEN** a user creates a savings transfer of `10000` from Account A with no destination account
- **THEN** Account A's balance and the combined balance across all user accounts decrease by `10000`

### Requirement: Transfer validation rejects invalid accounts, currencies, and ownership

The system SHALL reject transfer creation before mutating any account balance when source and destination accounts are identical, inactive, owned by another user, or denominated in different currencies, or when an invalid category/amortization combination is supplied.

#### Scenario: Cross-currency or inactive account transfer is rejected without balance mutation
- **WHEN** a user attempts an internal transfer to an inactive destination account or to an account with a different currency code
- **THEN** the request fails with a `400` validation error and neither account's balance changes

#### Scenario: Self-transfer or cross-user destination account is rejected
- **WHEN** a user attempts a transfer with `destination_account_id` equal to `account_id` or belonging to a different user
- **THEN** the request fails (`400` for self-transfer, `404` for non-owned destination) and no balances or transactions are modified

### Requirement: Transfer deletion reverses both legs atomically from either leg

Deleting an internal transfer via either its primary transaction or its mirror transaction SHALL soft-delete both linked legs and reverse both account balance deltas atomically, restoring the pre-transfer individual and combined balances.

#### Scenario: Deleting via the mirror leg restores both source and destination balances
- **WHEN** a user deletes an internal transfer by specifying the mirror transaction ID
- **THEN** both the primary and mirror legs are soft-deleted, the source account is credited `+amount_minor`, the destination account is debited `-amount_minor`, and the combined balance remains unchanged

### Requirement: Failures mid-transfer leave balances unchanged

If an error occurs during linked record creation, balance updates, or linked deletion inside the database transaction boundary, no partial balance change SHALL persist.

#### Scenario: Failure while creating or deleting the mirror leg rolls back primary balance changes
- **WHEN** an internal error occurs after updating the source account but before completing the destination account update or mirror leg persistence/deletion
- **THEN** the database transaction rolls back and the combined and individual account balances reflect no partial mutation

### Requirement: Balance reconciliation and summary totals remain consistent with transfer pairs

Full-ledger balance reconciliation SHALL reproduce each account's balance from its opening balance and non-deleted transaction legs without altering valid combined balances, and transaction/budget summaries SHALL exclude mirror legs from `savings_minor` totals.

#### Scenario: Reconciliation after mixed transfers and allocations yields zero combined drift
- **WHEN** balance reconciliation runs across all user accounts after valid internal transfers, external transfers, and allocate savings
- **THEN** each account's recomputed balance matches its stored balance (`adjusted: false`) and the combined balance equals initial opening balances minus external transfers

#### Scenario: Summary totals do not double-count internal transfers
- **WHEN** transaction or budget summaries aggregate a period containing an internal transfer pair of `15000`
- **THEN** `savings_minor` counts only the primary leg (`15000`) while account balances reflect both legs (`-15000` and `+15000`)

### Requirement: Mirror transfer records cannot be edited directly

Direct edits to a mirror transfer record SHALL be rejected with a `400` error without altering any account balance.

#### Scenario: Direct update on a mirror leg is rejected
- **WHEN** a user attempts to update any field on a transaction tagged as a transfer mirror leg
- **THEN** the request is rejected with status `400` and account balances remain unchanged
