# Spec Delta

## Purpose

Defines user interaction flows, validation, responsive modal/sheet behavior, unsaved-change protection, and cleanup of non-functional actions for creating, editing, cloning, copying, and deleting monthly budgets.

## ADDED Requirements

### Requirement: Create and edit budget workflow supports type filtering, running totals, and duplicate prevention
The budget creation and editing dialog/sheet SHALL provide Expense/Income/Savings type selection (locked in Edit mode), grouped/searchable category selection, add/remove multi-row entry, live running allocation total, duplicate-category prevention, and existing-allocation guards.

#### Scenario: Multi-row creation validates inputs and disables duplicate submission
- **WHEN** a user selects `Expense`, adds two categories (`Groceries` and `Dining`), enters decimal major amounts, or attempts to select the same category twice
- **THEN** only active categories matching the selected type appear, a live running total displays formatted currency in `tabular-nums`, duplicate selections or invalid/negative amounts surface accessible inline errors without dispatching requests, and valid submission locks the primary button until `/budgets/month/:yyyyMm` completes

#### Scenario: Editing a category budget updates only the planned allocation
- **WHEN** a user edits an existing category's target and submits changes
- **THEN** month and category stay locked cleanly to that entry (directing cross-month copying to Clone), historical transactions and balances remain untouched, and the summary refreshes smoothly

### Requirement: Create and edit dialogs protect unsaved edits and adapt to mobile bottom sheets
Budget creation and editing overlays SHALL present as centered Liquid Glass-styled modals on Desktop/iPad (`>= 768px`) and scrollable sticky-footer bottom sheets on iPhone (`< 768px`) with confirmation before discarding dirty edits.

#### Scenario: Dismissing dirty budget form prompts confirmation without data loss
- **WHEN** a user modifies any category or amount inside Create or Edit Budget and clicks Cancel, outside the overlay, or presses Escape
- **THEN** a confirmation dialog asks whether to keep editing or discard unsaved changes before closing, and iPhone viewports keep the action footer visible above safe-area bottom clearance without input clipping

### Requirement: Clone category and Copy month preserve skip/overwrite rules and protect historical data
Clone Category and Copy Month dialogs SHALL refine visual presentation while preserving existing destination conflict checks, `skip` versus `overwrite` strategies, and strict isolation from transactions and account balances.

#### Scenario: Copying budgets between months previews conflicts and never touches transactions
- **WHEN** a user copies budgets from the active month into a different destination month with `Skip existing` or `Overwrite existing` selected
- **THEN** destination conflicts display clearly, same-month submission is blocked, explicit messaging confirms transactions and balances are untouched, and confirming submits the atomic Phase 1 `PUT /budgets/month/:yyyyMm` payload

### Requirement: Delete budget confirms target removal and omits dead Reset actions
Budget row and inspector action menus SHALL expose functional View/Edit/Clone/Delete operations with explicit confirmation on deletion and SHALL remove the existing non-functional `Reset` menu item.

#### Scenario: Deleting a category budget retains transactions and removes dead Reset action
- **WHEN** a user opens actions on any desktop table row, iPad inspector, or mobile category card and chooses `Delete`
- **THEN** no `Reset` menu item appears, the delete confirmation names the category and month while noting existing transactions remain intact (as unbudgeted expenses if expense-type), and confirmation calls `DELETE /budgets/month/:yyyyMm/category/:categoryId` and refreshes the summary
