# universal-create-launcher Specification

## Purpose

Defines the Dashboard's animated Universal Create trigger, responsive four-entity creation launcher menu (`Transaction`, `Account`, `Budget`, `Goal`), centralized single-session creation host, contextual default prefill propagation, and cross-feature cache synchronization across desktop, tablet, and mobile viewports.

## ADDED Requirements

### Requirement: Dashboard header presents the animated Universal Create trigger

The application header on the Dashboard route SHALL replace the direct transaction creation trigger with a single primary `+ Create` trigger exposing `aria-expanded` and `aria-haspopup` accessibility state, animated icon rotation (`45deg` when expanded), and responsive sizing matching the existing header primary-button visual hierarchy.

#### Scenario: Activating the Create trigger toggles launcher visibility and accessible state
- **WHEN** a desktop or tablet user clicks or activates the Dashboard `+ Create` header button with the keyboard
- **THEN** the universal launcher menu opens anchored cleanly inside the viewport without immediately launching a transaction form, `aria-expanded` changes from `"false"` to `"true"`, and the plus icon rotates smoothly (`45deg`) within 180–280 ms

#### Scenario: Mobile header presents a compact circular trigger above the bottom dock
- **WHEN** the user views the Dashboard on a mobile viewport (`< 768px`)
- **THEN** the primary `+` Create button remains compact alongside the header avatar without horizontal clipping, opens a rounded bottom-sheet launcher on activation, and does not overlap or obscure the floating bottom navigation dock

### Requirement: Universal Create menu exposes exactly four entity options in a responsive 2x2 grid

Opening the Universal Create menu SHALL present a two-column by two-row grid containing exactly `Transaction` ("Record money"), `Account` ("Track a balance"), `Budget` ("Plan spending"), and `Goal` ("Save with purpose"), with semantic iconography, keyboard focus indicators, and zero disabled placeholder tiles.

#### Scenario: Desktop and tablet render an anchored translucent-headed 2x2 popover menu
- **WHEN** the Universal Create launcher opens on viewports `>= 768px` (including tablet portrait `768x1024` and laptop/desktop widths up to `1920x1080`)
- **THEN** a compact menu panel (`~354px` target width, Liquid Glass header accent above an opaque readable 2×2 action grid and factual ledger footer) appears anchored near the `+ Create` trigger with viewport collision clamping, trapping or managing focus cleanly and closing via `Escape`, the close button, or an outside pointer click

#### Scenario: Mobile renders a safe-area-aware bottom-sheet launcher with smooth restrained motion
- **WHEN** the Universal Create launcher opens on mobile viewports (`< 768px`, `320px–430px`)
- **THEN** the launcher slides up as a bottom sheet with rounded upper corners, drag handle bar, 2×2 action grid with touch-friendly (`>= 44px`) hit targets, explicit close button, and bottom safe-area inset spacing cleanly above screen edges

#### Scenario: Reduced-motion environments suppress decorative launcher motion
- **WHEN** the user's environment specifies `prefers-reduced-motion: reduce`
- **THEN** trigger icon rotation, tile hover lift, and menu enter/exit motion resolve immediately without distracting motion while all launcher interactions continue working identically

### Requirement: Selecting a launcher option transitions atomically to a single active creation session

Selecting an option inside the Universal Create launcher SHALL close the launcher menu first, open only the chosen entity's creation experience inside the centralized host without opening from or navigating away to another page, and prevent stacked overlays or duplicate launches from rapid repeated activation.

#### Scenario: Selecting any of the four entities opens its workflow directly on Dashboard
- **WHEN** the user selects `Transaction`, `Account`, `Budget`, or `Goal` from the Dashboard launcher
- **THEN** the launcher closes cleanly so no menu remains underneath, the chosen entity's lazy-loaded creation form opens centered (desktop/tablet) or as a bottom sheet (mobile) while the user remains on `/dashboard`, and activating other launcher items while a creation dialog is open is blocked

#### Scenario: Dismissing the launcher restores focus cleanly
- **WHEN** the user dismisses the Universal Create launcher using `Escape`, the close control, or backdrop interaction without picking an option
- **THEN** the launcher closes cleanly and keyboard focus returns to the `+ Create` header trigger button

### Requirement: Centralized creation host propagates route context and synchronizes queries across features

Opening a creation workflow through the centralized host SHALL pass explicit typed contextual defaults (such as Dashboard's selected reporting month for Budgets and preferred currency), lazy-load feature bundles on demand, and synchronize affected queries, view refresh revisions, and toast notifications after creation succeeds.

#### Scenario: Creating a Budget from Dashboard inherits the selected reporting month
- **WHEN** the user selects a specific reporting month on Dashboard (for example `2026-10`), opens `+ Create`, and chooses `Budget`
- **THEN** the Budget creation modal initializes to that selected reporting month (`2026-10`) rather than falling back blindly to the system calendar month

#### Scenario: Successful creation refreshes affected financial summaries without duplicating business writes
- **WHEN** a user submits a valid new Transaction, Account, Budget, or Goal from the centralized creation host
- **THEN** a single normalized confirmation notification appears, shared caches for accounts, transactions, budgets, goals, and categories invalidate or refresh any mounted workspace summaries cleanly, and Dashboard panels reflect the newly created record immediately without a full page reload
