# accounts-overview-and-distribution Specification

## Purpose

Defines the Phase 1 Accounts overview hierarchy that separates active liquid assets from credit-card liabilities, enforces multi-currency valuation safety, presents the "Where your money sits" asset distribution donut, and preserves responsive Liquid Glass fidelity across desktop, iPad, and iPhone in Midnight Emerald and Frosted Pearl.

## ADDED Requirements

### Requirement: Asset-versus-liability overview separates tracked assets from credit liabilities
The Accounts overview SHALL present a dominant Tracked Assets hero summarizing active bank, savings, and cash asset balances, a Savings supporting card showing active savings balance and asset share, and a third supporting card showing Credit outstanding liability when active credit cards exist or Bank and cash otherwise.

#### Scenario: Active portfolio includes credit cards
- **WHEN** the user has at least one active credit-card account with recorded debt alongside active asset accounts in the same currency
- **THEN** Tracked Assets excludes credit-card balances, Credit outstanding displays the liability magnitude distinctly from assets with no unverified billing-due claims, active and total account counts render only as secondary header metadata, and no global cashflow "vs last month" delta or historical ledger trend chart appears

#### Scenario: Active portfolio contains only asset accounts
- **WHEN** the user has active bank, savings, or cash accounts and no active credit-card accounts
- **THEN** the third summary card displays combined active Bank and cash totals (or Bank accounts when no cash account is active) and active account counts reconcile cleanly to the full active account set

### Requirement: Portfolio overview and asset distribution prevent silent cross-currency summation
Overview KPI totals and asset distribution allocations SHALL compute aggregates only within a single unambiguous currency context and MUST guard multi-currency portfolios against raw cross-currency addition when no FX valuation policy is established.

#### Scenario: Multi-currency active accounts are present
- **WHEN** active accounts span more than one currency code
- **THEN** the overview and asset distribution either scope calculations cleanly to a user-selected currency or present an explicit multi-currency summary notice instead of summing raw minor units across currencies

### Requirement: Current asset distribution chart reflects positive active asset balances by type
The "Where your money sits" analytics panel SHALL visualize positive balances of active bank, savings, and cash accounts by type, exclude credit-card liabilities and overdrawn negative balances, and let users filter the account workspace by selecting an asset category.

#### Scenario: Filtering workspace via asset distribution legend
- **WHEN** the user activates an account type row (e.g. Savings) inside the asset distribution panel
- **THEN** the Your Accounts workspace filters to that account type and active status while updating active filter indicators without altering overall overview totals

#### Scenario: No positive active asset balances exist
- **WHEN** active asset accounts all have zero or negative balances (or only credit-card accounts exist)
- **THEN** the distribution panel displays a clear non-error empty state explaining that positive asset balances are required instead of rendering broken chart segments

### Requirement: Responsive Liquid Glass layout, dual polarity, and accessibility preferences apply consistently
The Accounts page SHALL integrate with the shared application shell without duplicate headers or navigation chrome and SHALL adapt card hierarchy, touch targets, tabular numeral alignment, and visual effects across Desktop, iPad, iPhone, Midnight Emerald, and Frosted Pearl.

#### Scenario: Responsive ordering and viewport adaptation
- **WHEN** the user opens Accounts on iPhone (`< 768px`), iPad (`768px–1279px`), or Desktop (`>= 1280px`)
- **THEN** monetary amounts use tabular numerals (`tabular-nums`), iPhone places Tracked Assets above supporting KPIs and shows compact Your Accounts cards above distribution without horizontal overflow down to `320px`, and reduced-motion and reduced-transparency OS preferences remain legible in both themes
