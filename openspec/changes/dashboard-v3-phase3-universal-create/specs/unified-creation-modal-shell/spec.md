# unified-creation-modal-shell Specification

## Purpose

Defines the shared presentation anatomy, responsive desktop dialog vs. mobile bottom-sheet framing, standardized dirty-draft confirmation, pending submission safety guards, and preservation of domain-specific creation logic across PocketPal's Transaction, Account, Budget, and Goal workflows.

## ADDED Requirements

### Requirement: All four entity creation experiences share one consistent responsive modal anatomy

Every Transaction, Account, Budget, and Goal creation flow SHALL share one consistent visual shell across desktop/tablet (`>= 768px`) and mobile (`< 768px`), featuring an accented opaque header (`entity icon`, uppercase eyebrow, title, description, close button), optional stage progress strip, scrollable opaque form body, and persistent sticky footer.

#### Scenario: Desktop and tablet render an opaque form dialog framed with subtle theme accenting
- **WHEN** a user opens any Transaction, Account, Budget, or Goal modal on `>= 768px` viewports in Frosted Pearl or Midnight Emerald
- **THEN** the dialog renders centered with consistent border radius, subtle header accent tint, high-contrast opaque form and footer surfaces (`<= 88dvh` max height), independent body scrolling for long forms, and width suited cleanly to single-panel forms vs. multi-field wizards without horizontal clipping

#### Scenario: Mobile renders a bottom sheet with drag handle, scrollable body, and safe-area sticky footer
- **WHEN** a user opens any creation modal on mobile (`< 768px`, `320px–430px`)
- **THEN** the form slides up cleanly as a rounded upper-corner bottom sheet (`~91dvh`–`92dvh` max height) with top drag handle, vertically scrollable form body accommodating mobile soft keyboards, sticky action footer padded for device safe-area insets, and nested dropdown/date pickers layering properly above the sheet

### Requirement: Feature-specific workflows and business invariants remain preserved inside the shared shell

Adopting the unified modal shell SHALL NOT alter or collapse feature-specific steps, field rules, or financial accounting semantics for Transactions, Accounts, Budgets, or Goals.

#### Scenario: Transactions and Accounts preserve multi-step progress indicators while Budgets and Goals omit step bars
- **WHEN** creating or editing a Transaction (2 stages: `Details` → `Review`) or Account (3 stages: `Account details` → `Financial setup` → `Review & preferences`)
- **THEN** the shared step indicator renders current, completed, and pending stages with stage-appropriate Back/Continue/Review navigation; **WHEN** creating or editing a single-stage Budget or Goal, no multi-step progress bar is rendered

#### Scenario: Creating a Goal, Budget, Account, or Transaction enforces unchanged financial rules
- **WHEN** a user submits any creation workflow from Dashboard or a feature page
- **THEN** Transactions preserve expense spreading (`1–24` months), `accounting_date` deferral, and savings `allocate` vs. `transfer` balance effects; Accounts preserve opening balances, credit-card billing cycles, and currency minor units; Budgets enforce duplicate category/month checks without moving account money; and Goals create dedicated savings categories automatically without transferring funds

### Requirement: Standardized unsaved-draft confirmation protects edits across all modals

Dismissing any pristine creation or editing modal SHALL close immediately, whereas attempting to dismiss a modified (`dirty`) form via Close, Cancel, Escape, or outside interaction SHALL present one consistent confirmation dialog before discarding user edits.

#### Scenario: Clean forms close immediately while dirty forms prompt Discard this draft?
- **WHEN** a user modifies any field in a Transaction, Account, Budget, or Goal modal and attempts to dismiss via Escape, backdrop click, Cancel, or Close icon
- **THEN** an accessible alert dialog renders titled `Discard this draft?` offering `Keep editing` (keeping the form open with all entered data and restoring focus inside the modal) and `Discard draft` (closing both overlays without saving and returning focus to the invoking trigger)

### Requirement: Submission safety locks duplicate writes and preserves entered data on failure

Activating submit inside any unified modal SHALL enforce single-flight submission protection with visible loading feedback, block accidental dismissal while saving is in progress, and keep entered values intact when validation or network errors occur.

#### Scenario: Pending submissions lock controls and API failures preserve entered drafts
- **WHEN** a user triggers final creation or update submission and the request is in flight or fails with a validation/server error
- **THEN** submit, close, Escape, and outside-dismissal interactions remain locked with a loading spinner on the primary CTA while the request runs; if the request fails, the dialog stays open with an accessible inline alert describing the server or validation error and retains every user-entered value without showing a success toast
