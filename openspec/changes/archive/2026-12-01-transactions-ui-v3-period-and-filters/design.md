# Design: `transactions-ui-v3-period-and-filters`

## Context

Phase 1 (`transactions-ui-v3-responsive-foundation`) established Midnight Emerald / Frosted Pearl Liquid Glass tokens (`frontend/src/index.css`), the adaptive shell (`AppShell.tsx`), KPI hero/cards (`TransactionsSummaryGrid`), desktop table (`DataTableBase`), iPad split feed + inspector (`TransactionsActivityFeed` + `TransactionInspectorPanel`), and iPhone feed + detail sheet (`TransactionDetailSheet`).

Currently on `TransactionsPage.tsx`:
- Reporting period uses `MonthPickerField` (`selectedYyyyMm: number | null` + an external clear `X` button) which is shared with `BudgetsPage.tsx`.
- `TransactionsFiltersSheet.tsx` uses a plain right-aligned `Sheet` with raw integer minor-unit amount inputs (`e.g. 1000`) and duplicate `Date from` / `Date to` `TransactionsDatePicker` inputs that silently get ignored whenever `selectedYyyyMm !== null`.
- Active filter state is visible only as a numeric count badge on the `Filters` button — users cannot see or dismiss individual active filters at a glance.

In the backend (`backend/src/validators/transaction.validation.js` & `backend/src/services/transaction.service.js`):
- `GET /transactions` and `GET /transactions/summary` share `buildTransactionsWhere`, accepting optional `account_id`, `category_id`, `type`, `source`, `q`, integer `amount_min` / `amount_max` (minor units, `Op.gte` / `Op.lte`), and ISO date bounds `date_from` / `date_to` evaluated against `COALESCE(Transaction.accounting_date, Transaction.timestamp)` normalized to UTC start/end of day (`00:00:00.000Z`–`23:59:59.999Z`).

See `proposal.md` and the delta specs for scope and behavioral contracts.

## Goals / Non-Goals

**Goals:**
- Unify date selection into one authoritative `TransactionPeriodFilter` (`all | month | custom`) synced with a clean header button label (`All time`, `Nov 2026`, or human-readable custom range).
- Implement Liquid Glass v3 responsive chrome for the period picker (anchored popover on Desktop/iPad, bottom sheet on iPhone) and advanced filter drawer (`427px` / `380px` right drawer on Desktop/iPad, `91dvh` sticky-footer bottom sheet on iPhone).
- Synchronize `All / Income / Expense / Savings` toolbar tabs, drawer filters, search input, active filter chips strip, pagination resets, selection cleanup, and summary/list API queries.
- Improve amount-filter usability with currency-scoped major-unit inputs while strictly preserving integer minor-unit query params and guarding cross-currency comparisons.

**Non-Goals:**
- Modifying `backend/` validators, SQL/Sequelize queries, or adding FX conversion to filter endpoints.
- Modifying `MonthPickerField.tsx` / `BudgetsPage.tsx` (Budgets stays month-only and unaffected).
- Implementing Phase 3+ work (`CreateTransactionModal` 2-stage flow, rich-text purchase notes, bulk category edit, or CSV export).
- Adding new npm dependencies.

## Decisions

### 1. Affected Files & Component Decomposition

| Area | File | Role |
| --- | --- | --- |
| Types | `frontend/src/types/transaction.ts` | Add `TransactionPeriodFilter` union & narrow `AdvancedFilterState` (`type`, `source`, `account_id`, `category_id`, `amount_min`, `amount_max`) removing drawer `date_from`/`date_to` |
| Pure State / Query Helpers | `frontend/src/features/transactions/utils/queryParams.ts` | Replace `selectedYyyyMm` argument cleanly with `period: TransactionPeriodFilter` (keeping clean signature + comprehensive unit test coverage) |
| Period & Filter Helpers | `frontend/src/features/transactions/utils/periodAndFilters.ts` (new) | Pure functions for `formatPeriodLabel`, `validateCustomPeriod`, currency exponent lookup, `majorInputToMinorString` / `minorStringToMajorInput`, `resolveAmountCurrencyScope`, `buildActiveFilterChips`, and `getAdvancedFilterCount` |
| Media Hook | `frontend/src/hooks/useMediaQuery.ts` (new small hook or inside `lib/`) | Reactive `(max-width: 767px)` boolean for rendering `Period` popover vs bottom sheet and `Filters` right drawer vs mobile bottom sheet cleanly |
| Period Control | `frontend/src/features/transactions/components/TransactionsPeriodControl.tsx` (new) | Anchored Liquid Glass `Popover` (`>= 768px`) / bottom `Sheet` (`< 768px`) implementing `All time | Month | Custom` tabs, Jan–Dec grid, year arrows, custom `date` inputs with validation, matching HTML mockup `.period-menu` & `.period-sheet` |
| Active Chips Strip | `frontend/src/features/transactions/components/TransactionsActiveFilterChips.tsx` (new) | Removable filter chip pills (`Period`, `Type`, `Account`, `Category`, `Source`, `Min`, `Max`, `Search`) + `Reset all` button styled per `.active-chips` |
| Filter Drawer / Sheet | `frontend/src/features/transactions/components/TransactionsFiltersSheet.tsx` (modified) | Responsive `Sheet` (`side={isMobile ? "bottom" : "right"}`), Liquid Glass surface (`427px` desktop, `380px` iPad, `91dvh` sticky footer iPhone), currency-scoped major amount inputs, `Clear filters` vs `Apply filters`, and period helper note |
| Page Integration | `frontend/src/pages/TransactionsPage.tsx` (modified) | Wire `period`, synchronized handlers (`handleTypeFilterChange`, `handleRemoveChip`, `handleClearAdvancedFilters`, `handleResetAll`, `handleApplyFilters`), selection reset on effective filter change, `TransactionsPeriodControl` in `usePageHeaderControls`, and `TransactionsActiveFilterChips` below toolbar |
| Styling | `frontend/src/index.css` (modified) | Liquid Glass `.v3-period-popover`, `.v3-filter-drawer`, `.v3-month-cell`, `.v3-active-chip`, light/dark `color-scheme` date input rules, and reduced-transparency fallbacks |
| Unit Tests | `frontend/tests/transactionQueryParams.test.ts` & `frontend/tests/transactionPeriodAndFilters.test.ts` (new) | Test `period` query mapping, chip generation, removal transitions, `Clear` vs `Reset all`, major<->minor rounding, and mixed-currency safety guards |

### 2. Authoritative State Management & Synchronization Flow

1. **Single Authoritative Query State in `TransactionsPage.tsx`:**
   - `period: TransactionPeriodFilter` (default `{ mode: "all" }`)
   - `appliedFilters: AdvancedFilterState` (default `{ type: "all", source: "all", account_id: "", category_id: "", amount_min: "", amount_max: "" }`)
   - `draftFilters: AdvancedFilterState` (edited inside drawer, committed only on `Apply filters`)
   - `searchInput: string` & committed `searchQuery: string` (committed on `Enter`, cleared via `Search` chip or `Reset all`)
2. **Synchronization Guarantees:**
   - **Type Tab <-> Drawer Type:** Toolbar `ToggleGroup` writes `type` to both `appliedFilters.type` and `draftFilters.type`. Opening the drawer copies `appliedFilters` into `draftFilters`. Clicking `Apply filters` updates `appliedFilters` (including `type`), automatically updating the active toolbar tab.
   - **Pagination & Bulk Selection Hygiene:** Every transition helper (`applyPeriod`, `handleTypeFilterChange`, `commitSearch`, `handleApplyFilters`, `handleRemoveFilterChip`, `handleResetAll`) resets `page` to `1` and clears `selectedTransactionIds` (`new Set()`) and `isDetailSheetOpen` (`false`) synchronously so stale selection IDs never linger during fetches or affect filtered-out transactions. (Keep existing post-fetch pruning in `useEffect` as defense-in-depth.)
   - **List & Summary Parity:** Both `/transactions` and `/transactions/summary` call `buildTransactionQueryParams({ period, appliedFilters, searchQuery })` (omitting `pagination` for `/summary`), guaranteeing identical filtering semantics.
   - **Distinct `Clear filters` vs `Reset all`:**
     - Inside `TransactionsFiltersSheet`, `"Clear filters"` resets `draftFilters` fields (`type: "all"`, `source: "all"`, `account_id: ""`, `category_id: ""`, amount inputs `""`) to default values and clears `filterValidationError`, leaving the Period selector and Search untouched. (User reviews cleared fields and clicks `Apply filters`, matching `pocketpal-liquid-glass-mockup-v3.html` line 1093.)
     - On `TransactionsActiveFilterChips`, `"Reset all"` resets `period` (`all`), `appliedFilters` (defaults), `draftFilters` (defaults), `searchInput` (`""`), `searchQuery` (`""`), `page` (`1`), and `selectedTransactionIds` (`new Set()`).

### 3. Currency & Minor-Unit Amount Filter Presentation Strategy

Inspecting `CreateTransactionModal.tsx`, PocketPal stores and validates `amount_minor` as integer minor units (`Math.round(parsed * 100)` for 2-decimal currencies), while backend `fetchTransactionsSchema` enforces `amount_min` / `amount_max` as integer minor units with zero FX conversion.

- **Scope Resolution (`resolveAmountCurrencyScope`):**
  1. If `draftFilters.account_id` is chosen, find that account's `currency_code` (single-currency scope).
  2. Otherwise gather distinct `currency_code` values across active `accountOptions`.
     - If `1` unique currency (or `0` accounts loaded yet while summary provides single currency), single-currency scope is active (e.g. `INR`, exponent `2`, step `"0.01"`).
     - If `> 1` distinct active account currencies exist and `account_id === ""`: **multi-currency ambiguous scope (`isAmbiguousMultiCurrency: true`)**.
- **UI Presentation & Validation:**
  - When **single-currency scope** applies: `TransactionsFiltersSheet` renders major-unit numeric inputs labeled e.g. `Minimum (INR)` and `Maximum (INR)` (placeholders `e.g. 1000` meaning ₹1,000.00), validates non-negative decimals up to `fractionDigits` (determined via `Intl.NumberFormat` `maximumFractionDigits`, e.g. `2` for `INR`/`USD`, `0` for `JPY`), converts strictly to integer minor strings via `Math.round(Number(val) * 10 ** fractionDigits)` upon `Apply filters`, and displays minor-unit equivalence subtly on invalid/rounded feedback or keeps clean precision. Active chips format via `formatMinorCurrency(minor, currency)` (e.g. `Min: ₹1,000`).
  - When **multi-currency ambiguous scope** applies: amount range inputs are disabled with a clear inline helper (`"Multi-currency accounts detected. Select a specific account above to filter by amount range without cross-currency conversion issues."`). If `draftFilters.account_id` changes from a specific account back to `"all"` while amount bounds exist in a multi-currency workspace, `TransactionsFiltersSheet` automatically clears draft amount bounds and informs the user.
  - Because `appliedFilters.amount_min` / `amount_max` remain canonical integer minor-unit strings in `AdvancedFilterState`, **zero backend or `TransactionsQueryParams` contract changes** occur.

### 4. Visual & Responsive Behavior Matrix (Matching `pocketpal-liquid-glass-mockup-v3.html`)

| Surface | Desktop (`>= 1280px`) | iPad (`768px–1279px`) | iPhone (`< 768px`) |
| --- | --- | --- | --- |
| Reporting Period Trigger | Inline header right action (`min-w-[139px]`, grid icon + label + chevron) | Same header right action next to `+ New transaction` | Mobile header sub-row glass pill (`All time` / `Nov 2026` / range) + caption |
| Reporting Period Picker | `322px` anchored `.liquid-glass-strong` `Popover` (`rounded-[21px]`) | `322px` anchored `.liquid-glass-strong` `Popover` (`collisionPadding={12}`) | Bottom `Sheet` (`side="bottom"`, `rounded-t-[27px]`, `min-h-[44px]` cells) |
| Active Filter Chips Strip | Wrapping row below toolbar (`gap-[7px]`, `rounded-[8px]`, chip `bg-chip`, trailing `Reset all`) | Wrapping row below toolbar | Compact wrapping chips (`10px`, `gap-1.5`) below search/filter row |
| Advanced Filters (`TransactionsFiltersSheet`) | Right-side `Sheet` (`w-[427px]`, backdrop blur, crisp divider & sticky footer) | Contextual right-side `Sheet` (`w-[380px]`) | Near-full-height bottom `Sheet` (`h-[91dvh]`, drag handle, `rounded-t-[28px]`, sticky footer) |

### 5. Explicit Conflicts Between Mockup HTML & Existing Financial / API Behavior

1. **Amount Range Units (Major Float vs Minor Integer):** Mockup uses `INR` major-unit float thresholds directly against demo numbers; PocketPal API enforces `Joi.number().integer()` `amount_min`/`amount_max` in minor units -> *Resolution:* Present major-unit inputs in `TransactionsFiltersSheet` only under single-currency scope, converting deterministically to minor integers before storing in `appliedFilters` and calling API.
2. **Multi-Currency Comparison:** Mockup assumes single-currency INR data; PocketPal supports multi-currency accounts and backend SQL compares raw `amount_minor` without FX conversion -> *Resolution:* Guard/disable amount range inputs when active accounts have `> 1` currency and no specific `account_id` is selected.
3. **Search Input Trigger & Matching Scope:** Mockup filters every keystroke client-side across description, category, account, source, and HTML notes; PocketPal API performs server-side `Op.iLike` on `Transaction.description` on Enter submit -> *Resolution:* Preserve Enter-to-search (and chip removal clearing `searchInput` + `searchQuery`) so backend semantics and request cadence stay unchanged; keep clear placeholder `"Search descriptions..."` or `"Search transactions..."`.
4. **Effective Date Semantics (`accounting_date` vs `timestamp`):** Mockup matches `row.date` string strictly; PocketPal filters `COALESCE(accounting_date, timestamp)` in UTC day bounds -> *Resolution:* Pass clean `YYYY-MM-DD` strings for `Month` (`yyyyMmToDateRange`) and `Custom` so amortized slices and next-month salaries respect backend reporting attribution accurately.
5. **Independent Filters Date Pickers:** Existing PocketPal `TransactionsFiltersSheet` included `Date from` / `Date to` conflicting with header `selectedYyyyMm`; mockup places all date selection in the unified header Period control and renders a helpful cross-reference note inside the drawer -> *Resolution:* Consolidate date filtering exclusively in `TransactionsPeriodControl`.
6. **Header `All time` / `Clear month` External Button:** Phase 1 kept a separate `X` button beside `MonthPickerField`; mockup puts `All time` cleanly inside the 3-mode period selector and as a removable `Period` chip -> *Resolution:* Remove the redundant header `X` button; expose `All time` inside the period picker tabs + `Period` active filter chip.

## Risks / Trade-offs

- **Popover vs Mobile Sheet Breakpoint Transitions ->** *Mitigation:* Drive `isMobileViewport` via `useMediaQuery("(max-width: 767px)")` matching Tailwind `md:` (`768px`), and close any open period/filter overlay cleanly if breakpoint switches so Radix `Popover` and `Sheet` portals never collide.
- **Clearing `selectedTransactionIds` Synchronously on Filter Change ->** *Mitigation:* Clearing selection in every filter/period/reset handler prevents acting on hidden rows during async network transitions; zero risk to valid bulk deletions since deletions operate on currently visible checked IDs.
- **Ambiguous Account Currency Detection Before `accountOptions` Loads ->** *Mitigation:* While `isLoadingFilterOptions` is true and `accountOptions` is empty, disable amount inputs briefly or infer single currency safely only once `accountOptions` resolves (`resolvedScope.kind !== "loading"`), avoiding wrong exponent multiplication (`1` vs `100`).
- **`MonthPickerField` Regression Risk on `BudgetsPage` ->** *Mitigation:* Leave `frontend/src/components/MonthPickerField.tsx` and `frontend/src/components/ui/monthpicker.tsx` completely unmodified; isolate Phase 2 period components under `frontend/src/features/transactions/`.
