# Design

## Context

Phase 1 (`goals-phase-1-foundation-and-integrity`) modernized the Goals backend (`/api/v1/goals`, `goal.service.js`, `goal.validation.js`, `goalIconKeys.js`, migration `20261208000000-extend-goals-foundation.cjs`) with financially accurate BigInt FX conversion, 1:1 user-owned savings category attribution, primary-only `allocate`/`transfer` progress breakdown, timezone-safe `start_date`/`end_date` semantics, derived `health_status`, and optional `priority`, `monthly_plan_minor`, and `icon_key` persistence.

Meanwhile, `frontend/src/pages/GoalsPage.tsx` is still a 5-line placeholder (`<PagePlaceholder />`), and `frontend/src/components/layout/AppShell.tsx` already configures `pageHeaderContent["/goals"]` and defines `"create-goal"` in `frontend/src/constants/headerActions.ts`, but omits `"/goals"` from `pageHeaderPrimaryAction`.

See `proposal.md` for motivation and scope boundaries.

## Goals / Non-Goals

**Goals:**
- Deliver the complete responsive Phase 2 Goals workspace, CRUD dialogs, Goal Detail inspector (`Overview` / `Activity` / `Plan`), Archive/Restore flows, and Add Savings transaction integration matching PocketPal's Liquid Glass architecture (`DESIGN.md`, `frontend/DESIGN_LANGUAGE.md`, `frontend/src/index.css`) and visual reference (`design/goal page/pocketpal-goals-page-mockup.html`).
- Maintain 100% financial integrity on the client: zero cross-currency minor-unit summing, zero invented exchange rates, zero duplicated transaction creation logic, and explicit surfacing of backend attribution/category warnings.
- Support Midnight Emerald (`.dark`), Frosted Pearl (light), Desktop (`>= 1280px` / `1440px+`), iPad (`768px–1279px` portrait & landscape), iPhone (`320px–767px`), keyboard navigation, WCAG 2.1 AA contrast, and `prefers-reduced-motion`.
- Reuse PocketPal's existing utilities (`formatMinorCurrency`, `parseDecimalToAccountMinor`, `formatMinorToDecimalInput`, `SUPPORTED_CURRENCY_CATALOG`, `CreateTransactionModal`, `usePageHeaderControls`, `useMediaQuery`, `api`, `getInlineErrorMessage`).

**Non-Goals (Strict Phase 3 & Out-of-Scope Boundaries):**
- Do NOT implement SVG Savings Pace line charts, Monthly Contributions 6M/12M/Mix bar/donut charts, interactive What-If sliders, AI savings coaching, automatic transfers, scheduled reminders, or bank-linked reserves.
- Do NOT render placeholder chart skeletons, fake demo metrics, or disabled "Coming soon" controls cluttering the workspace.
- Do NOT modify `backend/`, database schemas, or `package.json` dependencies.

## Decisions

### 1. Mockup vs. Phase 1 Backend Gap Analysis & Grounding Rules

Inspecting `design/goal page/pocketpal-goals-page-mockup.html` against actual `goal.service.js` and `goal.validation.js` reveals eight explicit gaps that MUST be resolved honestly in Phase 2:

1. **No `tag` column in backend**: The mockup displays card tags (e.g., `"Safety first"`) and a `Tag` form field. Phase 1 intentionally excluded `tag` from `goals`.
   - *Decision*: Omit any unpersisted `Tag` field from forms and cards. Render real metadata instead: linked `category?.name`, `priority` pill, `target_currency` badge, and target deadline pill.
2. **`icon_key` casing and `tone` presentation color**: Mockup stores kebab-case icon IDs (`shield-check`, `laptop`) and a color `tone` string (`teal`, `blue`, `amber`). Phase 1 stores PascalCase `icon_key` from the 49-key `ALLOWED_GOAL_ICON_KEYS` (`47` category icons in `frontend/src/lib/categoryIcons.ts` plus `"Camera"` and `"ShieldCheck"`) and stores NO `tone`.
   - *Decision*: Add `"Camera"` and `"ShieldCheck"` support in a dedicated `frontend/src/lib/goalIcons.ts` helper (extending `CATEGORY_ICON_MAP` cleanly without altering settings category behavior unless compatible) exporting `ALLOWED_GOAL_ICON_KEYS` (`readonly string[]` synced with backend), icon resolution via `resolveGoalIcon(iconKey)`, and deterministic semantic badge/tile tone derived from `health_status` / `priority` / `icon_key` hash (using CSS design tokens rather than persisted colors).
3. **Multi-currency portfolio aggregation (`target_currency`)**: Mockup sums `saved` and `target` across all active goals assuming single-currency (`USD`). Real PocketPal goals each have their own `target_currency` (`INR`, `USD`, `EUR`, etc.), and Phase 1 exposes neither a multi-currency aggregate endpoint nor a public REST `/fx-rates` endpoint.
   - *Decision*: Never sum minor units across distinct currencies and never fabricate exchange rates. Compute distinct active `target_currency` codes via pure helper `deriveGoalWorkspaceSummary(goals, scopedCurrency, preferredCurrency)`:
     - When `activeCurrencies.length <= 1`: show single-currency hero KPIs directly in that currency (defaulting zero-goal display currency to `usePrefsStore.displayCurrency || "INR"`).
     - When `activeCurrencies.length > 1`: render an accessible currency-scope pill selector (`INR`, `USD`, etc., defaulting to `preferredCurrency` if present among active goals else most-common/largest-count currency) inside the Summary header. The 4 KPI cards (`Total Saved`, `Target & Remaining`, `Monthly Plan & Pace`, `Weighted Progress`) calculate strictly within `scopedCurrency`, while a compact companion currency-breakdown badge strip summarizes the counts and totals of other active currencies (`Other currencies: 2 USD goals · ...`).
4. **`start_date` required on Create (`POST /goals`) and immutable on Edit (`PATCH /goals/:id`)**: Mockup Create drawer omits `start_date`.
   - *Decision*: Include an explicit `Start date` date field in Create Goal mode defaulting to today's `YYYY-MM-DD` (so immediate and backdated goals work seamlessly), and render `start_date` read-only in Edit Goal mode because `updateGoalSchema` rejects `start_date` and unknown fields. Keep `end_date > start_date` validation in sync with both modes.
5. **Distinguishing `monthly_plan_minor: null` vs `0`**: Backend validation accepts `>= 0` integers or `null`.
   - *Decision*: Empty Plan input serializes as `null` ("No plan set"); explicit `"0"` serializes as `0` if entered, and detail `Overview` / `Plan` tabs render `null` cleanly as `"No monthly plan set"` without conflating `null` with `0`. Note negative numbers are blocked client-side before submit.
6. **Legacy `attribution_warning` and deactivated categories**: Phase 1 flags shared/system/missing categories via `attribution_warning: { code, message } | null` and exposes `category.is_active`.
   - *Decision*: Surface `attribution_warning.message` inline on affected goal cards (subtle warning badge/tooltip), Focus strip, and Goal Detail `Overview` tab. When `category_id === null` or `category?.is_active === false`, disable `Add savings` triggers for that goal with an accessible explanation (legacy missing category vs deactivated category in `/settings/categories`).
7. **Activity ordering**: `GET /goals/:id` returns `contributing_transactions` in chronological `ASC` order; the mockup Activity list renders newest-first.
   - *Decision*: Sort a shallow copy in the UI (`timestamp` descending, tie-breaker `transaction_id` descending) and keep per-row formatting accurate (`amount_minor` + `currency`, plus converted `amount_in_target_minor` when `tx.currency !== goal.target_currency`, and `Allocate` vs `Transfer (Internal)` / `Transfer (External)` badge via `savings_mode` + `transfer_destination`).
8. **Archive & Restore (`status` vs `DELETE`)**: Mockup uses an Archive confirm modal; Phase 1 supports both `DELETE /goals/:id` (`status = "archived"`) and `PATCH /goals/:id` (`status: "active" | "archived"`).
   - *Decision*: Archive calls `DELETE /api/v1/goals/:id` (matching standard archive route semantics) and Restore calls `PATCH /api/v1/goals/:id` with `{ status: "active" }`, updating both lists and counters cleanly.

### 2. Shell Integration & Feature Module Architecture

- **`AppShell.tsx` wiring**: Add `"/goals": { label: "New goal", shortLabel: "New", actionKey: "create-goal" }` to `pageHeaderPrimaryAction` (`frontend/src/components/layout/AppShell.tsx`) so mobile floating header circular `+`, tablet rail/header button, and desktop inline header button fire `APP_HEADER_PRIMARY_ACTION_EVENT` with `{ actionKey: "create-goal" }`. Keep `pageHeaderContent["/goals"]` untouched.
- **`usePageHeaderControls` toolbar**: Register right-aligned header controls containing:
  - Compact `Grid` / `List` segmented toggle (`role="group"` / `SegmentedControl`)
  - Quick `"Add savings"` secondary pill button (`variant="outline"`) when >= 1 active fundable goal exists (opening Add Savings targeting the primary active goal or selectable goal inside a quick picker? Wait — to keep Add Savings single-purpose and zero extra modal clutter, either target the focused/top active fundable goal with a dropdown menu trigger when multiple exist, or show quick menu of active fundable goals so clicking opens `CreateTransactionModal` prefilled for that specific goal! Even cleaner: if 1 fundable active goal exists, button opens directly; if >1 exist, clicking opens a compact `DropdownMenu` listing active fundable goals, or opens the first urgent goal? DropdownMenu listing active goals with icon + currency is super accessible via keyboard and eliminates ambiguity!).
- **Modular directory structure (`frontend/src/features/goals/`)**:
  - `frontend/src/types/goal.ts`: Shared TypeScript contracts (`GoalPriority`, `GoalLifecycleStatus`, `GoalHealthStatus`, `GoalAttributionWarning`, `GoalContributingTransaction`, `GoalListItem`, `GoalDetail`, `CreateGoalPayload`, `UpdateGoalPayload`).
  - `frontend/src/lib/goalIcons.ts`: `ALLOWED_GOAL_ICON_KEYS` (synced 1:1 with backend `goalIconKeys.js`), `GOAL_ICON_PICKER_OPTIONS`, `resolveGoalIcon(iconKey)`, `getGoalToneToken(healthStatus, priority)`.
  - `frontend/src/features/goals/api/goalsApi.ts`: `fetchGoals`, `fetchGoalDetail`, `createGoal`, `updateGoal`, `archiveGoal`, and TanStack Query key factory `goalsQueryKeys` (`all: ["goals"]`, `list: ["goals", "list"]`, `detail: (id) => ["goals", "detail", id]`).
  - `frontend/src/features/goals/utils/goalsPresentation.ts`: Pure formatting, status/health badge config (`Completed`, `On track`, `Needs attention`, `Not started`, `Overdue`, `Archived`), date formatting (`YYYY-MM-DD`), required-monthly/pace copy, `sortContributingTransactionsDesc`.
  - `frontend/src/features/goals/utils/goalsSummary.ts`: Pure multi-currency grouping, currency-scoped 4-card metrics (`Total Saved`, `Target & Remaining`, `Monthly Plan & Pace`, `Health Mix`), focus-attention item selection.
  - `frontend/src/features/goals/utils/goalsFilters.ts`: Pure status tab counts (`active`, `completed`, `archived`, `all`), search filtering, advanced filter predicate (`priority`, `health`, `categoryId`, `onlyAttributionWarnings`), sorting comparators (`priority`, `completion`, `target_date`, `remaining`, `name`), active filter chips + filter count.
  - `frontend/src/features/goals/utils/goalForm.ts`: Pure `GoalFormState`, `buildInitialGoalFormState`, minor-unit decimal parsing/formatting via `parseDecimalToAccountMinor` & `formatMinorToDecimalInput`, `validateGoalForm`, `isGoalFormDirty`, `buildGoalUpsertPayload`.
  - `frontend/src/features/goals/components/`:
    - `GoalsSummaryGrid.tsx`: 4-card Liquid Glass/card bento + currency scope switcher + attribution disclaimer pill.
    - `GoalsAttentionBanner.tsx`: Conditional focus strip for overdue/needs-attention/attribution-warning goals.
    - `GoalsWorkspacePanel.tsx`: "Your goals" panel housing status `SegmentedControl` / tabs, search input, sort `Select`, Filter drawer trigger + corner badge, `GoalActiveFilterChips`, Grid/List switcher, skeletons, empty & filter-empty states.
    - `GoalCard.tsx`: Responsive card layout on `card` surface with icon tile, title, category/currency/priority/date pills, progress bar (`clamp(0..100%)`), saved/target `tabular-nums`, `allocated`/`transferred` summary when helpful, warning callout, and `Add savings` / `Details` / overflow `Edit` / `Archive`/`Restore` actions.
    - `GoalListView.tsx`: Dense sortable row table on desktop (`DataTableBase` / clean accessible `<table>`) or compact stacked rows on narrow screens (`<= 767px` falls back automatically to card-style density without table overflow!).
    - `GoalsFiltersSheet.tsx`: Responsive drawer/sheet for `priority`, `health_status`, `category_id`, `onlyAttributionWarnings`.
    - `GoalFormModal.tsx`: Responsive `Dialog` (`>= 768px`) / bottom `Sheet` (`< 768px`) for Create & Edit with dirty-state `AlertDialog` discard confirmation.
    - `GoalDetailSheet.tsx`: Responsive `Sheet` (`side="right"` on tablet/desktop, `side="bottom"` `h-[92dvh]` on mobile `< 768px`) with accessible `Tabs` (`Overview`, `Activity`, `Plan`), live `GET /goals/:id` query + error retry, inline Plan editor, and quick actions (`Add savings`, `Edit`, `Archive`/`Restore`).
    - `GoalArchiveDialog.tsx`: Explicit confirmation `AlertDialog` for archiving (`DELETE /goals/:id`) and restoring (`PATCH /goals/:id` `{ status: "active" }`).

### 3. Reusing `CreateTransactionModal` for Add Savings (Zero Financial Logic Duplication)

- **Design**: Extend `CreateTransactionModalProps` with an optional narrow prop:
  ```ts
  export type TransactionGoalContext = {
    goalPublicId: string
    goalName: string
    categoryId: number
    targetCurrency: string
    remainingMinor: number
    startDate: string
    endDate: string | null
  }
  ```
- **Behavior when `goalContext` is passed** (note: `mode === "create"`):
  1. `buildInitialFormState` initializes `type: "savings"`, `categoryId: String(goalContext.categoryId)`, `savingsMode: "allocate"`, and leaves `accountId` / `amount` cleanly selectable by the user.
  2. Type selector (`Expense | Income | Savings`) and Category picker inside `CreateTransactionModal` show the preselected savings category and remain locked (or clearly labeled "Attributed to Goal: <name> (<currency>)") when `goalContext` is set so the user does not accidentally post an `expense` or wrong category while believing they funded the goal.
  3. An inline context banner at the top of Stage 1 displays: goal name, goal currency (`target_currency`), current remaining minor (`formatMinorCurrency`), FX conversion note if source account currency differs, and date-rule hint (`Contributions before ${goalContext.startDate} post to your ledger but do not count toward this goal`).
  4. Same-currency internal transfer validation and credit-card restriction already enforced in `CreateTransactionModal` & `transactionForm.ts` continue to run verbatim without duplicating any financial math.
  5. Upon `POST /transactions` success, `onCompleted()` runs `GoalsPage`'s cache invalidation handler and closes cleanly.
- **Account & Category Options Loading**: `GoalsPage` fetches `GET /accounts` (`["accounts", "options"]` / `["accounts"]`) and `GET /categories` (`["categories", "options"]`) with React Query when `/goals` mounts (or lazily when Add Savings opens, preferably prefetched cleanly alongside accounts/categories so Add Savings opens instantaneously and active-category checks have full context!).
- **Alternative Considered**: Building a standalone `AddSavingsModal.tsx` calling `POST /transactions` directly. *Rejected*: Duplicates minor-unit parsing, account currency switching, `allocate` vs `transfer` destination validation, two-stage review screen, rich notes editor, error normalization, and `credit_card` guards — risking subtle divergence in financial correctness.

### 4. Liquid Glass Surface Hierarchy, Theme Tokens & Performance

Following `frontend/DESIGN_LANGUAGE.md` and `openspec/specs/liquid-glass-shell-theme`:
- **Frosted translucent chrome (`.liquid-glass*` / `.v3-modal-glass` / `.v3-filter-drawer`)**: Reserved strictly for shell chrome, modals/drawers (`GoalFormModal`, `GoalDetailSheet`, `GoalsFiltersSheet`), and floating filter/toolbar controls.
- **Dense legible surfaces (`.card` / `bg-card` / `border-stroke`)**: Summary bento cards, Focus banner, "Your goals" workspace panel, `GoalCard` tiles, and `GoalListView` dense rows use opaque semantic surfaces (`--card`, `--surface-solid`, `--raised`, `--stroke`, `--stroke-strong`) so Midnight Emerald (`#040d0a` -> `#101916`) and Frosted Pearl (`#eef5f2` -> `#ffffff`) text contrast meets WCAG 2.1 AA cleanly.
- **Semantic status tokens (`frontend/src/index.css`)**:
  - `Completed` / `On track`: emerald `--trend-positive` / `--type-savings` tinted chip
  - `Needs attention` / `Overdue`: amber/gold `--warning` + `--warning-wash` (or crimson `--trend-negative` only for severe attribution/error alerts, matching financial calm tone)
  - `Not started`: neutral `--muted` / `--chip`
  - `Archived`: subdued neutral `--chip` / `text-muted-foreground`
  - `attribution_warning`: amber warning banner `--warning` / `--warning-wash`
- **Reduced Motion**: Transitions use `--motion-fast` / `--motion-medium` tokens and `@media (prefers-reduced-motion: reduce)` CSS guards already in `index.css` (`animate-*` skipped, progress width transitions disabled under reduced motion).

### 5. Responsive Breakpoint Plan (Desktop, iPad, iPhone)

| Breakpoint | Layout & Grid | Detail / Form Overlay | Action Access |
| --- | --- | --- | --- |
| **Desktop (`>= 1280px` / `1440px+`)** | 4-col KPI grid (`xl:grid-cols-4`); Grid view `3` cols at `2xl` or wide desktop / `2` cols at `lg–xl`; List view full multi-column table | `GoalDetailSheet` `side="right"` (`sm:max-w-[540px]`); `GoalFormModal` centered `Dialog` (`max-w-[560px]`) | Shell header "New goal" + toolbar Add savings + card/row buttons |
| **iPad (`768px–1279px` portrait & landscape)** | 2x2 KPI grid (`sm:grid-cols-2 xl:grid-cols-4`); Grid view `2` cols (`md:grid-cols-2`); List view compact horizontal cells with truncation & priority columns preserved cleanly | `GoalDetailSheet` `side="right"` (`w-[460px] sm:max-w-[500px]`); `GoalFormModal` centered `Dialog` | Shell tablet header + full-touch targets (`>= 44px` height) |
| **iPhone (`320px–767px`)** | 2-col compact KPI grid (`grid-cols-2` with Hero spanning 2 cols or crisp 2x2 with `tabular-nums`, stacking on `< 360px` where needed to prevent clipping at `320px`); Cards `1` col stacked; List view auto-switches to compact stacked summary rows (zero horizontal scroll!) | `GoalDetailSheet` `side="bottom"` (`h-[92dvh] rounded-t-[28px]`); `GoalFormModal` `side="bottom"` `Sheet`; `GoalsFiltersSheet` `side="bottom"` | Shell mobile `+` button + clear bottom clearance (`pb-24`/shell clearance above mobile dock) |

### 6. Cache Synchronization Matrix

| Mutation | Endpoints Called | Query Keys Invalidated / Updated | User Feedback |
| --- | --- | --- | --- |
| Create goal | `POST /api/v1/goals` | `["goals"]`, `["categories"]` (since a 1:1 savings category may be auto-created) | `"Goal created"` toast |
| Edit goal / Save monthly plan | `PATCH /api/v1/goals/:id` | `["goals"]` (includes list & `["goals", "detail", id]`) | `"Goal updated"` / `"Monthly plan updated"` toast |
| Archive goal | `DELETE /api/v1/goals/:id` | `["goals"]` | `"Goal archived"` toast (notes ledger history preserved) |
| Restore goal | `PATCH /api/v1/goals/:id` (`{ status: "active" }`) | `["goals"]` | `"Goal restored to active goals"` toast |
| Add savings (`CreateTransactionModal`) | `POST /api/v1/transactions` | `["goals"]`, `["accounts"]`, `["transactions"]`, `["budgets"]` | Existing transaction toast (`toast.success`) |

### 7. Test Plan (Grounded in Existing Repo Tooling)

PocketPal's frontend test suite (`npm --prefix frontend test`) compiles pure TypeScript files listed in `frontend/tsconfig.test.json` and runs them via Node's native `node:test` runner (`frontend/tests/run-tests.mjs`), with no React/DOM renderer dependency installed.

- **Automated Unit Tests (`frontend/tests/goalsPhase2.test.ts` + `frontend/tsconfig.test.json` include updates)**:
  - Icon allowlist completeness & fallback (`49` `ALLOWED_GOAL_ICON_KEYS` including `Camera` & `ShieldCheck`, unknown key safe fallback).
  - Multi-currency KPI aggregation (`single` currency exact minor sums vs `multi` currency scoping, zero cross-currency addition, `weighted completion_percent`, active health mix counts, Focus strip prioritization with overdue / needs-attention / `attribution_warning`).
  - Status tab counting (`Active`, `Completed`, `Archived`, `All`), text search, multi-filter predicates (`priority`, `health`, `categoryId`, `onlyAttributionWarnings`), all sort orders (`priority`, `completion`, `target_date`, `remaining`, `name`), active filter chips & filter count.
  - Form state & validation: decimal minor-unit conversion (`INR` 2 decimals vs `JPY` 0 decimals vs `KWD` 3 decimals), `start_date` default & Edit immutability, `end_date > start_date` guard, `monthly_plan_minor` blank -> `null` vs `"0"` -> `0`, dirty detection (`isGoalFormDirty`).
  - Activity newest-first sorting comparator & Add Savings `TransactionGoalContext` prefill state builder in `transactionForm.ts` (`type: "savings"`, locked goal `categoryId`, initial `allocate` mode).
- **Static & Build Verification**:
  - `npm --prefix frontend run build` (`tsc -b && vite build`)
  - `npm --prefix frontend test`
  - Targeted `npx --prefix frontend eslint` on modified/new Goals files (since full `npm --prefix frontend run lint` has 8 pre-existing errors in untouched `components/ui/*` and `PageHeaderControlsContext.tsx`).
- **Manual End-to-End Browser QA Checklist**:
  - Desktop (`1440×900` & `1280×800`), iPad (`768×1024` & `1024×768`), and iPhone (`375×812` & `320×568`) across Midnight Emerald and Frosted Pearl, keyboard-only navigation, reduced motion toggle, Create/Edit/Plan/Archive/Restore/Add Savings flows, legacy warning goal handling, and Phase 3 absence check.

## Risks / Trade-offs

- **Pre-existing `frontend run lint` errors in untouched files** → Run targeted `eslint` on every new/modified file cleanly plus document any untouched baseline failures explicitly rather than modifying unrelated UI primitives.
- **Category auto-creation during `POST /goals`** → Always invalidate `["categories"]` on `POST /goals` success so `CreateTransactionModal` category dropdowns immediately include the newly created 1:1 savings category without requiring reload.
- **Mobile 320px narrow width in 2-column KPI cards & button clusters** → Use compact `tabular-nums`, `min-w-0 truncate`, responsive single-col hero stack below `sm` where needed, and `flex-wrap` / icon-labeled secondary buttons tested down to `320×568`.
- **Deactivated category edge case on existing goals** → Disable "Add savings" client-side whenever `category_id === null || category?.is_active === false` and render clear inline explanation linking cleanly to Settings / category recovery rather than letting users hit confusing `POST /transactions` rejections.
