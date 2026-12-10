## MODIFIED Requirements

### Requirement: Shared shell preserves existing cross-route header and layout contracts

Updates to the shell, cards, or table primitives SHALL NOT regress layout, header month pickers, overflow actions, or primary creation buttons across routes: `/dashboard` SHALL render the animated `+ Create` universal launcher in the header action slot, whereas dedicated feature routes SHALL preserve direct header creation buttons opening their respective modals immediately.

#### Scenario: Route-injected header controls and primary actions continue to work on other pages
- **WHEN** a user visits Budgets or Accounts and interacts with the header month picker, overflow menu (`Copy month`), or primary header action button (`Add Account`, `Add Budget`, `New transaction`)
- **THEN** the controls render cleanly at all responsive breakpoints and trigger the exact existing page behaviors

#### Scenario: Dashboard header exposes the Universal Create launcher without breaking neighboring controls
- **WHEN** a user views `/dashboard` on desktop, tablet, or mobile viewports
- **THEN** the header renders the reporting-month selector, balance-privacy toggle, and animated `+ Create` trigger beside the profile avatar control without horizontal wrapping collisions or bottom-dock overlap

#### Scenario: Dedicated feature routes continue opening their respective creation modals directly
- **WHEN** a user visits `/accounts`, `/transactions`, `/budgets`, `/goals`, or `/settings/categories` and activates the header primary button (`Add Account`, `New transaction`, `Add Budget`, `New goal`, or `Add Category Group`)
- **THEN** the corresponding domain creation modal opens directly without routing through the Dashboard four-option launcher menu, while header month pickers and overflow actions continue working cleanly across all breakpoints
