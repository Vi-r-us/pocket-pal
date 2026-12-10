# Spec: dashboard-v3-workspace

## Purpose

Defines the responsive Dashboard v3 layout, interactive Financial Overview workspace widgets, strict balance privacy masking, Midnight Emerald and Frosted Pearl visual consistency, and keyboard-accessible navigation across desktop, tablet, and mobile viewports using the verified Phase 1 financial data layer.

## ADDED Requirements

### Requirement: Dashboard header presents Financial Overview hierarchy, themed month picker, privacy control, and functional transaction creation

The Dashboard header SHALL display eyebrow `PocketPal Workspace`, title `Financial Overview`, and subtitle `A calm place to understand what matters today.`, alongside a themed reporting-month selector, an accessible amount-privacy toggle, and the existing functional transaction creation trigger without implementing the Phase 3 Universal Create launcher.

#### Scenario: User switches reporting month via desktop popover or mobile toolbar
- **WHEN** an authenticated user selects a past, current, or future month in the Dashboard month selector
- **THEN** monthly flow metrics, spending breakdown, budget health, recent activity, and attention signals synchronize to the selected month while point-in-time balance cards keep their explicit as-of date and goals remain lifetime-scoped

#### Scenario: User activates the primary creation action during Phase 2
- **WHEN** the user activates the header creation button on `/dashboard`
- **THEN** the existing transaction creation modal opens cleanly and refreshes dependent Dashboard queries upon completion without showing the deferred Phase 3 multi-entity menu

### Requirement: Financial Position hero displays net tracked balance, verified history trend, calculation explanation, and asset-liability breakdown

The Dashboard SHALL render a visually prominent Financial Position hero card showing tracked net position (`Assets - Credit Owed` with card overpayments separated), three supporting figures (`Tracked assets`, `Credit owed`, and `Cash available`), an accessible explanation control clarifying incomplete net-worth coverage, and a trend/sparkline only when verified ledger history supports it.

#### Scenario: User inspects Financial Position explanation and unverified history behavior
- **WHEN** portfolio balance history reports `flat_opening_only`, `partial_drift`, or `empty_accounts`
- **THEN** the hero card omits fabricated historical percentages or rising trend curves, renders the actual as-of date and currency scope, and provides an accessible explanation trigger describing what accounts are included

#### Scenario: User views Financial Position on desktop, tablet, and mobile
- **WHEN** the viewport changes between desktop (`>= 1024px`), tablet (`768px–1023px`), and mobile (`320px–767px`)
- **THEN** tabular numerals and the 3-column asset/debt/cash breakdown remain aligned without text overlap, horizontal overflow, or exaggerated glass blur obscuring dense numbers

### Requirement: Monthly summary presents four compact KPI cards distinguishing numerical direction from financial desirability

The Dashboard SHALL display four compact KPI cards (`Income`, `Spending`, `Saved`, and `Monthly Surplus`) using exact Phase 1 definitions, separating numeric change direction from favorable/unfavorable semantic color intent and omitting percentage badges when prior baselines are absent or non-positive.

#### Scenario: Monthly spending decreases relative to the fair elapsed comparison window
- **WHEN** attributed spending decreases compared with the prior period's comparable window
- **THEN** the Spending card displays a downward indicator styled with positive semantic intent, whereas a spending increase is styled with negative intent and zero or negative prior baselines omit percentage division cleanly

### Requirement: Credit-card reminder banner displays real statement dues, urgency state, and account navigation

The Dashboard SHALL display a compact reminder strip beneath the financial overview summary whenever active credit cards exist, distinguishing remaining billed dues from unbilled card debt and navigating to Accounts without creating a duplicate repayment workflow.

#### Scenario: Card has overdue, due-soon, or upcoming unpaid statement balance
- **WHEN** billing data reports an unpaid open statement on an active card
- **THEN** the card name, payment due date, remaining billed amount due, unbilled debt context, and urgency state render accurately and navigate cleanly to `/accounts`

#### Scenario: User has no credit cards or no unpaid statements due
- **WHEN** the user holds zero credit cards or all recorded statements are settled
- **THEN** the Dashboard hides the card reminder for cardless portfolios and displays a calm settled state (`No payment currently due`) when cards exist with zero open statement dues

### Requirement: Things Worth a Look displays deterministic rule-based attention signals capped to reduce noise

The Dashboard SHALL render up to three prioritized attention items strictly derived from Phase 1 billing, budget, goal, and cash-flow rules, linking every row to a valid destination route and displaying a calm neutral or positive state when no issues exist.

#### Scenario: Multiple domain signals exist or zero warnings exist
- **WHEN** overdue card statements, over-budget categories, and goal alerts coexist or none are triggered
- **THEN** visible rows prioritize critical billing first, cap items to avoid alert fatigue (adapting compactly on narrow viewports), show calm neutral feedback when healthy, and contain no AI-fabricated advice or dead action buttons

### Requirement: Monthly Budget Health surfaces planned limits, actual attributed spend, utilization, and top watch categories

The Dashboard SHALL render a compact Budget Health card showing planned budget, attributed actual spend, remaining balance, utilization percentage, overall progress indicator, unbudgeted spending callouts, and up to three categories approaching or exceeding their limits.

#### Scenario: Categories approach or exceed planned budget limits or no budgets exist
- **WHEN** one or more expense categories exceed or near `>= 85%` of their planned monthly allocation, or no budget exists for the selected month
- **THEN** the card renders over-budget/near-limit tags, highlights the top relevant categories with accurate utilization bars, distinguishes amortized attributed spend, navigates to `/budgets`, or renders a clear empty prompt when unconfigured

### Requirement: Recent Activity previews up to five non-mirror transactions with Accounts-consistent formatting and detail navigation

The Dashboard SHALL render up to five recent non-mirror transactions sorted by effective reporting date descending, displaying description, date, category, account, type icon, signed tabular amount, and currency, with navigation to full Transactions history and transaction detail inspection.

#### Scenario: User selects a recent transaction row or View activity link
- **WHEN** a user activates a row in Recent Activity or the `View activity` action
- **THEN** internal transfer mirror legs never appear twice, tabular signed amounts stay right-aligned, and navigation opens `/transactions` scoped to the month and target transaction inspector

### Requirement: Your Goals overview presents lifetime goal progress unaffected by the Dashboard month selector

The Dashboard SHALL render a lifetime summary of active, incomplete, completed, and needs-attention savings goals with overall weighted progress, up to three prioritized goal rows matching PocketPal Goals styling, and navigation to `/goals`.

#### Scenario: User switches Dashboard reporting month or has archived-only goals
- **WHEN** the user picks an earlier month in the Dashboard header or holds only archived goals
- **THEN** active lifetime saved/target progress remains unchanged rather than resetting per month, currencies never sum across differing goal currencies, goal amounts remain distinct from tracked cash assets, and archived-only portfolios explain their status cleanly

### Requirement: Future concepts banner stays visually subordinate with no fake analytics or dead controls

The Dashboard SHALL display a restrained footer banner identifying future concepts such as forecasting and automated insights clearly as preview concepts without synthetic numbers or broken buttons.

#### Scenario: User views the bottom of the Financial Overview page
- **WHEN** the Future Concepts strip renders below the core live workspace
- **THEN** it remains visually muted relative to live cards and displays no nonfunctional trigger or fabricated projection numbers

### Requirement: Privacy mode masks every Dashboard financial figure across text, tooltips, charts, and accessibility metadata

When `hideAccountBalances` privacy mode is active, every financial amount on the Dashboard MUST be replaced by the masked indicator across card values, breakdown sub-values, reminders, goals, budgets, recent transactions, attention signal badges, tooltips, `title` attributes, and screen-reader labels.

#### Scenario: User toggles balance privacy while viewing Dashboard metrics and overlays
- **WHEN** `hideAccountBalances` toggles on or off during an active session
- **THEN** all numeric currency values update immediately across DOM text, chart formatters, tooltip content, and ARIA attributes without leaking underlying figures

### Requirement: Dashboard adapts cleanly across desktop, tablet, mobile, themes, and error states

The Dashboard SHALL support Frosted Pearl and Midnight Emerald semantic tokens, section-isolated loading skeletons, empty states, and retryable error panels, with zero horizontal overflow across viewports from `320px` to `1920px` and full `prefers-reduced-motion` and `prefers-reduced-transparency` compliance.

#### Scenario: Dashboard is viewed at `320px` mobile width, `768px` tablet width, and `1440px` desktop width across both themes
- **WHEN** the user switches between light/dark themes and resizes across phone, iPad, and desktop breakpoints
- **THEN** KPI cards stack cleanly in a readable two-column mobile grid, charts fit without label clipping, attention items surface clearly ahead of secondary charts on narrow mobile screens, scrollable content clears the mobile dock safely, and section failures isolate with inline retry actions
