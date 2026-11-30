# Design

## 1. Context & Reference Resolution

- **Visual Source of Truth:** The requested `design/pocketpal-transactions-v4.html` path does not exist at the top level of `design/`; the approved v4 HTML mockup in the workspace is [pocketpal-liquid-glass-mockup-v4.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/transaction%20page/pocketpal-liquid-glass-mockup-v4.html) (`design/transaction page/pocketpal-liquid-glass-mockup-v4.html`), located alongside the Phase 1–6 v3 mockup. All visual geometry, materials, tokens, and interaction states below derive strictly from that v4 file combined with PocketPal's `DESIGN.md` and `frontend/DESIGN_LANGUAGE.md`.
- **Technology Baseline:** React `19.2`, Vite `6.4`, TypeScript `5.8`, Tailwind CSS `3.4.19` (`darkMode: 'class'`), unified `radix-ui` `^1.5.0`, `react-day-picker` `^9.14.0`, `date-fns` `^4.4.0`, `lucide-react` `^1.17.0`. Zero new npm dependencies and zero backend/database changes.

---

## 2. Current Implementation Findings

1. **Profile Menu ([AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) lines 491–508 & 553–642):**
   - Header avatar opens `<PopoverContent className="liquid-glass-strong w-80 bg-popover/90 p-0">`, which mixes low-opacity `--glass-bg-strong` (`73%` dark) and `bg-popover/90` over busy backgrounds, shows redundant `Joined ...` (`CalendarDays`) and `@username` lines, and places full-width outlined buttons instead of lightweight menu rows (`Settings >`, `Log out`).
   - Sidebar bottom user summary (`lines 491–508`) is a static `<div>`, whereas `v4.html` (`lines 876, 1301`) makes both header avatar and sidebar profile trigger interactive on `>= 768px` and uses a safe-area bottom sheet on `< 768px` (`lines 770–773`).

2. **Segmented Controls ([TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx) lines 1079–1108 vs [TransactionsPeriodControl.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsPeriodControl.tsx) lines 181–207):**
   - Both duplicate Tailwind classes independently using `rounded-[12px] p-[3px] gap-0.5` and `rounded-[9px]` pills instead of v4's `rounded-[14px] p-1 gap-[3px]` track (`shadow-[inset_0_1px_rgba(255,255,255,0.03)]`) and `rounded-[10px] min-h-[35px]` selected pill (`shadow-[inset_0_1px_rgba(255,255,255,0.12),0_2px_7px_rgba(0,0,0,0.12)]`).
   - Also note `TransactionsPage` type tabs on mobile `< 375px` (`320×568`) use `px-1.5 min-[375px]:px-2.5` inside `grid-cols-4`, which must remain tight without horizontal clipping.

3. **Active Filter Indicator ([TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx) lines 1131–1149 & [periodAndFilters.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/utils/periodAndFilters.ts) lines 225–234):**
   - On `< 768px`, the Filter button has fixed `w-[39px] h-[39px] p-0` with an inline `<Badge>` beside `<SlidersHorizontal />`, squishing icon and badge when `activeFilterCount > 0`.
   - Button styling stays neutral even when `activeFilterCount > 0`, and `aria-label` is static `"Open advanced filters"` rather than announcing active count.
   - `getAdvancedFilterCount(appliedFilters)` in `periodAndFilters.ts` excludes unapplied draft filters and reporting-period state, and is explicitly tested in `frontend/tests/transactionPeriodAndFilters.test.ts` line 115 (`applied` with all 6 fields -> `6`), so keeping that applied-filter counter contract preserves Phase 2 regression tests.

4. **Mobile Bottom Dock ([AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) lines 514 & 660–689):**
   - Dock uses `.liquid-glass.liquid-glass-refract` with `--glass-bg: rgba(36, 69, 54, 0.525)` (dark) and `rgba(255, 255, 255, 0.88)` (light), plus `text-muted-foreground` inactive labels—allowing underlying rows to wash through text/icons in Midnight Emerald.
   - Main wrapper bottom padding is `pb-[calc(6.25rem+env(safe-area-inset-bottom))]` (`100px`) vs v4's `136px` (`8.5rem`), giving insufficient scroll buffer below the last row when the dock (`bottom-[max(1.125rem,env(safe-area-inset-bottom))]`) or bulk toolbar is present.

5. **Bulk Action Toolbar ([TransactionsBulkBar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsBulkBar.tsx) lines 64–152 & [TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx) lines 1062–1215):**
   - `!w-fit !h-fit` in `TransactionsBulkBar.tsx` line 64 overrides `w-[calc(100%-28px)]`, while inline `Select all N matching`, full 3-column text buttons (`Category`, `Export`, `Delete`), and floating `-top-[38px]` `Clear` button crowd or overflow at `320px`.
   - When mobile users tap `Select` before tapping a row (`selectedCount === 0`), no `.selection-info` bar currently appears at the top of the feed with `Tap transactions to select` / `Select all N matching`.
   - `useUIStore.setMobileTransactionSelectionActive(isSelectionMode)` cleanly hides `<nav aria-label="Bottom navigation">` on mobile via `TransactionsPage.tsx` line 186 whenever selection mode is active.

6. **Date & Time Selection ([CreateTransactionModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/CreateTransactionModal.tsx) lines 648–687, [TransactionsDatePicker.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsDatePicker.tsx), [calendar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/ui/calendar.tsx)):**
   - Transaction Date and Time still render native `<Input type="date" />` and `<Input type="time" />`. An unused `TransactionsDatePicker.tsx` already exists using `Calendar` (`react-day-picker`) + `date-fns` + `Popover` (without mobile bottom `Sheet` support).
   - `calendar.tsx` uses Tailwind v4 variable shorthand (`size-(--cell-size)`, `rounded-(--cell-radius)`, `[--cell-size:--spacing(7)]`) that does not emit CSS utilities under Tailwind `3.4.19`.
   - `TransactionsPeriodControl.tsx` custom range also renders native `<Input type="date" />` (`lines 290, 312`). Because `TransactionsPeriodControl` itself opens in a `Popover`/`Sheet`, upgrading transaction modal Date/Time pickers first (and optionally exposing an inline/controlled non-nested calendar inside custom period later or carefully layered `Popover`) prevents nested-dismiss regressions.

7. **Dropdowns / Pick-Lists ([select.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/ui/select.tsx) lines 58–125 & consumers):**
   - `SelectContent` defaults to `position = "item-aligned"`, floating over the trigger (`data-[align-trigger=true]:animate-none`) instead of separating cleanly below/above (`position="popper"`).
   - `select.tsx` contains non-compiling Tailwind v4 utilities (`max-h-(--radix-select-content-available-height)`, `origin-(--radix-select-content-transform-origin)`, `h-(--radix-select-trigger-height)`, `min-w-(--radix-select-trigger-width)`, `data-open:*`, `data-closed:*`), breaking menu sizing, width matching, and animations under Tailwind `3.4.19`.
   - `SelectContent` uses `z-50`, tying with `DialogContent` / `SheetContent` (`z-50`), risking stacking ambiguity inside modals/drawers.
   - All 8 other `<SelectContent>` files across the app were inspected:
     - `CashFlowChartCard.tsx` (`align="end"`), `CategoryBreakdownChartCard.tsx` (`align="end"`), `DataTablePagination.tsx` (`align="end"` — narrow `72px` trigger with `2-digit` options where `min-w` + popper works cleanly if width >= content), `CreateAccountModal.tsx` (in `AppModal`), `CreateBudgetModal.tsx` (in `AppModal` with icon categories), `CategoriesSettingsPage.tsx` (modal/page triggers), plus the Transaction consumers (`CreateTransactionModal.tsx`, `TransactionsFiltersSheet.tsx`, `TransactionsBulkDialogs.tsx`).

---

## 3. Exact Affected Files

### Group A — Visual Refinements
- [index.css](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/index.css) — Add `.v4-dock-surface`, `.v4-profile-surface`, `.v4-segmented-track`, `.v4-segmented-pill`, `.v4-filter-btn-active` / `.v4-filter-badge` CSS tokens (plus `prefers-reduced-transparency` / `prefers-contrast` fallbacks).
- `frontend/src/components/ui/segmented-control.tsx` *(new tiny UI helper or export)* — Shared `SegmentedControl` / style helper unifying type tabs & period-mode tabs cleanly.
- [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) — Compact profile menu content, interactive sidebar footer trigger (`>= 768px`), mobile bottom-sheet profile menu (`< 768px`), stronger Liquid Glass dock material, and `pb-[calc(8.5rem+env(safe-area-inset-bottom))]` scroll clearance.
- [TransactionsPeriodControl.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsPeriodControl.tsx) — Adopt shared `SegmentedControl` geometry on `All time / Month / Custom`.
- [TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx) — Adopt shared `SegmentedControl` styling for `All / Income / Expense / Savings`, update `Filters` button with non-shifting top-right badge & active emerald outline + active `aria-label`, add mobile/tablet `.selection-info` selection header banner with `Select all matching` above `TransactionsActivityFeed`, and remove mobile dock overlap.
- [TransactionsBulkBar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsBulkBar.tsx) — Remove `!w-fit !h-fit`, switch mobile (`< 768px`) to compact flex row with icon-only action buttons + inline `X` cancel button, keep tablet compact layout, and preserve desktop icon + text labels (`Category`, `Export`, `Delete`, `Select all matching`, clear control).

### Group B — Input Interactions
- [calendar.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/ui/calendar.tsx) — Fix Tailwind v4 utility syntax to valid Tailwind `3.4` arbitrary CSS variable classes (`size-[var(--cell-size)]`, `rounded-[var(--cell-radius)]`, `data-[selected-single=true]:...`, etc.) and apply v4 styling cleanly.
- [TransactionsDatePicker.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsDatePicker.tsx) — Upgrade to adaptive `Popover` (`>= 768px`, `z-[60]`) / bottom `Sheet` (`< 768px`) wrapping themed `<Calendar>`, localized label (`dd MMM yyyy`), `Today` quick footer button, focus return, and `YYYY-MM-DD` contract.
- `frontend/src/features/transactions/components/TransactionsTimePicker.tsx` *(new)* — Adaptive `Popover` (`>= 768px`, `z-[60]`) / bottom `Sheet` (`< 768px`) 3-column Hour (`01–12`), Minute (`00–59`), `AM`/`PM` picker with auto-scroll to active option, `Use current time`, and `Set time`, serializing to existing `HH:mm` 24-hour string (`timeFormat` utilities tested independently).
- `frontend/src/features/transactions/utils/timePicker.ts` *(new pure helper)* — Pure `formatTimeDisplayLabel(hhmm)`, `parseTime24To12Parts(hhmm)`, `composeTime24From12Parts(hour, minute, ampm)` helpers cleanly unit-testable in Node `--test`.
- [CreateTransactionModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/CreateTransactionModal.tsx) — Swap native `<Input type="date">` & `<Input type="time">` for `<TransactionsDatePicker>` & `<TransactionsTimePicker>`, and apply scoped `popper` `TransactionsSelectContent` props (`position="popper"`, `sideOffset={6}`, `z-[60]`, v4 option highlights) for Account, Category, and Destination selects.
- [TransactionsFiltersSheet.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsFiltersSheet.tsx) — Apply scoped `popper` positioning (`position="popper"`, `sideOffset={6}`, `z-[60]`) and v4 styling on Type, Source, Account, and Category selects.
- [TransactionsBulkDialogs.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionsBulkDialogs.tsx) — Apply scoped `popper` positioning and v4 menu styling on `BulkCategoryDialog`'s New category select.
- [select.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/ui/select.tsx) *(scoped / carefully repaired)* — Fix non-compiling Tailwind v4 syntax (`[--radix-select-*]`) AND bump overlay `z-[60]` safely while keeping default `position="item-aligned"` OR providing an explicit `variant="v4"` / `position="popper"` opt-in prop (`surfaceVariant?: "default" | "v4"`) so untouched consumers (`DataTablePagination` compact `72px` trigger, charts, Settings) are never altered unexpectedly unless explicitly opted in.
- [index.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/index.ts) — Export `TransactionsTimePicker`.
- **Unit Tests (`frontend/tests/`):** Add pure unit test coverage for `timePicker.ts`, `TransactionsDatePicker` date parsing/formatting, and active filter / segmented control / bulk scope state helpers.

---

## 4. Reusable Component & Architecture Strategy

- **No Shared UI Rewrite Risk:** Instead of globally altering `select.tsx`'s `position="item-aligned"` default across 5 untouched routes, fix broken Tailwind v4 variable classes in `select.tsx` (fixing `data-[state=open]`/`[var(--radix-select-*)]` safely for everyone) and add opt-in v4 menu styling + `position="popper"` (or a scoped `TransactionsSelect` / `surface="glass"` prop on `SelectContent` & `SelectTrigger`) applied explicitly to `CreateTransactionModal`, `TransactionsFiltersSheet`, and `TransactionsBulkDialogs`.
- **Unified Segmented Control Primitive:** Create `<SegmentedControl>` (or shared class constants `SEGMENTED_TRACK_CLASS` + `SEGMENTED_ITEM_CLASS` backed by `.v4-segmented-*` CSS in `index.css`) rather than rewriting existing Radix `ToggleGroup` accessibility semantics vs button tabs. `TransactionsPage` keeps Radix `<ToggleGroup type="single">` styled with `.v4-segmented-track` / `.v4-segmented-item`; `TransactionsPeriodControl` keeps `role="tablist"` mode buttons with identical `.v4-segmented-track` / `.v4-segmented-item` styling. State stays 100% decoupled.
- **Adaptive Popover/Sheet Overlay Wrapper for Date & Time:** Both `TransactionsDatePicker` and `TransactionsTimePicker` branch cleanly on `useMediaQuery("(max-width: 767px)")`: `<Popover>` (`z-[60]`, `collisionPadding={12}`, `sideOffset={6}`) on `>= 768px`, and `<Sheet side="bottom">` (`rounded-t-[26px]`, drag handle, `z-[60]`, safe-area padding) on `< 768px`, matching `TransactionsPeriodControl` and `v4.html` lines 770–775.

---

## 5. Seven Component-Level Refinements (Detailed Spec Mapping)

1. **Profile Menu (`AppShell.tsx` + `index.css`):**
   - Triggers: Top-right avatar button (`aria-label="Open profile menu"`) on all viewports + bottom sidebar user row button (`>= 768px`). Clicking either opens the profile overlay anchored near the activating trigger (two lightweight `Popover` instances sharing one `<ProfileMenuBody>` renderer + shared `<Sheet side="bottom">` on `< 768px` triggered from header avatar, ensuring native Radix focus return to the exact clicked trigger).
   - Appearance: `.v4-profile-card` (`width: 285px` on desktop/tablet, `w-full rounded-t-[26px]` on mobile), `linear-gradient(140deg, color-mix(in srgb, var(--surface-solid) 93%, var(--v3-accent) 7%), var(--surface-solid))`, `backdrop-blur-[28px] saturate-[145%]`, `rounded-[21px]`, header row with `45px × 45px` `rounded-[15px]` emerald avatar tile + truncated `displayName` (`13px` bold) + `email` (`11px` muted). Remove `Joined` and `@username`.
   - Actions: `1px` `border-stroke` divider, `Settings` row (`min-h-[42px] rounded-[12px]`, left `Settings` icon, right `ChevronRight`), `Log out` row (`text-destructive hover:bg-destructive/10`). Preserve `isProfileLoading`, `profileLoadError`, and `logoutError` banners cleanly.

2. **Transaction Type Segmented Control (`TransactionsPage.tsx` + `TransactionsPeriodControl.tsx`):**
   - Track: `rounded-[14px] border border-stroke bg-background-alt p-1 gap-[3px] shadow-[inset_0_1px_rgba(255,255,255,0.03)]`.
   - Item: `min-h-[35px] rounded-[10px] font-bold text-[11px] transition-[background-color,color,box-shadow] duration-200`. Selected pill: `bg-raised text-foreground shadow-[inset_0_1px_rgba(255,255,255,0.12),0_2px_7px_rgba(0,0,0,0.14)]`. Unselected: `text-muted-foreground hover:text-foreground`.
   - On `< 375px` (`320px`), `All / Income / Expense / Savings` sits inside `grid-cols-4` with `px-1 min-[375px]:px-2.5` so all four labels remain single-line and legible without overflow.

3. **Active Filter Indicator (`TransactionsPage.tsx`):**
   - Neutral resting button: `h-[39px] min-w-[40px] w-[40px] md:w-auto md:px-3 rounded-[12px] border border-stroke-strong bg-background-alt text-soft relative overflow-visible`.
   - Active (`activeFilterCount > 0`): `border-v3-accent bg-chip text-v3-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--v3-accent)_16%,transparent),0_0_0_3px_color-mix(in_srgb,var(--v3-accent)_10%,transparent)]`.
   - Focus separation: `:focus-visible` uses high-contrast offset outline (`focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-0` cleanly distinct from inset border halo).
   - Corner counter pill: rendered outside internal flex width via `absolute -top-[7px] -right-[7px] z-[2] grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-background bg-v3-accent px-1 text-[10px] font-extrabold leading-none text-v3-accent-foreground shadow-[0_2px_7px_rgba(0,0,0,0.28)] pointer-events-none`.
   - `aria-label`: `activeFilterCount > 0 ? \`Advanced filters, ${activeFilterCount} active\` : "Open advanced filters"`.

4. **Stronger Liquid Glass Bottom Dock (`AppShell.tsx` + `index.css`):**
   - Tokens: Light `--dock-bg: rgba(245, 250, 247, 0.96)`, `--dock-active: #d6efe0`, `--dock-border: rgba(69, 114, 87, 0.285)`; Dark `--dock-bg: rgba(20, 44, 32, 0.96)`, `--dock-active: rgba(114, 220, 157, 0.20)`, `--dock-border: rgba(162, 235, 186, 0.34)`.
   - Surface: `linear-gradient(145deg, rgba(255,255,255,0.125) 0%, transparent 33%, rgba(255,255,255,0.03) 100%), var(--dock-bg)`, `backdrop-filter: blur(32px) saturate(130%)`, dark box-shadow `inset 0 1px rgba(255,255,255,0.24), 0 20px 45px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.03)`.
   - Tab buttons: inactive `text-soft hover:text-foreground`, `size-5` (`20px`) icon, `text-[10px]` `font-bold`; active `bg-[var(--dock-active)] text-v3-accent shadow-[inset_0_1px_var(--stroke-strong)]`.
   - Content wrapper clearance on `< 768px`: `pb-[calc(8.5rem+env(safe-area-inset-bottom))]` (`136px` + safe area), dock anchored `bottom-[max(1.125rem,env(safe-area-inset-bottom))]` (`18px` + safe area). Accessibility fallback drops `backdrop-filter: none` and switches to `var(--surface-solid)`.

5. **Bulk Action Toolbar & Mobile Selection Banner (`TransactionsBulkBar.tsx`, `TransactionsPage.tsx`):**
   - Mobile Selection Scope Banner in `TransactionsPage.tsx`: shown above `TransactionsActivityFeed` when `(isSelectionMode || selectedCount > 0)` below `xl:` (`md:` and mobile): `<div className="mb-3 flex min-h-[40px] items-center justify-between gap-2 rounded-[13px] border border-stroke-strong bg-chip px-3 py-2 text-[11px] text-soft xl:hidden">` displaying `{selectedCount > 0 ? \`${selectedCount} selected\` : "Tap transactions to select"}` on the left and `All matching selected` or `<button>Select all {total} matching</button>` on the right.
   - `TransactionsBulkBar.tsx`:
     - Remove `!w-fit !h-fit`!
     - Mobile (`< 768px`): single `flex items-center gap-1.5 w-[calc(100%-24px)] max-w-[440px] rounded-[20px] p-2.5 bottom-[max(0.8125rem,env(safe-area-inset-bottom))]`.
     - Count column: `min-w-0 flex-1 px-0.5`; subtitle `hidden min-[360px]:block md:block` so `320px` has generous room.
     - `Select all matching` inline scope button in bar: `hidden md:flex` (since mobile `< 768px` uses the top banner).
     - Action buttons (`Category`, `Export`, `Delete`): on mobile (`< 768px`), icon-first square/rounded tiles (`h-[41px] w-[39px] max-[359px]:w-[34px] p-0 rounded-[12px]`, accessible `aria-label` + tooltip via `title`/`Tooltip`, `<span className="sr-only xl:not-sr-only ...">`). Wait: on tablet (`768px–1279px`), use icon-only (`w-[39px] h-[39px] p-0 md:inline-flex xl:w-auto xl:px-3`) or check `1024px+`: prompt says *"Preserve desktop/tablet text labels where space permits."* We can hide labels `< 1024px` (`md:w-[39px] lg:w-auto lg:px-2.5 xl:px-3`) so `768px` iPad portrait fits cleanly with `74px` sidebar rail while `1024px+` iPad landscape & Desktop show full text labels (`Category`, `Export`, `Delete`)!
     - Cancel button: inline inside the flex bar on all breakpoints (`h-[41px] w-[34px] max-[359px]:w-[31px] md:h-[39px] md:w-auto md:px-2.5 rounded-[11px] border border-stroke-strong bg-raised md:border-0 md:bg-transparent`) rendering `<X className="size-4" aria-hidden />` on `< 1024px` and `"Clear"` / `<X>` cleanly with zero `-top-[38px]` floating overhang!

6. **Date & Time Pickers (`TransactionsDatePicker.tsx`, `TransactionsTimePicker.tsx`, `CreateTransactionModal.tsx`):**
   - `TransactionsDatePicker`: trigger matches `.pick-trigger` (`h-11 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-xs justify-start gap-2`, leading `CalendarIcon` in `text-v3-accent`, truncated `dd MMM yyyy` display, trailing `ChevronDown`), opening themed `<Calendar>` inside `PopoverContent` (`z-[60]`, `w-[334px] max-w-[calc(100vw-24px)]`, `.v3-period-popover` glass fill, `align="start"`, `sideOffset={6}`) on `>= 768px` or bottom `SheetContent` (`z-[60]`) on `< 768px`. Includes header `Transaction date`, `<Calendar>` grid (`react-day-picker` keyboard support + custom v4 circular/rounded-`11px` selected pill + `today` emerald dot indicator), and footer (`Choose any date` + `Today` button). Underlying value stays `YYYY-MM-DD`.
   - `TransactionsTimePicker`: trigger matches `.pick-trigger` (leading `Clock` icon in `text-v3-accent`, formatted `hh:mm AM/PM` via `formatTimeDisplayLabel`, trailing `ChevronDown`), opening 3 scrollable columns (`Hour` `01..12`, `Minute` `00..59`, `Period` `AM|PM`) inside `PopoverContent` (`>= 768px`, `z-[60]`, `w-[334px]`) or bottom `SheetContent` (`< 768px`, `z-[60]`). Draft state adjusts independently until `Set time` is clicked (or `Use current time` updates draft to `now`), keeping `Cancel`/dismiss non-destructive and `form.timeValue` always `HH:mm`. Active selected item scrolls into view on open (`scrollIntoView({ block: "center" })`).

7. **Scoped Dropdowns / Pick-Lists (`select.tsx` + `CreateTransactionModal.tsx`, `TransactionsFiltersSheet.tsx`, `TransactionsBulkDialogs.tsx`):**
   - Fix Tailwind v3 classes in `select.tsx`: replace `max-h-(--radix-select-content-available-height)` -> `max-h-[var(--radix-select-content-available-height)]`, `origin-(--radix-select-content-transform-origin)` -> `origin-[var(--radix-select-content-transform-origin)]`, `h-(--radix-select-trigger-height)` -> `h-[var(--radix-select-trigger-height)]`, `min-w-(--radix-select-trigger-width)` -> `min-w-[var(--radix-select-trigger-width)]`, `data-open:` -> `data-[state=open]:`, `data-closed:` -> `data-[state=closed]:`, and raise overlay z-index to `z-[60]`.
   - Introduce opt-in `surface="v4"` (or explicit `position="popper"` + `sideOffset={6}` + `collisionPadding={12}` + `.v4-select-trigger` / `.v4-select-content` / `.v4-select-item` classes) on all Account, Category, Destination, Source, Type, and Bulk Category selects so:
     - Trigger has `min-h-[44px]` (`h-11`), `rounded-[14px]` (`rounded-[12px]`), `bg-background-alt`, open border `data-[state=open]:border-v3-accent data-[state=open]:ring-2 data-[state=open]:ring-v3-accent/15`.
     - Content uses `position="popper"`, `sideOffset={6}`, `collisionPadding={12}`, `rounded-[19px]`, `border-stroke-strong`, `.v3-period-popover` / `--surface-solid` backdrop, `w-[var(--radix-select-trigger-width)] min-w-[230px] max-w-[calc(100vw-22px)]`, `Viewport` `max-h-[260px] overflow-y-auto p-1.5`.
     - Items use `min-h-[43px] rounded-[12px] px-3 py-2.5 text-xs font-semibold`, selected highlight `data-[state=checked]:bg-chip data-[state=checked]:border data-[state=checked]:border-stroke-strong data-[state=checked]:text-foreground data-[state=checked]:font-bold`, checkmark icon `text-v3-accent`.
     - On mobile `< 768px`: keep `max-h-[220px]` + collision shifting (or optional compact `avoidCollisions={true}`) so `Select` never traps focus underneath parent `SheetContent` scroll containers while retaining native Radix typeahead, arrow keys, and `role="listbox"` semantics cleanly inside `SheetContent`.

---

## 6. Responsive Matrix & Visual Acceptance Criteria

| Viewport | Profile Menu | Nav / Dock | Type Tabs | Filter Badge | Bulk Toolbar | Pickers & Dropdowns |
|---|---|---|---|---|---|---|
| `320×568` | Bottom sheet (`85dvh` max, no clip) | Dock `96%` opacity, `136px`+SA padding | 4 single-line tabs, uniform v4 pills | `40×39px` icon btn + corner counter inside frame | Top selection banner + `w-[calc(100%-24px)]`, `34px` icons + `X` | Bottom sheets (`z-[60]`), `>= 44px` triggers, `max-h-[220px]` popper menus |
| `375×812`, `390×844`, `430×932` | Bottom sheet | Same + SA inset `>= 18px` | Even `grid-cols-4` | Corner counter `-top-[7px] -right-[7px]` | Top banner + `39px` icons + `X` | Same without horizontal scroll |
| `768×1024`, `820×1180` | `285px` Popover from avatar or rail orb | Collapsed `74px` sidebar rail (dock hidden) | Desktop/tablet pill sizing | Corner counter beside `"Filters"` | Icon-only bar centered (`left: calc(50% + 37px)`), top banner optional | Anchored Popover (`z-[60]`), collision padded `12px` |
| `1024×768` | Same (`285px` Popover) | `74px` rail / expandable `>= 1280` | Same | Same | Full text labels fit (`1024px+`) | Anchored Popover (`334px`) + `popper` menus |
| `1280×800`, `1440×900`, `1920×1080` | Same (`285px` Popover from header or sidebar bottom) | Full `246px` sidebar | Same | Same | Full desktop text labels + inline `Select all matching` + Clear | Same, tested inside centered Dialog + side Sheet |

---

## 7. Risks, Accessibility & Verification Strategy

- **Risks -> Mitigations:**
  1. **Stacked Radix Layers (`Dialog` / `Sheet` + `Popover` / `Select`):** Radix `modal={true}` dialogs lock `pointer-events: none` on `<body>`. Portaled `PopoverContent` / `SelectContent` MUST have higher z-index (`z-[60]`) AND inside scrollable `<SheetContent>` / `<DialogContent>`, wheel scrolling inside `TimePicker` / `SelectViewport` works naturally when portals render inside `document.body` outside parent `overflow-y: auto`. Test mouse-wheel & touch-drag inside open `CreateTransactionModal`!
  2. **`TransactionsPeriodControl` Nested Date Input:** Leave `TransactionsPeriodControl` Custom range `From` / `To` dates cleanly isolated from Popover-inside-Popover dismissal issues OR only swap them if tested with nested `Popover` dismissal; primary target for v4 §7 is Transaction Date/Time (`CreateTransactionModal`), preserving exact period validation.
  3. **Shared `select.tsx` Regressions:** Only fix broken Tailwind v3 bracket syntax and z-index globally, while scoping `position="popper"` + v4 padding/radius styling cleanly to explicit `variant="v4"` / `position="popper"` consumers unless verified across `DataTablePagination` (`72px` narrow trigger), Chart cards, Accounts, Budgets, and Categories.
  4. **Bulk `all_matching` Semantics & Financial Integrity:** All ID/scope selection state (`selectionScope`, `excludedIds`, `clearSelection`), `409` concurrency checks, linked transfer/amortization guards, and server CSV export remain untouched in hook/service layers.
  5. **Focus & Escape Precedence:** Pressing `Escape` inside an open Date/Time Popover/Sheet or Profile Sheet closes only the top-most overlay and returns focus to its exact trigger, not closing the underlying `CreateTransactionModal` (verified via Radix nested modal handling and `TransactionsPage` Escape guard).

- **Screenshot & Automated Verification Strategy:**
  - **Unit Tests:** `npm test --prefix frontend` (including new `timePicker.test.ts` covering midnight `00:00`, noon `12:00`, `12:30 AM`/`PM`, `20:15`, invalid fallback, and `TransactionsPeriodAndFilters`/`TransactionsBulkSelection` suites) and `npm test --prefix backend` (regression check).
  - **Static Checks:** `npm run typecheck --prefix frontend`, `npm run build --prefix frontend`, scoped ESLint `--max-warnings 0` on all modified/new files (re-checking `DataTablePagination` / shared consumers too).
  - **Visual & Keyboard QA Matrix:** Side-by-side comparison of live `/transactions` vs `design/transaction page/pocketpal-liquid-glass-mockup-v4.html` across all 10 viewports in **Midnight Emerald** and **Frosted Pearl**, verifying `scrollWidth <= innerWidth`, interactive tour parity for all 7 refinements, keyboard navigation (Tab, Shift+Tab, ArrowUp/Down/Left/Right in Calendar & Select, Escape stack), focus rings distinct from active filter border, `prefers-reduced-motion`, `prefers-reduced-transparency`, and `prefers-contrast`.
