# transactions-bulk-actions Specification

## Purpose

Defines multi-transaction selection scope semantics, the responsive Liquid Glass floating contextual action toolbar, atomic server-authoritative bulk category reassignment and bulk deletion with financial-integrity safeguards, and formula-safe CSV export preserving Phase 4 purchase notes.

## Requirements

### Requirement: Multi-select scope distinguishes explicit IDs, current page, and all-matching queries

The Transactions workspace SHALL explicitly distinguish individual selected record IDs, current-page selection, and server-side all-matching selection across pages of the active query, never misrepresenting a single-page selection as every matching ledger record.

#### Scenario: Toggling the desktop header checkbox selects or deselects only the current page
- **WHEN** a desktop user checks or unchecks the table header checkbox on a multi-page result set
- **THEN** only transactions on the currently displayed page are added to or removed from the explicit selected ID set, and the header checkbox reflects checked, indeterminate, or unchecked state accurately

#### Scenario: Changing pages preserves explicit IDs and all-matching scope within the same active query
- **WHEN** a user has selected individual transactions or activated "Select all matching" and navigates to another page or changes page size without altering filters, reporting period, search query, or sort order
- **THEN** the explicit ID set or `all_matching` scope (including any per-row exclusions) remains active and the floating toolbar continues displaying the authoritative total selected count

#### Scenario: User upgrades selection to all transactions matching the active server query
- **WHEN** matching records span more than the visible rows (or exceed selected rows) and the user clicks "Select all N matching" in the bulk bar
- **THEN** selection transitions into `all_matching` scope tied to the active filter query and server-reported total, displays "All matching" in the bulk bar, and allows toggling individual visible rows cleanly via per-row exclusions

### Requirement: Selection state resets safely on filter, period, search, sort, or vanished-record changes

The Transactions page SHALL clear hidden or incompatible selections whenever query scope changes and reconcile stale IDs after data refreshes to prevent unintended bulk mutations on non-visible records.

#### Scenario: Changing filters, reporting period, search query, or sorting clears selection
- **WHEN** the user switches transaction type tabs, applies or removes advanced filters, changes reporting period, submits a new search query, clears/resets filters, or changes sort order
- **THEN** selected transaction IDs and `all_matching` scope clear completely, tablet/mobile selection mode exits cleanly, and the floating bulk bar hides

#### Scenario: Refreshing ledger data reconciles deleted or missing selections
- **WHEN** a single transaction is deleted, an edit moves a transaction out of the active view, or a refresh completes
- **THEN** vanished transaction IDs are removed from explicit selection state (and `expected_total` updates if active) without retaining phantom counts

### Requirement: Floating Liquid Glass contextual action toolbar adapts across Desktop, iPad, and iPhone

When one or more transactions are selected, the Transactions page SHALL display a floating Liquid Glass contextual toolbar exposing selection count, scope toggle, Category, Export, Delete, and clear/cancel controls matching the Liquid Glass v3 design across all viewports.

#### Scenario: Floating bulk toolbar renders in Desktop, iPad, and iPhone layouts
- **WHEN** at least one transaction is selected on Desktop (`>= 1280px`), iPad (`768px–1279px`), or iPhone (`< 768px`)
- **THEN** a `.liquid-glass-strong` floating pill bar appears at the bottom center of the workspace showing selected count, scope status/toggle, `Category`, `Export`, destructive `Delete`, and a `Clear` / close button (adapting to a stacked mobile grid with a floating `Clear` chip on iPhone)

#### Scenario: Single-tap clear or Escape cancels active selection cleanly
- **WHEN** the user clicks `Clear` (or `Cancel` in mobile/tablet selection mode)
- **THEN** all selections clear, selection mode closes, the floating bulk bar hides, and on iPhone the mobile navigation dock becomes visible again

### Requirement: Server-authoritative bulk preview validates scope and reveals exact impact before confirmation

Before executing destructive or category-changing bulk actions across explicit IDs or `all_matching` filter scope, the backend SHALL resolve the user's matching records server-side and return exact counts, distinct transaction types, linked-record status, and category uniformity.

#### Scenario: Previewing an explicit ID or all-matching selection scoped by user ownership
- **WHEN** an authenticated client posts a selection scope (`mode: "ids"` or `mode: "filter"` with optional `exclude_ids`) to the bulk preview endpoint
- **THEN** the server restricts results to `req.user.user_id`, verifies all requested IDs belong to the user (or resolves the active filter query), and returns `matched_count`, `effective_delete_count` (expanding linked transfer legs and amortized slices), `distinct_types`, linked-transfer/amortization flags, and `common_category_id`

#### Scenario: Non-owned or missing explicit transaction IDs are rejected
- **WHEN** a bulk preview or mutation request includes any transaction ID that does not exist or belongs to another user
- **THEN** the backend rejects the request with `404` or `403` without revealing cross-user record details and without mutating any data

### Requirement: Atomic bulk category reassignment enforces type compatibility and linked-record protections

The system SHALL support changing the category of compatible selected transactions atomically inside a single database transaction without modifying monetary amounts, FX snapshots, account balances, or transfer relationships.

#### Scenario: Mixed transaction types are blocked cleanly before category mutation
- **WHEN** a user triggers bulk Category change while selected records span more than one transaction type (for example Expense and Income)
- **THEN** the UI shows an explanatory notice ("Select one transaction type") and blocks submission, and the backend independently rejects mixed-type bulk category requests with HTTP `400`

#### Scenario: Internal savings transfers, mirror legs, and spread expense slices cannot be bulk-recategorized
- **WHEN** any record in the selection is a linked internal savings transfer (`savings_mode: "transfer"` with `destination_account_id`), a transfer `mirror` leg, or an amortized spread expense slice
- **THEN** the UI displays a blocking explanation ("Review linked transactions separately") and the backend rejects the entire request atomically with HTTP `400` before modifying any row

#### Scenario: Compatible single-type selection updates categories atomically with confirmation preview
- **WHEN** all selected records share one normalized type (`income`, `expense`, or `savings` allocate/external), none are linked internal transfers or spread slices, and the user confirms a compatible active category in the preview dialog
- **THEN** the backend validates `expected_total` (`409` on drift) and `category.type === tx.type`, updates `category_id` across all targeted rows inside one database transaction, logs non-blocking audit metadata without exposing note contents, and refreshes the list, summary, and selection state

### Requirement: Atomic bulk deletion reverses balances and linked groups inside a single database transaction

The system SHALL replace client-side parallel deletion loops with a single server-authoritative atomic bulk delete operation that deduplicates linked transfer pairs and amortization groups, reverses account balances deterministically, and rolls back completely if any record fails.

#### Scenario: Bulk deletion confirmation discloses exact impact and linked records
- **WHEN** a user triggers Delete from the bulk toolbar
- **THEN** an irreversible confirmation dialog displays the exact count of selected transactions, discloses when linked transfer legs or spread expense slices will also be removed (with the total affected ledger records), and requires explicit confirmation while preventing duplicate submissions

#### Scenario: Atomic bulk deletion deduplicates linked groups and updates account balances once per leg
- **WHEN** confirmed bulk deletion targets multiple transactions including both legs of an internal transfer or multiple slices of a spread expense
- **THEN** the backend validates ownership and `expected_total` (`409` on drift), resolves the union of unique linked records once inside one `sequelize.transaction(...)`, reverses each affected account's `balance_minor` atomically per unique leg, soft-deletes every resolved row (`paranoid: true`), and commits all-or-nothing

#### Scenario: Failure or concurrency conflict rolls back cleanly and preserves client selection
- **WHEN** a bulk deletion encounters a concurrency count mismatch (`409`), missing/unauthorized record (`404`), or database failure (`500`)
- **THEN** the database transaction rolls back completely with zero balance or row changes, the API returns an actionable error message, and the client keeps the user's selection intact so they can review or retry

### Requirement: Safe multi-scope CSV export preserves rich-text notes and prevents spreadsheet formula injection

The system SHALL export every transaction in the intended selection scope (`ids` or `all_matching` across pages) to a UTF-8 CSV file with accurate currency formatting, full Phase 4 purchase note text, and spreadsheet formula neutralization.

#### Scenario: Exporting selected transactions across one or multiple pages via authenticated POST endpoint
- **WHEN** the user clicks `Export` on the bulk toolbar with either explicit cross-page IDs or `all_matching` scope selected
- **THEN** the backend queries only matching records owned by `req.user.user_id` ordered consistently with the active sort, and streams a UTF-8 BOM CSV download containing Transaction ID, Date, Time, Type, Title/Description, Account, Category, Signed Amount, Currency, Source, Formatted Notes (canonical readable text), and Financial Detail

#### Scenario: Special characters, Unicode, currency minor units, empty fields, and formula prefixes are exported safely
- **WHEN** exported fields contain commas, double quotes, multiline line breaks, Unicode/emoji, zero-decimal or multi-decimal currencies, empty/null notes, or values starting with `=`, `+`, `-`, `@` (with optional leading whitespace/tabs/CR/LF)
- **THEN** monetary amounts format using each currency's authoritative `minor_unit` decimal precision without floating-point drift, special characters are RFC 4180 double-quote escaped, empty fields serialize cleanly, and formula-triggering text cells (excluding signed numeric Amount cells) are prefixed with `'`

### Requirement: Bulk operations provide accessible state feedback and preserve selection on failure

All multi-select controls, floating toolbar actions, confirmation dialogs, and async feedback states SHALL support full keyboard/screen-reader accessibility and preserve selection state when a mutation fails.

#### Scenario: Bulk dialogs and toolbar provide accessible states, loading locks, and failure preservation
- **WHEN** a bulk Category, Export, or Delete action is executing or fails
- **THEN** confirm buttons show a spinner and disable duplicate submissions, focus is trapped inside dialogs and restored cleanly on close, successful mutations clear selection and refresh ledger/summary/account state with feedback toast, and failed mutations retain the user's selection while displaying a clear inline/alert error
