# Proposal

## Why

While Phases 1–6 established the Liquid Glass v3 Transactions page, inspection of the current local build against the approved v4 HTML study (`design/transaction page/pocketpal-liquid-glass-mockup-v4.html`, matching the requested `design/pocketpal-transactions-v4.html` reference) revealed seven concrete interaction and legibility gaps:
1. The header profile popover renders low-contrast `bg-popover/90`, extra metadata (`Joined`, `@username`), and non-interactive sidebar identity markup instead of the compact v4 account card and interactive sidebar profile trigger.
2. The `All / Income / Expense / Savings` type segmented tabs and `All time / Month / Custom` period mode tabs duplicate styles with slightly different radii, padding, and shadow depth (`rounded-[12px]` / `p-[3px]` vs v4 `rounded-[14px]` / `p-1` and `min-h-[35px]` selected pills).
3. On mobile (`< 768px`), the advanced filter trigger in [TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx) has fixed `w-[39px]` with an inline `<Badge>` that crowds the slider icon instead of an anchored top-right numeric counter and distinct emerald active outline (`border-v3-accent bg-chip`).
4. The mobile Liquid Glass bottom dock in [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) uses translucent `--glass-bg` (`52.5%` dark alpha), allowing scrolling transaction rows to bleed through labels and icons.
5. In [TransactionsBulkBar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsBulkBar.tsx), `!w-fit !h-fit` overrides `w-[calc(100%-28px)]`, while inline text labels, `Select all matching`, and an absolutely positioned `-top-[38px]` `Clear` pill cause crowding at `320px–430px`.
6. Transaction creation/editing still uses native browser `<input type="date">` and `<input type="time">` controls (leaving [TransactionsDatePicker.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsDatePicker.tsx) unused), and [calendar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/ui/calendar.tsx) uses Tailwind v4 variable shorthand (`size-(--cell-size)`, `rounded-(--cell-radius)`) unsupported in Tailwind `3.4.19`.
7. [select.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/ui/select.tsx) defaults to Radix `position="item-aligned"` (overlapping the trigger) and also contains non-functional Tailwind v4 utility classes (`h-(--radix-select-trigger-height)`, `min-w-(--radix-select-trigger-width)`, `max-h-(--radix-select-content-available-height)`), causing Account, Category, Source, and Destination pick-lists to overlap triggers or clip/tie at `z-50` inside modals and sheets.

## What Changes

Divide implementation into two focused groups while preserving all backend APIs, PostgreSQL schemas, financial calculations, transfer/amortization invariants, and completed v3 features:

- **Group A — Visual refinements (shell & Transactions controls):**
  - Redesign the account profile popover/sheet into a compact translucent card (`displayName` + `email`, separator, streamlined `Settings` + `Log out` rows), enable sidebar bottom profile trigger parity (`>= 768px`), preserve real user/loading/error states, and render as a bottom sheet on mobile (`< 768px`).
  - Unify `All / Income / Expense / Savings` and `All time / Month / Custom` onto a shared segmented-control styling contract (`rounded-[14px]`, `p-1`, `gap-[3px]`, `rounded-[10px]`, `min-h-[35px]`) without coupling independent business states.
  - Upgrade the Transactions advanced filter trigger with neutral resting appearance, emerald outlined active state (`appliedFilters` count only, distinct from `focus-visible` focus rings and reporting period), and a non-shifting top-right numeric counter (`-top-[7px] -right-[7px]`).
  - Strengthen the mobile bottom dock material (`96%` dark Midnight Emerald tint / `96%` Frosted Pearl tint, `backdrop-blur-[32px] saturate(130%)`, higher contrast `--soft` labels, active `--dock-active` fill, bottom scroll padding `136px` + safe area, and reduced-transparency/reduced-motion fallbacks).
  - Refactor [TransactionsBulkBar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsBulkBar.tsx) to remove `!w-fit !h-fit`, render compact icon-first `Category` / `Export` / `Delete` actions + inline `X` cancel button on mobile (`< 768px`, and icon-only at narrow tablet where needed while keeping desktop text labels), and move `Select all matching` into a top `.selection-info` selection header on compact viewports (`< 768px`) while keeping dock suppression active.

- **Group B — Input interactions (Date/Time pickers & scoped Dropdowns):**
  - Replace native transaction Date and Time `<Input type="date" | "time">` fields in [CreateTransactionModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/CreateTransactionModal.tsx) with a themed `TransactionsDatePicker` (wrapping existing `react-day-picker` `<Calendar>` in an anchored `Popover` on Desktop/iPad and a bottom `Sheet` on iPhone, plus quick `Today` action) and a new `TransactionsTimePicker` (`Hour` / `Minute` / `AM|PM` columns, `Use current time`, `Set time`, preserving `HH:mm` internal format), plus optional evaluation for Custom period range triggers.
  - Fix Tailwind v3 arbitrary variable syntax in scoped transaction pick-lists (`TransactionsSelectField` / scoped `popper` styling with `sideOffset={6}`, `collisionPadding={12}`, `z-[60]`, `max-h-[260px]`, `w-[var(--radix-select-trigger-width)]`, `bg-chip` active state + emerald checkmark) and remediate `calendar.tsx` / scoped select styling without blindly flipping shared `SelectContent` defaults across untested pages unless audited and safe.

## Capabilities

### New Capabilities

- `transactions-v4-interactions`: Unified v4 segmented-control geometry across type tabs and period modes, themed interactive Date & Time pickers (`Popover` on Desktop/iPad, bottom `Sheet` on iPhone, preserving `YYYY-MM-DD` and `HH:mm` serialization), and scoped floating `popper` dropdown pick-lists with safe layering inside dialogs and sheets.

### Modified Capabilities

- `liquid-glass-shell-theme`: Refines the shared shell navigation and account menu — adding compact v4 profile menu layout (`displayName`, `email`, `Settings`, `Log out`), interactive sidebar footer trigger on `>= 768px`, mobile bottom-sheet profile presentation (`< 768px`), and higher-opacity Midnight Emerald / Frosted Pearl Liquid Glass bottom dock material with `136px` + safe-area bottom clearance.
- `transactions-responsive-layout`: Updates the Transactions page responsive interaction contract — non-shifting top-right applied filter counter + emerald active outline on `Filters`, icon-first mobile bulk bar without width/height overrides, mobile selection-header banner carrying `Select all matching` on `< 768px`, and desktop/tablet bulk text label preservation where space permits.

## Impact

- **Frontend shell & global styles:** `frontend/src/components/layout/AppShell.tsx`, `frontend/src/index.css`
- **Transactions feature components:** `frontend/src/pages/TransactionsPage.tsx`, `frontend/src/features/transactions/components/TransactionsBulkBar.tsx`, `frontend/src/features/transactions/components/TransactionsPeriodControl.tsx`, `frontend/src/features/transactions/components/TransactionsFiltersSheet.tsx`, `frontend/src/features/transactions/components/TransactionsBulkDialogs.tsx`, `frontend/src/features/transactions/components/CreateTransactionModal.tsx`, `frontend/src/features/transactions/components/TransactionsDatePicker.tsx`, new `TransactionsTimePicker.tsx`, and shared `SegmentedControl` / `TransactionsSelect` helpers
- **Shared primitives (audited consumers only):** `frontend/src/components/ui/calendar.tsx`, scoped classes or explicit props on `frontend/src/components/ui/select.tsx` (all 8 other consumers inspected: charts, pagination, accounts modal, budgets modal, settings categories)
- **Backend / Database / Dependencies:** None. Zero backend API changes, zero database migrations, and zero new npm dependencies.
