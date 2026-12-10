# Design: Dashboard v3 Phase 3 — Universal Create System & Modal Standardization

## Context

Phase 1 and Phase 2 delivered live financial aggregations and the Dashboard v3 layout, leaving `/dashboard` wired directly to a local `CreateTransactionModal` instance triggered by `APP_HEADER_PRIMARY_ACTION_EVENT` (`create-transaction`) inside [DashboardPage.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/pages/DashboardPage.tsx). Meanwhile, the four entity creation modals ([CreateTransactionModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/CreateTransactionModal.tsx), [AccountWizardModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/accounts/components/AccountWizardModal.tsx), [CreateBudgetModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/budgets/components/CreateBudgetModal.tsx), and [GoalFormModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/goals/components/GoalFormModal.tsx)) each duplicate responsive `Dialog` vs. bottom `Sheet` boilerplate, dirty confirmation popups, headers, and footers with slightly inconsistent spacing, radii, surface opacity, and discard copy.

### Approved Visual Reference Mapping

| Requested Reference | Actual Local Workspace Path | Usage in Phase 3 |
| --- | --- | --- |
| `pocketpal-dashboard-page-mockup-v3.html` | [pocketpal-dashboard-page-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/dashboard%20page/pocketpal-dashboard-page-mockup-v3.html) | Primary visual/animation reference (`.ppc-trigger`, `.ppc-menu`, `.ppc-create-dialog`, `.ppc-confirm`) |
| `pocketpal-transaction-page-mockup-v4.html` | Renamed locally: [pocketpal-liquid-glass-mockup-v4.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/transaction%20page/pocketpal-liquid-glass-mockup-v4.html) | Transaction header pills, 2-step review alignment |
| `pocketpal-accounts-page-mock-v2.html` | Renamed locally: [pocketpal-accounts-liquid-glass-v2.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/account%20page/pocketpal-accounts-liquid-glass-v2.html) | Account wizard modal & mobile sheet spacing |
| `pocketpal-budgets-page-mockup.html` | Renamed locally: [pocketpal-budgets-liquid-glass-v2.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/budget%20page/pocketpal-budgets-liquid-glass-v2.html) | Budget creation modal spacing & token harmony |
| `pocketpal-goals-page-mockup.html` | [pocketpal-goals-page-mockup.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/goal%20page/pocketpal-goals-page-mockup.html) | Goal creation form & icon tone continuity |

### Current Creation-Flow Audit

| Workflow | Entry & Mode | Stage Structure | Data Dependencies | Dirty & Submit Safety | Post-Save Behavior Today |
| --- | --- | --- | --- | --- | --- |
| **Transaction** (`CreateTransactionModal.tsx`, `1456` lines) | Header CTAs + Goal `Add savings`; `create` / `edit` / `clone` | 2 stages (`details` → `review`), pure validation in `transactionForm.ts` | Requires `accountOptions` (`AccountFilterOption[]`) & `categoryOptions` (`CategoryFilterOption[]`) passed by parent | `isTransactionFormDirty` + custom `Dialog` (`"Discard your changes?"`); `submittingRef` guard | Calls `onCompleted()`; `TransactionsPage` relies on `useEffect` `[refreshKey]` + `invalidateQueries()` (**no toast** on `TransactionsPage` create today!) |
| **Account** (`AccountWizardModal.tsx`, `1019` lines; `CreateAccountModal.tsx` alias) | Header CTA + empty/quick card CTAs; `create` / `edit` | 3 stages (`details` → `financial` → `review`), pure validation in `wizard.ts` | Requires `existingAccounts` (`AccountListItem[]`) for currency & next `display_order` + `preferredCurrencyCode` | `isAccountWizardDirty` + `AlertDialog` (`"Discard unsaved account changes?"`) | `AccountsPage` invalidates `["accounts"]`, `["transactions"]`, `["budgets"]` (misses `["goals"]`) + `toast.success` |
| **Budget** (`CreateBudgetModal.tsx`, `669` lines) | Header CTA + row edit (`create` / `edit`) | 1 stage (multi-row category allocations by `expense` / `income` / `savings`), pure checks in `budgets/utils.ts` | **Self-fetches** `/categories` & `fetchBudgetMonthCategoryIds(yyyyMm)` inside `useEffect`; takes `initialYyyyMm` + `currencyCode` | Boolean `isDirty` + `AlertDialog` (`"Discard budget changes?"`) | Calls `onSuccess(yyyyMm)`; `BudgetsPage` updates `selectedYyyyMm`, `refreshKey` (`useBudgetSummary` uses `useEffect`, not `useQuery`), `["budgets"]` + `toast.success` |
| **Goal** (`GoalFormModal.tsx`, `734` lines) | Header CTA + card edit (`create` / `edit`) | 1 stage, 49-key icon allowlist (`goalIcons.ts`), pure checks in `goalForm.ts` | Takes `preferredCurrency`; backend atomically provisions personal savings category | `isGoalFormDirty` + `AlertDialog` (`"Discard unsaved goal changes?"`); `submittingRef` guard | `GoalsPage` invalidates `goalsQueryKeys.all` & `["categories"]` + `toast.success` |

> Note: Although `react-hook-form` and `zod` exist in `frontend/package.json` (`LoginPage.tsx`, `RegisterPage.tsx`), none of the four creation modals use RHF/Zod; they rely on extensively unit-tested pure form helpers (`transactionForm.ts`, `wizard.ts`, `budgets/utils.ts`, `goalForm.ts`). Phase 3 preserves those proven form engines rather than rewriting working validators.

## Goals / Non-Goals

**Goals:**
- Replace Dashboard's temporary `+ Add transaction` trigger with an animated `+ Create` launcher (desktop/tablet anchored modal `Popover`, mobile bottom `Sheet`) hosting only the four approved creation workflows.
- Centralize active creation session management and lazy-loaded feature adapters inside [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) without needing feature pages mounted.
- Standardize modal chrome (`CreateModalShell`) and unsaved-draft confirmation (`DiscardDraftDialog`: `"Discard this draft?"` / `"Keep editing"` / `"Discard draft"`) across Create, Edit, Clone, and Goal-funding usages of all four forms.
- Unify post-creation `sonner` toast feedback, multi-domain TanStack Query invalidation (`accounts`, `transactions`, `budgets`, `goals`, `categories`), and revision notifications for `useEffect`-driven views (`TransactionsPage`, `useBudgetSummary`).
- Use zero new npm dependencies and zero backend API/schema changes.

**Non-Goals:**
- Modifying financial calculation rules, API payloads, Joi/Sequelize validators, or database migrations.
- Redesigning `/settings/categories` (`create-category-group`), transaction deletion dialogs, or non-creation sheets (`GoalDetailSheet`, `AccountInspectorSheet`, filters).
- Adding speculative future actions, templates, or multi-entity combined submission forms.

## Decisions

### 1. Shared vs. Feature-Specific Responsibility Matrix

| Concern | Shared Universal Create System (`features/create/` + `AppShell`) | Feature-Specific Domain Workflow (`features/*/`) |
| --- | --- | --- |
| **Launcher Trigger & Menu Grid** | `+ Create` button rotation, responsive `Popover` vs. `Sheet` launcher, 2×2 grid (`Transaction`, `Account`, `Budget`, `Goal`) | Feature pages retain direct `+ New Transaction`, `+ Add Account`, `+ Add Budget`, `+ New Goal` triggers |
| **Session Coordination & Lazy Loading** | `CreateSessionContext`, single active `CreateTarget` lock, `useCreateContextDefaults`, `React.lazy` adapters, `Suspend` loading shell | Edit, Clone, and Goal `Add savings` triggers stay locally scoped inside each feature page |
| **Modal Frame & Chrome (`CreateModalShell`)** | Centered `Dialog` vs. `91dvh` bottom `Sheet` + drag handle, header (`symbol`, `eyebrow`, `title`, `description`, `Close`), optional stepper bar, opaque `--surface-solid` body & safe-area sticky footer | Step labels, step navigation rules (`Details → Review`, `Details → Financial → Review`), field markup, custom sub-pickers (`IconKeyPicker`, `RichNotesEditor`) |
| **Dirty Confirmation (`DiscardDraftDialog`)** | Standardized `AlertDialog` (`"Discard this draft?"` → `"Keep editing"` / `"Discard draft"`), overlay stacking above `Dialog`/`Sheet` | Exact `dirty` computation (`isTransactionFormDirty`, `isAccountWizardDirty`, `isBudgetDirty`, `isGoalFormDirty`) |
| **Validation & Mutations** | Submit-in-flight close blocking and unified normalized post-create `sonner` + cache/revision invalidation | All field validation (`validateTransactionDetailsStep`, `validateAccountWizardStep`, `validateBudgetFormRows`, `validateGoalForm`) and `api.post` / `api.patch` / `api.put` payloads |

### 2. Centralized Creation Coordinator (`CreateSessionProvider` + `CreateModalHost`)
- **Decision**: Introduce a typed React context `CreateSessionContext` inside [AppShell.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/components/layout/AppShell.tsx) (wrapping `AppShellLayout` alongside `PageHeaderControlsProvider`) rather than adding a new Zustand store or abusing `window` DOM custom events (`APP_HEADER_PRIMARY_ACTION_EVENT`).
- **Rationale & Alternatives**:
  - `.cursor/rules/frontend-state-data-patterns.mdc` and prompt §4 specify keeping Zustand stores minimal/asked-before-adding and avoiding brittle DOM event strings for multi-entity payloads (`initialBudgetYyyyMm`, `defaultAccountType`, `preferredCurrencyCode`).
  - `CreateSessionProvider` exposes:
    - `isLauncherOpen`, `openLauncher()`, `closeLauncher()`
    - `activeSession: { kind: "transaction" | "account" | "budget" | "goal"; context?: CreateLaunchContext; sessionKey: number } | null`
    - `openCreate(kind, context?)` (atomically closes launcher cleanly before opening dialog and no-ops if another create session is already active or closing lock applies)
    - `closeCreate()` (called on completion or confirmed discard)
    - `revisions: { transaction: number; account: number; budget: number; goal: number }` and `lastCreatedResult` (allows `useEffect`-based hooks in `TransactionsPage` and `useBudgetSummary` in `BudgetsPage` plus `selectedAccountId`/`selectedYyyyMm` state sync to refresh seamlessly without keeping stale closures inside context)
    - `useCreateContextDefaults(...)` allowing `DashboardPage` (or `BudgetsPage`/`AccountsPage`) to register non-persistent defaults such as `{ initialBudgetYyyyMm: selectedYyyyMm, preferredCurrencyCode: scopedCurrencyCode }` on mount/change and reset on unmount.
- **Direct Feature-Page Compatibility**:
  - Dedicated feature routes (`/transactions`, `/accounts`, `/budgets`, `/goals`) keep their direct header CTAs (`New transaction`, `Add Account`, `Add Budget`, `New goal`) and can invoke `openCreate(...)` with their page defaults directly (`Budget` → current `selectedYyyyMm`, `Account` → `defaultAccountType`, `Goal` → `preferredCurrency`) bypassing the 4-option launcher completely.
  - `/settings/categories` continues using its existing `create-category-group` trigger untouched.

### 3. Responsive Launcher Architecture (`UniversalCreateLauncher.tsx`)
- **Desktop & Tablet (`>= 768px`)**: Render a Radix modal `Popover` (`<Popover modal={isOpen}>`) anchored directly to the `+ Create` header button (`align="end"`, `sideOffset={10}`, `collisionPadding={12}`).
  - **Why anchored modal `Popover` instead of fixed pixel padding from static HTML**: Fixed CSS insets (`86px 69px`) break across `768px` compact sidebar, `1024px`, `1280px` expanded sidebar, and scrollbars. Radix `Popover` automatically anchors to the header trigger button across all desktop/tablet widths, handles viewport collision clamping, provides `aria-expanded` / Escape / outside-click dismissal, and with `modal={true}` prevents background interaction until dismissed.
  - **Visual treatment**: `w-[354px] max-w-[calc(100vw-24px)] rounded-[28px] border border-stroke-strong shadow-2xl overflow-hidden` pairing a Liquid Glass top banner (`+` accent tile + `"Create new"` / `"One place to start anything"` + `X` button) above an opaque `--surface-solid` 2×2 action grid (`min-h-[118px]` tiles with semantic icon badges) and subtle top-bordered factual ledger footer (`"Creates live records in your PocketPal ledger."`).
- **Mobile (`< 768px`, `useMediaQuery("(max-width: 767px)")`)**:
  - Header trigger stays the compact `42px` circular `+` CTA (matching `AppShell`'s mobile circular CTA rhythm beside the profile orb).
  - Launcher opens inside a Radix `Sheet` (`side="bottom"`, `z-50` above `z-40` `.v4-dock-surface` mobile bottom dock) with rounded upper corners (`rounded-t-[28px]`), top drag handle bar, Liquid Glass header strip, opaque `--surface-solid` 2-column grid, explicit `X` close button, and `pb-[max(1.5rem,env(safe-area-inset-bottom))]` clearance so touch targets and footer sit comfortably clear of iOS home indicator & dock.
- **Trigger Icon & Transition Motion (180–280ms)**:
  - `<Plus>` icon applies `transition-transform duration-standard ease-standard` (`220ms`) rotating `45deg` when `aria-expanded="true"`.
  - Menu overlay and tile hover (`hover:-translate-y-0.5` / `duration-fast`) animate strictly `transform` and `opacity`. Under `@media (prefers-reduced-motion: reduce)`, CSS fallback neutralizes transforms and transition durations cleanly.

### 4. Shared Modal Shell (`CreateModalShell`) & Lazy-Loaded Adapters
- **Visual & Surface Contract**:
  - Frame (`DialogContent` on `>= 768px`, `SheetContent side="bottom"` on `< 768px`) uses opaque `--surface-solid` for the scrollable body (`<div className="min-h-0 flex-1 overflow-y-auto ...">`) and persistent footer (`border-t border-stroke bg-surface-solid`), while the fixed header (`border-b border-stroke`) carries a subtle accent gradient tint matching `.ppc-create-head` (`color-mix(in srgb, var(--v3-accent) 7%, var(--surface-solid))`).
  - Under `prefers-reduced-transparency: reduce` or `prefers-contrast: more`, header/backdrop gradients fall back to opaque borders and flat solid fills (`index.css`).
  - Props cover: `open`, `onRequestClose`, `isSubmitting`, `size` (`"md"` `sm:max-w-[560px]` vs `"lg"` `sm:max-w-[650px]` so 3-step `AccountWizardModal` keeps its comfortable width), `icon`, `entityTone` (`"mint" | "blue" | "amber" | "violet"` or semantic CSS class), `eyebrow`, `title`, `description`, `steps` (`Array<{ key: string; label: string; onSelect?: () => void }>` + `currentStepIndex`, omitted automatically for 1-stage Budget & Goal), `footer`, `footerHint`, and `bodyRef`.
  - Ensures **both** desktop and mobile render `DialogTitle`/`SheetTitle` & `DialogDescription`/`SheetDescription` directly for screen readers while preventing `Escape` and `onInteractOutside` from silently closing dirty or submitting forms.
- **Unified `DiscardDraftDialog`**:
  - Composes shadcn `AlertDialog` with elevated stacking (`z-[60]`) and uniform text:
    - Title: `Discard this draft?`
    - Description: `Your unsaved changes will be lost.`
    - Actions: `Keep editing` (`AlertDialogCancel`) and `Discard draft` (`AlertDialogAction` `destructive`).
- **Lazy Loading & Self-Sufficient Feature Adapters (`CreateModalHost.tsx`)**:
  - `TransactionCreateAdapter`, `AccountCreateAdapter`, `BudgetCreateAdapter`, and `GoalCreateAdapter` are loaded via `React.lazy(...)` only after the user opens a creation workflow (`0` bundle penalty on initial Dashboard load).
  - While loading (sub-100ms local chunk), `<Suspense>` renders a lightweight matching `CreateModalShell` skeleton so the transition from launcher to form feels immediate and never shows a blank screen.
  - Each adapter reuses shared cached TanStack Query keys (`["accounts", "options"]`, `["categories", "options"]`, `["accounts", "portfolio"]`) and reads `usePrefsStore((s) => s.displayCurrency)` so launching from Dashboard never requires the feature page to be mounted:
    - `TransactionCreateAdapter` fetches `["accounts", "options"]` & `["categories", "options"]` when active.
    - `AccountCreateAdapter` fetches `["accounts", "portfolio"]` (`existingAccounts`) and passes `displayCurrency`.
    - `BudgetCreateAdapter` passes `initialYyyyMm` from context (`DashboardPage`'s selected reporting month or `getCurrentYyyyMm()`) and infers currency cleanly from `currencyCode ?? displayCurrency`; `CreateBudgetModal` continues self-loading `/categories` and `fetchBudgetMonthCategoryIds`.
    - `GoalCreateAdapter` passes `preferredCurrency` from context/`displayCurrency`.

### 5. Lifecycle, Focus Management & Nested Overlays
1. User activates `+ Create` (`openerRef` saved by Radix trigger).
2. Launcher opens; first tile or close control receives focus cleanly cleanly inside `Popover` / `Sheet`.
3. User clicks an entity tile:
   - Launcher closes (`setIsLauncherOpen(false)`).
   - `activeSession` opens inside `CreateModalHost` on the next tick/render with `onCloseAutoFocus` / focus restoration managed safely: instead of letting closing Launcher steal focus back to `+ Create` during dialog mount, Launcher passes a `restoreFocusOnClose` guard (`false` when transitioning into a creation form; `true` only when canceling out of Launcher!). When the creation dialog closes or discards, focus returns cleanly to `+ Create` (the originating trigger button!).
4. Inside `CreateModalShell`, nested Radix `Select` / `MonthPickerField` `Popover` / Calendar overlays remain inside Portals above `z-50` without dialog scroll clipping, while `DiscardDraftDialog` layers above them cleanly at `z-[60]`.

### 6. Query Invalidation & Cache Sync Strategy
- Extract a unified app-wide helper `invalidateFinancialWorkspaceQueries(queryClient)` (reusing & unifying `invalidateAllDashboardDependencies` from `features/dashboard/hooks/useDashboardData.ts`):
  - `["accounts"]`
  - `["transactions"]`
  - `["budgets"]`
  - `["goals"]`
  - `["categories"]` (important on new Goal creation, which auto-provisions a dedicated personal savings category!)
- Bump `revisions[kind]` (`{ transaction, account, budget, goal }`) and record `lastCreatedResult` (`{ kind, seq, yyyyMm?, accountId?, goalPublicId? }`) inside `CreateSessionContext`:
  - `TransactionsPage` includes `revisions.transaction` in its `useEffect` fetch dependencies so creating a transaction from any trigger reloads the table immediately.
  - `BudgetsPage` watches `revisions.budget` to sync `selectedYyyyMm` (if created for another month) and increment `refreshKey` for `useBudgetSummary`.
  - `AccountsPage` watches `revisions.account` to highlight newly created `account_id` cleanly.
- Emit unified `toast.success(...)` once per confirmed creation (`"Transaction created"`, `"Account created"`, `"Budgets saved for MMM YYYY"`, `"Created \"<GoalName>\""`). Pages mounting Edit/Clone/Goal-funding locally continue emitting their existing mode-specific edit/funding toasts without double-firing.

## Risks / Trade-offs

- **Focus handoff race between Launcher closing and Modal opening** → Suppress `onCloseAutoFocus` restore on Launcher ONLY when transitioning directly to a creation modal (`transitioningToModalRef`), and restore focus manually to the initiating header trigger when the creation modal closes or discards.
- **Radix Popover collision + backdrop expectations on Desktop/Tablet** → Using `<Popover modal={true}>` prevents background clicks and keeps anchored positioning across `768px`–`1920px`; add subtle backdrop dimming utility only if visual contrast over busy Dashboard panels needs extra separation (using an inert overlay portal or `Dialog` fallback only if needed, otherwise clean shadow elevation + `modal` capture is lightest and prevents double-portal conflicts).
- **Non-TanStack `useEffect` data hooks on `TransactionsPage` and `BudgetsPage`** → Adding `revisions[kind]` from `CreateSessionContext` guarantees full refresh compatibility immediately in Phase 3 without forcing a risky rewrite of `TransactionsPage`'s pagination/selection hooks during UI standardization.
- **Form height vs. soft keyboard on small (`320x568`) mobile screens** → Using `91dvh` (`dvh` tracks dynamic viewport height under mobile URL bars and software keyboards), scrollable `<form>` body (`flex-1 min-h-0 overflow-y-auto`), and compact sticky footer prevents footer push-off and bottom-dock overlap.
- **Multi-stage validation regression** → Keeping all validation functions (`transactionForm.ts`, `wizard.ts`, `budgets/utils.ts`, `goalForm.ts`) pure and untouched inside their feature modules prevents any accidental financial or submission bug while swapping outer modal shells.
