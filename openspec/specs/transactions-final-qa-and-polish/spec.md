# transactions-final-qa-and-polish Specification

## Purpose

Defines final visual fidelity parity with the approved Liquid Glass v3 HTML mockup, intermediate/small viewport hardening (`320px–1920px`), performance and accessibility polish, internal-transfer single-edit financial enforcement, and reproducible screenshot and integration sign-off gates across Transactions.

## Requirements

### Requirement: Summary card failure and visual parity details match the Liquid Glass v3 design cleanly

The Transactions summary section and table rows SHALL preserve all v3 visual details (Hero `.stat-bubble` icon tile on tablet/desktop, semantic `.v3-pill-*` type pills, distinct selection vs inspector highlight) and surface summary API failures visibly.

#### Scenario: Summary API failure surfaces visible inline retry feedback
- **WHEN** `GET /api/v1/transactions/summary` fails while rendering the Transactions page
- **THEN** the user sees a visible summary warning/retry indicator instead of silently displaying unflagged zero or dash totals

#### Scenario: Desktop and tablet summary Hero and table rows match approved v3 styling
- **WHEN** viewed on Desktop (`>= 1280px`) or iPad (`768px–1279px`) in Midnight Emerald or Frosted Pearl
- **THEN** the Net Cash Flow Hero displays its rounded `.stat-bubble` icon tile, table Type cells render `.v3-pill-*` semantic tints, and bulk-checked rows remain visually distinguishable from an active inspector row

### Requirement: Ultra-compact and intermediate viewports maintain zero clipping or horizontal overflow

All Transactions controls—including 4-tab filters, KPI currency figures, reporting period sub-rows, dialogs, and the floating bulk bar—SHALL fit cleanly across `320×568` through `1920×1080` without horizontal overflow or clipped labels.

#### Scenario: 320px iPhone viewport fits KPIs, tabs, and floating bulk toolbar cleanly
- **WHEN** Transactions is viewed at `320×568` in either theme with active selection mode and bulk bar visible
- **THEN** currency figures, segmented `All / Income / Expense / Savings` tabs, `Select` control, and the 3-column floating bulk buttons remain readable without truncation, horizontal page overflow, or dock overlap

### Requirement: Scroll performance and table interaction remain smooth without redundant re-renders

The Transactions page SHALL avoid compositor-blocking fixed background attachments and avoid rebuilding desktop table column definitions on transient input state changes.

#### Scenario: Typing in search or toggling filters avoids unnecessary table column rebuilds and scroll jank
- **WHEN** a user types in the transaction search input or scrolls the feed/table on Safari or Chromium
- **THEN** memoized table column definitions prevent redundant row-tree rebuilds per keystroke and the themed backdrop scrolls smoothly without `background-attachment: fixed` jank

### Requirement: Single-edit internal transfer protection matches bulk financial integrity guarantees

The backend single-transaction update endpoint SHALL strictly reject prohibited `amount_minor`, `account_id`, `category_id`, `currency`, and `type` modifications on internal savings transfer primary legs, matching bulk edit constraints.

#### Scenario: Single PATCH attempting to mutate locked internal transfer fields is rejected with 400
- **WHEN** an authenticated owner submits `PATCH /api/v1/transactions/:id` with `amount_minor`, `account_id`, `category_id`, `currency`, or `type` on an internal transfer primary leg
- **THEN** the backend rejects the request with HTTP `400` and preserves both transfer legs and both account balances unchanged

### Requirement: Release sign-off requires reproducible screenshot, accessibility, and isolated-DB financial QA

Final completion SHALL be gated on reproducible screenshot comparisons against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`, full keyboard/media-query accessibility checks, and end-to-end financial verification on isolated test data.

#### Scenario: Cross-viewport screenshot and financial regression checks pass prior to archiving
- **WHEN** QA executes against an isolated local test database and live Chromium browser across `320×568` to `1920×1080` in both themes
- **THEN** all Critical and Major visual/responsive defects are zero, automated backend/frontend suites pass cleanly, and financial balances, budgets, goals, transfers, amortizations, and notes remain exact
