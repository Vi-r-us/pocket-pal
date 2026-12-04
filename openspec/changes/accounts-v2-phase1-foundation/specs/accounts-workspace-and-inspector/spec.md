# accounts-workspace-and-inspector Specification

## Purpose

Defines the "Your accounts" workspace—including quick type tabs, full-portfolio search, filtering, sorting, grouping, synchronized card/table views, active filter chips—and the responsive Account Details Inspector with safe edit, activation, reconciliation, and Transactions navigation actions.

## ADDED Requirements

### Requirement: Full-portfolio account query and net-worth filtering cover all matching accounts
The Accounts list endpoint and workspace SHALL support optional filtering by account type, active status, net-worth inclusion (`include_in_net_worth`), search query (`q` matching name, institution, or last four digits), and sorting while evaluating grouping and filtered counts across the complete matching account set.

#### Scenario: Grouping and filtering apply across the full matching portfolio
- **WHEN** the user filters to accounts included in net worth and groups results by Account type or Institution
- **THEN** the workspace requests the full matching result set with `include_in_net_worth` filter parity so group headers, item counts, and footer totals cover all matching accounts rather than a partial paginated subset

#### Scenario: Empty search or filter match preserves reset path
- **WHEN** active search terms or drawer filters match zero accounts
- **THEN** the workspace displays a clear empty state with one-action filter reset, while Overview KPIs continue reflecting the user's full active portfolio independently of workspace filters

### Requirement: Desktop/iPad Cards and Table views stay synchronized with mobile responsive cards and active filter chips
Desktop and iPad viewports SHALL provide an interactive `Cards | Table` toggle, iPhone viewports (`< 768px`) SHALL render responsive touch-friendly account cards, and all non-default filter criteria SHALL surface as removable chips with distinct Clear filters and Reset all actions.

#### Scenario: Filter drawer, badge counter, and chips synchronize bidirectionally
- **WHEN** the user applies non-default Status, Sort, Group by, or Net-worth-inclusion choices in the Refine accounts drawer/sheet or switches account-type tabs
- **THEN** the filter trigger badge displays the count of non-default drawer filters, removable active chips appear for each active Type, Status, Net worth, Group by, or Search criterion, removing a chip clears only that criterion, and "Clear filters" resets drawer criteria without erasing search

### Requirement: Responsive Account Details Inspector presents real account metadata and non-statement credit health
Selecting any account card or table row SHALL open the responsive Account Details Inspector (right-side drawer on desktop/iPad and bottom sheet on iPhone) displaying real recorded balance or liability, account metadata, credit-card limit utilization metadata when applicable, and safe Phase 1 actions.

#### Scenario: Inspecting a credit-card account in Phase 1
- **WHEN** the user opens Account Details for an active credit-card account
- **THEN** the inspector displays outstanding debt derived from the account ledger, configured credit limit, calculated available credit and utilization ratio (without claiming unverified billing statements or upcoming payment dues), configured statement/due days labeled as metadata, and omits Phase 2 "Pay card" or card billing workflows

#### Scenario: Safe status toggling and Transactions deep link without account deletion
- **WHEN** the user inspects an account's details
- **THEN** the inspector provides Edit account, Reconcile balance, Activate or Deactivate (requiring confirmation before changing status), and a "View in Transactions" link that opens the Transactions ledger pre-filtered to that account, while omitting Delete account completely
