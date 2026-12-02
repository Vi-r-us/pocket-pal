# Design

## 1. Context & Existing Workflow Analysis

See [proposal.md](./proposal.md) for motivation. Inspection of the live codebase and backend service reveals the exact current state and several concrete discrepancies to resolve in Phase 3:

1. **Current 3-Step Composer & Validation Gaps ([CreateTransactionModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/CreateTransactionModal.tsx)):**
   - Desktop uses a vertical 3-tab `Tabs` (`Details` -> `More details` -> `Review`) inside `AppModal` (`sm:max-w-lg`), while `< md` hides the tabs and renders `detailSection` + `moreDetailsSection` stacked with a direct Save CTA (skipping `Review` entirely on mobile).
   - Desktop users can click `"Review"` directly on `TabsList` without triggering `validateStep(...)` (`onValueChange` sets `step` blindly), allowing incomplete fields until clicking Submit.
   - `parseMajorAmountToMinor` / `toMajorAmountString` hardcodes division/multiplication by `100` rather than honoring currency minor units (`getCurrencyMinorExponent`).
   - Closing via `Cancel`, `Escape`, or backdrop click discards edits silently with no dirty-state confirmation.
2. **Backend Edit Restrictions Not Enforced Cleanly in UI ([transaction.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/transaction.service.js#L807-L878)):**
   - **Mirror transfer legs (`metadata.transfer_leg === "mirror"`):** `updateTransaction` rejects ANY update with HTTP `400` (`"Transfer mirror transactions cannot be edited directly"`). Current UI does not disable editing or show guidance on mirror rows.
   - **Primary internal transfers (`metadata.savings_mode === "transfer" && metadata.destination_account_id != null`):** `assertTransferEditableFields` rejects `PATCH` if ANY of `account_id`, `amount_minor`, `currency`, `type`, `category_id` are present in the request body. Current `CreateTransactionModal` sends all of them unconditionally on edit, failing `PATCH`.
   - **Amortized (spread) expenses (`metadata.amortization?.group_id != null`):** `assertAmortizationEditableFields` rejects `PATCH` if ANY of `account_id`, `amount_minor`, `currency`, `type`, `category_id`, `amortization_months` are present. Current `CreateTransactionModal` locks none of them on edit and fails `PATCH` when submitted.
   - **Savings edits (allocate / external transfer):** `updateTransactionSchema` does not accept `savings_mode` or `destination_account_id`; switching an existing savings entry into an internal transfer pair on edit is unsupported.
3. **Desktop Row Inspection Gap ([TransactionsPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/TransactionsPage.tsx), [DataTableBase.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/data-table/DataTableBase.tsx)):**
   - `TransactionsActivityFeed` invokes `handleSelectFeedRow` (`setSelectedDetailId` + `setIsDetailSheetOpen(true)` below `768px`), updating `TransactionInspectorPanel` on iPad (`768px–1279px`) and opening `TransactionDetailSheet` on iPhone (`< 768px`).
   - On Desktop (`>= 1280px`), `DataTableBase` has no row-click or keyboard row-activation callback (`onRowClick`), and `TransactionDetailSheet` uses `side="bottom"` only.

### Mockup vs. Backend Conflict Matrix

| Topic | HTML Mockup (`pocketpal-liquid-glass-mockup-v3.html`) | Actual Backend / Phase 3 Rule | Plan Resolution |
| --- | --- | --- | --- |
| Spread months limit | Allows `max="36"` | Joi validator caps `amortization_months` at **`1..24`** | Enforce `min=1, max=24` cleanly |
| Edit locks | Locks `type` and `savingsMethod` for all edits | Ordinary records allow editing `type/account/category/amount` via atomic balance delta repricing; **internal transfers** and **spread expenses** lock `account_id/amount_minor/currency/type/category_id`; **mirror legs** block editing entirely | Honor exact backend rules: allow safe edits on ordinary entries, lock & omit immutable fields from `PATCH` on internal transfers & spread slices, and block direct edit on mirror legs |
| Notes format | `contenteditable` rich HTML (`MAX_NOTES = 4000`) | Plain `description` (`Payee (notes)`, 120-char notes) per Phase 3 exclusion (`rich-text notes` belongs to Phase 4) | Keep plain-text Title/Payee + `<textarea>` Notes (`120` chars) serialized into `description`; display parsed title/notes cleanly in Inspector |
| Bulk actions / Demo | Tablet/Mobile `Select` mode + Category/CSV `.bulk-bar` + `Simulate` | Phase 5 scope & no fictional demo data | Keep Phase 1 selection checkboxes & bulk delete bar unchanged; omit Category/CSV bulk & `Simulate` |
| Desktop Inspector | Table row click opens detail sheet (`side="bottom"` modal) | Desktop (`>= 1280px`) preserves full-width table + contextual v3 details view | Open right-side Liquid Glass inspector `Sheet` (`side="right"`, `420px`) on Desktop row activation; keep sticky `TransactionInspectorPanel` on iPad and bottom `TransactionDetailSheet` on iPhone |

## 2. Goals / Non-Goals

**Goals:**
- Unify desktop, iPad, and iPhone transaction inspection around a single shared detail/action model honoring mirror-leg and locked-record rules.
- Replace the 3-step `CreateTransactionModal` with the v3 two-stage (`1 Details — 2 Review`) flow consistently across Desktop, iPad, and iPhone, with Liquid Glass styling matching `pocketpal-liquid-glass-mockup-v3.html`.
- Eliminate backend `400` failures when editing linked transfers or amortized expense slices by locking & omitting immutable fields on `PATCH`.
- Protect users against invalid submissions, accidental double submissions, and silent loss of unsaved form changes.

**Non-Goals:**
- Rich-text HTML purchase notes editor, sanitizer, or separate notes table/API (Phase 4).
- Multi-select mobile/tablet mode toggle, bulk category edit, or CSV export (Phase 5).
- Modifying any Express route, controller, service, Sequelize model, or database migration in `backend/`.
- Adding npm dependencies (`AlertDialog` vs existing `AppModal`/`Dialog`: check if `dialog` / `AppModal` suffices cleanly without installing packages).

## 3. Proposed Component Architecture & Decisions

### D1. Proposed Component & Helper Breakdown
- **`frontend/src/features/transactions/utils/transactionForm.ts` (New pure domain module):**
  - Description serialization helpers moved/exported cleanly for testing: `parseDescriptionParts(description)` and `buildDescription(payee, notes)`.
  - Edit-constraint inspector/form classifiers:
    - `getTransactionEditConstraints(transaction)`: returns `{ isMirrorLeg: boolean; isInternalTransfer: boolean; isExternalTransfer: boolean; isAmortizedSlice: boolean; areCoreFinancialFieldsLocked: boolean; lockReason: string | null }`.
  - Currency-aware major ↔ minor conversion reusing `getCurrencyMinorExponent(currencyCode)` from `periodAndFilters.ts` (so zero-decimal / 2-decimal / 3-decimal currencies scale accurately without breaking `100` defaults).
  - Pure Stage 1 validation (`validateTransactionDetailsStep(form, constraints)`) and backend-safe payload builder (`buildTransactionMutationPayload(form, mode, initialTransaction, accountCurrencyCode)`): ensures locked fields are **omitted** from `PATCH` for internal transfers and amortized slices.
  - Pure amortization schedule preview (`computeAmortizationPreview(amountMinor, dateValue, months, currencyCode)`) and next-month accounting date helpers (`buildAccountingDate`, `isNextMonthAttribution`), plus plain-language financial effect builder (`describeReviewFinancialEffects(...)`).
  - Dirty comparison (`isTransactionFormDirty(initialForm, currentForm)`) returning boolean for unsaved-changes guardrails.
- **`frontend/src/features/transactions/utils/presentation.ts` (Targeted refinement):**
  - Ensure `formatMinorCurrency` / `formatSignedMinorCurrency` respect `getCurrencyMinorExponent(currency)` cleanly while preserving existing `en-IN` / `Intl.NumberFormat` output for 2-decimal currencies.
- **`frontend/src/features/transactions/components/TransactionInspectorDetails.tsx` (New shared inner view):**
  - Renders the shared v3 detail anatomy (`inspector-eyebrow`, `56px` category icon tile, title, parsed plain-text notes card if present, large `tabular-nums` signed amount, semantic badges, `Type / Category / Account / Date & Time / Source / Budget month / Destination / Spread schedule` metadata rows, plus `Mirror leg` info banner when applicable, and `Duplicate`, `Edit`, `Delete transaction` action bar).
- **Responsive Inspector Strategy (3 viewports):**
  - **Desktop (`>= 1280px`):** `TransactionDetailSheet` uses `useMediaQuery("(min-width: 1280px)")` to adapt between `side="right"` Liquid Glass drawer (`420px`, `.v3-filter-drawer`, round header `X` close button) on Desktop and `side="bottom"` native-style bottom sheet on iPhone (`< 768px`).
  - **iPad (`768px–1279px`):** `TransactionInspectorPanel` remains mounted inline as the sticky right-hand split-view column (`hidden md:block xl:hidden`), updated cleanly with `TransactionInspectorDetails` (adding parsed notes display + mirror-leg guard + disabled `Edit` state cleanly).
  - **iPhone (`< 768px`):** `TransactionDetailSheet` renders the compact `85dvh` Liquid Glass bottom sheet (`Done` + `Edit transaction` footer, `Duplicate` + `Delete` secondary row).
  - **Rationale vs Alternative:** Opening a right-side `Sheet` on Desktop preserves Phase 1's full-width 7-column table while delivering full v3 detail inspection and keyboard accessibility (`Escape` closes drawer and returns focus cleanly to the activated row!).

### D2. Inspector State & Row-Activation Strategy
- Extend `DataTableBaseProps<TData, TValue>` in `DataTableBase.tsx` with optional, backwards-compatible props:
  - `onRowActivate?: (row: TData) => void`
  - `getRowAriaLabel?: (row: TData) => string`
- Inside `DataTableBase`, when `onRowActivate` is provided:
  - Clicking `<TableRow>` checks `!event.target.closest('button, a, input, [role="checkbox"], [role="menuitem"], label')` before invoking `onRowActivate(row.original)` so checkboxes and `TransactionRowActions` `...` menus never accidentally trigger row inspection.
  - Rows get `tabIndex={0}`, `role="button"` (Wait: per WCAG, `<tr role="button">` alters table grid semantics for screen readers; better alternative: place `onClick` on `TableRow` with `cursor-pointer` + an accessible inspect trigger/description cell focus button OR `aria-label` action button in description / `onKeyDown` on focusable `TableRow`? Let's check `.cursor/rules/frontend-accessibility.mdc`: `"Use <button> for actions... If a non-interactive element is clickable, it must include role='button', tabIndex={0}, aria-label, onClick and onKeyDown handlers (Enter/Space)"` — wait: inside a `<table>`, adding a dedicated visually-integrated `<button>` or making the row focusable with `tabIndex={0}` and `onKeyDown` (`Enter`/`Space`) + `aria-label` without breaking `<td>` checkbox navigation! Specifically: on `<TableRow>`, only set `onKeyDown` for `event.target === event.currentTarget` (the `<tr>` itself) when `Enter` or `Space` is pressed, plus `tabIndex={0}` and `aria-label`, while keeping interactive `Checkbox` and `TransactionRowActions` inside `<td>` stopping propagation!).
  - On Desktop (`>= 1280px`), `handleSelectTableRow(row)` sets `selectedDetailId(row.transaction_id)` and opens the Desktop right-side `TransactionDetailSheet`.
  - On `TransactionRowActions` (`...` menu), accept optional `isEditDisabled?: boolean` (for mirror transfer legs) so clicking `"Edit"` on a mirror leg is either disabled with clear label/tooltip `"Managed on primary transfer"` instead of triggering a failing edit modal, while `"Clone"` and `"Delete"` stay enabled.
  - Whenever rows refresh, delete completes, or `selectedDetailId` falls out of `rows`, `activeInspectorRow` falls back cleanly (`rows.find(...) ?? rows[0] ?? null`), and `TransactionsPage` already closes `isDetailSheetOpen` on page/filter/period changes cleanly.

### D3. Reusable Two-Stage Composer & Responsive Modal/Sheet Strategy
- **Two Stages Across All Viewports (`Stage 1: Details` -> `Stage 2: Review`):**
  - Replace the 3-step `Tabs` completely with controlled `stage: "details" | "review"` across Desktop, iPad, **and iPhone** (fixing the existing mobile bug where Review was bypassed completely!).
  - Render the v3 header (`entry-mark` circular/rounded icon + mode title `"Add Transaction" | "Edit Transaction" | "Clone Transaction"` + `"Step 1 of 2"` / `"Step 2 of 2"` subtitle + circular `X` close button) and the horizontal `1 Details — 2 Review` stepper (`entry-stepper`).
  - **Stage 1 Layout (`Details`):**
    1. Segmented `Expense | Income | Savings` tabs (`.entry-type-tabs`, semantic intent highlight + lock message when `areCoreFinancialFieldsLocked` in edit mode).
    2. Centered Hero `.amount-entry` card: large `tabular-nums` major-unit decimal input + currency badge derived from selected `Account` (or `"Select account"` hint). Read-only/locked styling when `areCoreFinancialFieldsLocked` in edit mode.
    3. 2-column grid (`grid-cols-1 sm:grid-cols-2`): `Account` (`Select`) and type-filtered grouped `Category` (`Select`).
    4. `Transaction title / Payee` input (`maxLength={80}`) + helper hint keeping short titles separate from notes.
    5. 2-column `Date` & `Time` inputs (`.v3-date-input` honoring dark/light native picker chrome).
    6. **Contextual Type-Specific Options:**
       - `Savings`: Segmented `Saving method` (`Allocate on this account` vs `Transfer to another account`) + conditional same-currency active `Destination account` select (`External / elsewhere` default). Note in `edit` mode: lock `Saving method` & `Destination account` when internal transfer (or lock converting non-transfer savings into an internal transfer on edit since `PATCH` does not create mirror legs!), explaining clearly why.
       - `Expense` (`mode !== "edit"`): Collapsible or inline contextual `"More options · budget attribution"` card with `Spread over months` (`1–24`) + live calculated per-month preview & start–end month range. On `edit` of an amortized slice (`Spread X/Y`): display a clear read-only info card stating spread schedule (`Spread X/Y`, total original minor/currency) and why amount/account/category/months are locked.
       - `Income`: Contextual `"More options · budget attribution"` card with `Count toward next month` shadcn `Checkbox` + dynamic target month preview (`accounting_date = YYYY-MM-01` of following month). Note: Auto-expand contextual options when `amortizeMonths > 1`, `countTowardNextMonth`, or editing an amortized/savings record so hidden defaults are never overlooked!
    7. Plain-text `Notes (optional)` `<textarea>` (`maxLength={120}` with live counter `X/120`, zero rich-text toolbar/HTML).
  - **Stage 2 Layout (`Review`):**
    - Large centered signed `tabular-nums` amount display matching transaction intent color.
    - Clean summary card (`Mode`, `Type`, `Account`, optional `Destination`, `Category`, `Title`, `Date & Time`, and `Notes` preview card when notes are non-empty).
    - **Honest Financial Effects Card (`outcome-card`):** Explains account balance delta, transfer invariance ("Internal transfer between accounts — excluded from income/expense budgets"), external savings outflow, income month attribution, or amortized spread attribution ("Full amount deducts from {account} immediately; budget attribution spreads across {N} monthly slices") accurately matching `transaction.service.js`.
    - Error banner + sticky footer (`Back` returning to Stage 1 preserving all inputs + primary CTA `"Save Transaction"` / `"Save Changes"` / `"Create Clone"` with `Loader2` spinner while `isSubmitting`).
- **Responsive Shell Switching (`useMediaQuery("(max-width: 767px)")`):**
  - **`>= 768px` (Desktop & iPad):** Rendered via Radix `Dialog` (`DialogContent` styled with `.v3-modal-glass` / Liquid Glass elevated card matching `entry-sheet` proportions: `md:max-w-[540px] xl:max-w-[560px] max-h-[88dvh] flex flex-col p-0 overflow-hidden` with `md`/`iPad` >= 44px touch targets).
  - **`< 768px` (iPhone):** Rendered via Radix `Sheet side="bottom"` (`.v3-filter-drawer` / `entry-sheet`: `data-[side=bottom]:h-[91dvh] max-h-[91dvh] rounded-t-[28px] rounded-b-none flex flex-col p-0` with top drag handle, sticky header, `flex-1 overflow-y-auto` form body with `scroll-mb-24`, and sticky `shrink-0` footer with `pb-[max(1rem,env(safe-area-inset-bottom))]`).
- **Unsaved-Changes Guard & Double-Submit Protection:**
  - Store `initialFormSnapshot = useMemo(() => buildInitialFormState(...), [])` on mount (remounted per open via `key={transactionModalKey}`).
  - Any close attempt (`Cancel`, `X`, `Escape`, backdrop pointer-down) checks `if (isSubmitting) return;` then checks `isTransactionFormDirty(initialFormSnapshot, form)`:
    - If clean: closes immediately and resets state.
    - If dirty: opens a secondary Liquid Glass confirmation `Dialog` / `AppModal` (`"Discard your changes?"`, `"Keep editing"` secondary + `"Discard changes"` destructive), preventing accidental data loss.
  - Submitting uses `isSubmitting` state + ref guard (`submittingRef.current`) so rapid double clicks/Enters never dispatch two `POST`/`PATCH` calls.

### D4. Delete Confirmation Consistency
- Enhance the existing delete confirmation modal in `TransactionsPage.tsx` (`AppModal` or shared Liquid Glass confirm dialog) to surface a contextual warning whenever any selected transaction is an **internal transfer leg** or **spread expense slice**, matching backend atomic deletion behavior (`findLinkedTransactions` deletes all linked legs/slices and reverses balances).

## 4. Visual Fidelity Acceptance Criteria

- **Surface & Theme Parity:** Matches `pocketpal-liquid-glass-mockup-v3.html` across Midnight Emerald (`.dark`) and Frosted Pearl (`light`), reusing `.v3-panel`, `.v3-filter-drawer`, `.v3-cta-primary`, `.v3-date-input`, `.bg-background-alt`, `.bg-chip`, `.bg-raised`, and `.text-type-{income,expense,savings}` semantic tokens — zero hardcoded one-theme hexes in TSX.
- **Typography & Tabular Precision:** Hero amount inputs/displays use large `font-bold`/`font-extrabold` `tabular-nums`, negative values use minus `\u2212` (consistent with `presentation.ts`), and card/field contrast satisfies WCAG 2.1 AA in both themes.
- **Reduced Motion & Transparency:** `prefers-reduced-transparency: reduce` and `prefers-contrast: more` drop blur to `var(--surface-solid)` with crisp borders; `prefers-reduced-motion: reduce` collapses drawer/sheet/modal animations cleanly.
- **Zero Layout Defects:** Zero horizontal overflow, zero clipped numerals, sticky footers completely inside viewport bounds, and all touch controls >= 44px on iPad/iPhone across `375×812`, `390×844`, `430×932`, `768×1024`, `820×1180`, `1024×768`, `1280×800`, `1440×900`, `1920×1080`.

## 5. Transaction-Type Edge Cases Covered

1. **Ordinary Create / Edit / Clone:** Free switching between `Expense` / `Income` / `Savings` clears incompatible category IDs; Stage 1 preserves fields across `Review -> Back`.
2. **Amortized (Spread) Expense Slice:** Editing a slice with `metadata.amortization?.group_id` locks `type`, `account_id`, `category_id`, `amount_minor`, `amortizeMonths` and omits them from `PATCH`; cloning resets slice `group_id` and defaults cleanly to a fresh spread (`1` month default, editable `1..24`).
3. **Internal Savings Transfer (Primary & Mirror):**
   - Primary leg (`transfer_leg === "primary"` with `destination_account_id`): edits lock `type`, `account_id`, `category_id`, `amount_minor`, `savingsMode`, `destinationAccountId` and omit them from `PATCH`; cloning starts a fresh transfer or allocate form without copying `transfer_group_id`.
   - Mirror leg (`transfer_leg === "mirror"`): direct editing is disabled in both Inspector and Row Actions menu with clear explanation; deletion triggers linked atomic warning.
   - Destination filtering excludes inactive accounts, excludes the selected source account, and restricts selection to same-currency accounts (auto-switching invalid destination back to External if source account changes cleanly).
4. **Income Next-Month Attribution:** Changing `Date` dynamically updates computed `accounting_date` (`first of next month`) and Review label; unchecking sends `accounting_date: null`.
5. **Multi-Decimal Currencies:** `parseMajorAmountToMinor` and `formatMinorAmount` scale by `getCurrencyMinorExponent(currencyCode)` (`0` for JPY, `2` for INR/USD, `3` for KWD/BHD).

## 6. Financial-Integrity Regression Tests & Accessibility / Mobile QA Checklist

- **Frontend Unit Tests (`frontend/tests/transactionForm.test.ts` + `frontend/tsconfig.test.json`):**
  - `parseDescriptionParts` / `buildDescription` round-trip compatibility.
  - `getCurrencyMinorExponent` + `parseMajorAmountToMinor` across `2`, `0`, and `3` decimal currencies (rejecting `0`, negatives, excess decimals, non-numeric text).
  - `getTransactionEditConstraints` classification for normal, external transfer, internal transfer primary leg, internal transfer mirror leg, and amortized spread slice.
  - `buildTransactionMutationPayload` verifying:
    - `POST` (`create`/`clone`) includes `savings_mode`/`destination_account_id` and `amortization_months` accurately and omits stale group IDs.
    - `PATCH` (`edit`) omits locked fields (`account_id`, `category_id`, `amount_minor`, `currency`, `type`) on internal transfers and spread slices while still permitting safe updates (`description`, `timestamp`, `accounting_date`).
  - `validateTransactionDetailsStep` blocking invalid amounts, missing account/category, self-transfers, out-of-range spread months (`0`, `25`), and malformed dates.
  - `computeAmortizationPreview`, `buildAccountingDate` (including Dec -> Jan rollover!), and `isTransactionFormDirty`.
- **Backend Regression Verification:** Run existing `backend/` test suite (`node --test`) verifying `transactions-and-transfers.test.js` & `accountBalance.test.js` pass without touching backend code.
- **Accessibility & Mobile QA Checklist:**
  - `Tab` / `Shift+Tab` inside inspector drawer, composer modal/sheet, and discard confirmation dialog keeps focus trapped and returns focus to invoking trigger on close.
  - `Escape` triggers dirty confirmation cleanly when edits exist (without closing underneath prematurely!).
  - Desktop table rows open inspector via click or `Enter`/`Space` without toggling checkboxes or opening row action menus.
  - Mobile keyboard open on `<input>` (`amount`, `payee`, `date`, `time`, `<textarea> notes`) leaves sticky footer accessible and active input scrollable into view across `375×812` and `390×844`.
  - Both **Midnight Emerald** and **Frosted Pearl** screenshots compared visually against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html`.

## 7. Exact Files Expected to Change

- **New:**
  - `frontend/src/features/transactions/utils/transactionForm.ts`
  - `frontend/src/features/transactions/components/TransactionInspectorDetails.tsx`
  - `frontend/tests/transactionForm.test.ts`
- **Modified:**
  - `frontend/src/features/transactions/components/CreateTransactionModal.tsx` (rebuilt as responsive 2-stage composer with dirty confirm)
  - `frontend/src/features/transactions/components/TransactionInspectorPanel.tsx`
  - `frontend/src/features/transactions/components/TransactionDetailSheet.tsx` (adaptive Desktop right drawer / iPhone bottom sheet)
  - `frontend/src/features/transactions/components/TransactionRowActions.tsx` (mirror-leg edit disable support)
  - `frontend/src/features/transactions/components/index.ts`
  - `frontend/src/features/transactions/utils/presentation.ts` (minor-unit exponent consistency cleanly aligned)
  - `frontend/src/components/data-table/DataTableBase.tsx` (optional `onRowActivate` + `getRowAriaLabel`)
  - `frontend/src/pages/TransactionsPage.tsx` (desktop row activation, delete linked-record warning copy, mirror-leg edit guard)
  - `frontend/src/index.css` (`.v3-modal-glass` / Liquid Glass dialog & hero amount tokens + reduced-transparency rules)
  - `frontend/tsconfig.test.json`

## Risks / Trade-offs

- [Hero amount `<input>` width/overflow with very large figures or long currencies] -> Use `tabular-nums`, `min-w-0`, max length cap, and responsive font clamp (`text-[30px] sm:text-[35px]`) so long amounts stay readable cleanly at `375px`.
- [Unsaved-changes dialog nested inside an open `Dialog`/`Sheet`] -> Ensure nested confirmation uses an explicit controlled `<AppModal>` stacked above the composer (`z-[60]`) and pauses parent close cleanly when `isConfirmDiscardOpen` is active so `Escape` closes the confirm modal first, not both modals.
- [`PATCH /transactions/:id` on transfer/amortized records returning `400` if any extra field leaks] -> Enforce payload pruning explicitly in unit-tested `buildTransactionMutationPayload` rather than inline component JSX.
