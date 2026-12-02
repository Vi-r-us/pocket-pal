# transactions-inspector-and-forms Specification

## Purpose

Defines the Liquid Glass v3 responsive Transaction Inspector and two-stage (`Details` to `Review`) Create, Edit, and Clone transaction experience across desktop, tablet (iPad), and mobile (iPhone) viewports while preserving PocketPal's financial invariants and backend API contracts.

## Requirements

### Requirement: Contextual Transaction Inspector displays complete transaction details and actions across viewports

The Transactions experience SHALL provide a unified Transaction Inspector across desktop, iPad, and iPhone displaying full transaction metadata, parsed plain-text notes, transfer and spread context, and safe `Edit`, `Duplicate`, `Delete`, and close actions.

#### Scenario: Desktop row activation opens the contextual details inspector without interfering with row controls
- **WHEN** a desktop user (`>= 1280px`) clicks a transaction row or focuses it and presses `Enter` or `Space` outside the selection checkbox and row-action menu
- **THEN** a contextual Liquid Glass inspector opens showing the full details for that transaction along with `Duplicate`, `Edit`, `Delete transaction`, and `Close` actions, without triggering row selection or opening the row-action dropdown

#### Scenario: iPad split-view inspector updates on feed selection and supports full actions
- **WHEN** a tablet user (`768px–1279px`) selects a row in the grouped feed
- **THEN** the sticky side inspector updates to show that transaction's complete metadata (including parsed notes, transfer destination, budget attribution date, and spread schedule) and exposes `Duplicate`, `Edit`, and `Delete transaction` actions

#### Scenario: iPhone bottom detail sheet presents transaction details and actions cleanly
- **WHEN** a mobile user (`< 768px`) taps a feed row outside its checkbox or action menu
- **THEN** a bottom detail sheet slides up displaying full transaction details, parsed notes, and `Duplicate`, `Delete`, `Done`, and `Edit transaction` actions within safe-area insets

#### Scenario: Transfer mirror legs cannot be edited directly
- **WHEN** a user inspects or opens actions for a linked internal-transfer mirror leg (`transfer_leg === "mirror"`)
- **THEN** direct editing is disabled with clear guidance explaining that mirror transfer legs are managed through their primary transfer (or may be deleted together atomically), while cloning remains available as a new standalone entry

### Requirement: Transaction composer uses a responsive two-stage Details and Review workflow

Creating, editing, or cloning a transaction SHALL use a single reusable composer structured as Stage 1 (`Details`) followed by Stage 2 (`Review`), presented as a centered floating modal on Desktop and iPad (`>= 768px`) and as a near-full-height bottom sheet (`91dvh`) with a sticky footer and safe-area padding on iPhone (`< 768px`).

#### Scenario: Stage 1 organizes core and type-specific fields contextually
- **WHEN** the composer opens on Stage 1 (`Details`)
- **THEN** it displays the step indicator (`1 Details — 2 Review`), transaction type selector (`Expense`, `Income`, `Savings`), prominent major-unit amount input paired with the account-derived currency code, Account and Category selectors, Transaction title input, Date and Time inputs, contextual type-specific options, and a plain-text optional notes input preserving `description` formatting without rich-text HTML

#### Scenario: Invalid Stage 1 fields prevent advancing to Review
- **WHEN** the user activates `Review` (or clicks Stage 2) while amount is non-positive/invalid, account or category is missing, date/time is invalid, an internal savings transfer lacks a different destination account, or spread months is outside `1–24`
- **THEN** the composer stays on Stage 1, focuses or scrolls to validation feedback, renders inline error messages, and blocks advancing to Stage 2

#### Scenario: Navigating back from Review preserves all entered fields
- **WHEN** the user advances from Stage 1 to Stage 2 and chooses `Back` (or selects Step 1)
- **THEN** Stage 1 renders again with every previously entered field, selection, and option preserved verbatim

### Requirement: Type-specific rules and backend edit locks preserve financial invariants

The transaction composer SHALL enforce PocketPal's transaction-type business rules and backend edit restrictions for Expense, Income, and Savings entries in `create`, `edit`, and `clone` modes.

#### Scenario: Expense supports 1 to 24 month spreading on create and clone while locking spread fields on edit
- **WHEN** a user creates or clones an `Expense` transaction
- **THEN** the composer allows setting `Spread over months` (`1–24`) and previews the approximate per-month budget attribution alongside full immediate account deduction; **WHEN** editing an existing spread expense slice (`amortization.group_id` present), `Type`, `Account`, `Category`, `Amount`, and `Spread over months` are locked and omitted from the update payload so editing title, notes, or timestamp succeeds cleanly without mutating financial slices

#### Scenario: Income supports Count toward next month attribution
- **WHEN** a user configures an `Income` transaction with `Count toward next month` enabled
- **THEN** the composer computes the first day of the month following the transaction date as `accounting_date` and explains that budget attribution shifts to that month while keeping the backend contract unchanged

#### Scenario: Savings supports Allocate vs Transfer with same-currency and edit-lock guardrails
- **WHEN** a user selects `Savings` in `create` or `clone` mode
- **THEN** the user may choose `Allocate on this account` (no account balance change) or `Transfer to another account` (selecting either `External / elsewhere` or an active different PocketPal account matching the source currency); **WHEN** editing an existing internal transfer (`savings_mode === "transfer"` and `destination_account_id` set), `Type`, `Account`, `Category`, `Amount`, `Saving method`, and `Destination` are locked and omitted from the update request

### Requirement: Review stage presents faithful financial effects and protects against errors

Stage 2 (`Review`) SHALL summarize transaction metadata and honest, backend-grounded financial effects with mode-specific submit labels (`Save Transaction`, `Save Changes`, `Create Clone`), safe submission state, and unsaved-changes confirmation.

#### Scenario: Review displays mode-appropriate summary, effects, and submit label
- **WHEN** a user enters Stage 2 (`Review`) in `create`, `edit`, or `clone` mode
- **THEN** the screen shows formatted signed amount and currency, mode, type, account, category, destination (if transfer), title/notes preview, date/time, a plain-language summary of balance/budget/transfer effects matching backend behavior, and a primary CTA labeled `Save Transaction` (`create`), `Save Changes` (`edit`), or `Create Clone` (`clone`)

#### Scenario: Submission locks against duplicate requests and surfaces inline errors cleanly
- **WHEN** the user activates the primary submit button and the API request is in flight or fails
- **THEN** submit and close controls disable with a loading indicator to prevent duplicate creation/mutation; upon error, an inline alert renders inside Stage 2 with data preserved for retry or back-editing, and upon success the composer closes, reloads live data, and clears stale selection

#### Scenario: Dismissing a dirty composer prompts for confirmation before discarding changes
- **WHEN** the user modifies at least one field in the composer and attempts to close via `Cancel`, `Escape`, close icon, or backdrop click
- **THEN** a confirmation dialog asks whether to keep editing or discard unsaved changes; canceling confirmation preserves the form state and focus, whereas confirming discards edits and returns focus cleanly to the invoking trigger
