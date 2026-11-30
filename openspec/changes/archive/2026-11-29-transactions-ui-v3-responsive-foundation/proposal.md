# Proposal

## Why

PocketPal's live React app currently uses generic flat surfaces on `TransactionsPage` and hides the sidebar below `1024px` in favor of a cramped mobile dock, leaving desktop hierarchy flat and iPad/iPhone layouts below the visual standard defined in the approved Liquid Glass v3 prototype (`design/transaction page/pocketpal-liquid-glass-mockup-v3.html`). Adopting the Liquid Glass v3 responsive foundation across Midnight Emerald (dark) and Frosted Pearl (light) themes establishes consistent cross-device navigation, clear cash-flow hierarchy, and touch-ready transaction layouts without changing backend APIs or financial logic.

## What Changes

- **Theme & Liquid Glass v3 tokens (`frontend/src/index.css`, `frontend/tailwind.config.js`, `frontend/index.html`):**
  - Align `:root` (Frosted Pearl) and `.dark` (Midnight Emerald) semantic/surface/glass/glow tokens and `.liquid-glass*` surface recipes with `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` while keeping existing semantic token names, `ThemeSync` (`light` / `dark` / `system`), `prefers-reduced-transparency`, `prefers-contrast`, and `prefers-reduced-motion` fallbacks intact.
- **Responsive Liquid Glass shell & navigation (`frontend/src/components/layout/AppShell.tsx`, `frontend/src/components/layout/PageHeaderControlsSlot.tsx`):**
  - **Desktop (`xl+`, collapsible at `lg+`):** Floating rounded Liquid Glass sidebar with brand lockup, `Workspace` section label, active `--chip` + glowing 3px left accent indicator, and bottom user footer; inline page header inside `<main>` preserving `PageHeaderControlsContext` and primary header actions.
  - **iPad (`md`–`xl`, portrait `768px+` and landscape `1024px+`):** Compact `74px` floating Liquid Glass icon-rail sidebar with accessible tooltips/labels (`aria-label`) instead of the bottom mobile dock.
  - **iPhone (`< md`, `< 768px`):** Native iOS-inspired compact header, circular primary `+` CTA, mobile `headerControls.toolbar` sub-row, floating Liquid Glass bottom dock with `env(safe-area-inset-bottom)` clearance, and safe-area-aware scroll padding.
  - Exclude simulated device bezels, fake `9:41` status bar, and studio preview controls from production.
- **Phase 1 Transactions responsive layout (`frontend/src/pages/TransactionsPage.tsx` and modular components under `frontend/src/features/transactions/components/`):**
  - **Hero & adaptive KPI cards:** Featured Net Cash Flow card (`hero-card` with mint/emerald glow, signed `tabular-nums` value, status signal, and real-data-only or non-fictional ambient visual treatment) alongside Income, Expenses, and Entries cards (4-column asymmetric grid on desktop, 3-card adaptive grid on iPad, 2-column grid with full-width hero on iPhone).
  - **Desktop (`xl+`):** Refined transaction panel, segmented `All / Income / Expense / Savings` tabs, recessed search/filter toolbar, v3-styled transaction table (`DataTableBase`) with pagination and existing bulk-delete selection bar.
  - **iPad (`md`–`xl`):** Adaptive split-view pairing a date-grouped touch-friendly transaction feed on the left with a sticky read-only Transaction Inspector on the right exposing existing Edit, Clone, and Delete actions, plus compact pagination so all pages remain reachable.
  - **iPhone (`< md`):** Grouped-by-date transaction feed with touch-friendly rows, row selection checkboxes + row actions, lightweight read-only Transaction Detail bottom `Sheet` on row tap, and compact pagination.
- **Explicit Phase 1 exclusions (deferred to future phases):**
  - No new 3-mode period picker (`All time | Month | Custom`), active filter chips bar, redesigned `TransactionsFiltersSheet` logic, 2-step `CreateTransactionModal` redesign, rich-text purchase notes editor, or new bulk actions (category reassign / CSV export). All existing MonthPicker, filter sheet, create/edit/clone/delete modals, and bulk-delete actions remain functional.

## Capabilities

### New Capabilities
- `liquid-glass-shell-theme`: Midnight Emerald (dark) and Frosted Pearl (light) Liquid Glass v3 theme architecture and responsive navigation shell across Desktop, iPad (portrait/landscape), and iPhone with accessibility fallbacks and cross-route compatibility.
- `transactions-responsive-layout`: Phase 1 responsive visual foundation for the Transactions page—featured Net Cash Flow card, adaptive summary grid, refined desktop table, iPad grouped-feed + inspector split view, and iPhone grouped feed + detail sheet—preserving all existing financial behavior and interactions.

### Modified Capabilities
<!-- None: openspec/specs/ currently has no existing specs. -->

## Impact

- **Affected frontend files (planned):**
  - `frontend/index.html` (optional `viewport-fit=cover` for iOS safe-area insets)
  - `frontend/src/index.css`
  - `frontend/tailwind.config.js`
  - `frontend/src/components/layout/AppShell.tsx`
  - `frontend/src/components/layout/PageHeaderControlsSlot.tsx`
  - `frontend/src/components/cards/MetricStatCard.tsx` (or new `frontend/src/features/transactions/components/TransactionsSummaryGrid.tsx` composing `MetricStatCard`)
  - `frontend/src/components/data-table/DataTableBase.tsx`, `DataTableToolbar.tsx`, `DataTablePagination.tsx` (non-breaking className/slot polish preserving Dashboard/Accounts/Budgets)
  - `frontend/src/pages/TransactionsPage.tsx`
  - New/updated components in `frontend/src/features/transactions/components/`: `TransactionsSummaryGrid.tsx`, `TransactionsActivityFeed.tsx`, `TransactionInspectorPanel.tsx`, `TransactionDetailSheet.tsx`, `index.ts`
- **Unaffected systems:** `backend/` routes/controllers/services/models/migrations, API contracts, financial math, `CreateTransactionModal.tsx` form workflow, `TransactionsFiltersSheet.tsx` filter fields, `DESIGN.md` / `DESIGN_LANGUAGE.md` core architecture, and npm dependencies (zero new packages).
