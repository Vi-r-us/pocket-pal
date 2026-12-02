# Design

## Context

See [proposal.md](proposal.md) for motivation and high-level changes.

### Existing Implementation Analysis (Local Phases 1–4 Baseline)

- **`frontend/src/pages/TransactionsPage.tsx`**:
  - Holds `selectedTransactionIds: Set<number>` and renders an inline Phase 1 bar (`Clear selection`, `Delete selected`) plus a desktop header checkbox (`checked={allVisibleSelected}` without indeterminate state).
  - `fetchTransactions` (lines 279–282) currently prunes `selectedTransactionIds` down to `visibleIds` on every fetch, making multi-page selection impossible, while `handleDeleteTransactions` (lines 453–485) executes `Promise.allSettled(deleteTransactionIds.map((id) => api.delete('/transactions/' + id)))`. Client-side parallel `DELETE` calls are **non-atomic**: partial failures leave half-deleted sets, and selecting both legs of an internal transfer triggers concurrent `deleteTransaction` calls that race on the same `transfer_group_id` and account balances.
  - Changing filters, period, or sorting resets `page` to `1` and clears `selectedTransactionIds`.
- **`frontend/src/features/transactions/components/TransactionsActivityFeed.tsx`**:
  - Permanently renders a `<Checkbox>` on every iPad (`md:`) and iPhone row, cluttering normal browsing and conflicting with the approved v3 mockup (`design/transaction page/pocketpal-liquid-glass-mockup-v3.html`), where normal rows stay clean and a `Select` / `Cancel` button toggles `selectionMode` (`.feed-checkbox` circles swapping out `.feed-icon`).
- **`frontend/src/components/layout/AppShell.tsx`**:
  - Renders the fixed iPhone bottom dock (`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 ... md:hidden`). Without coordination, a bottom-pinned floating bulk bar on iPhone would collide with the mobile dock.
- **`backend/src/services/transaction.service.js`, `transaction.routes.js`, `transaction.validation.js`**:
  - `buildTransactionsWhere(userId, params)` builds the canonical filter predicate shared by `fetchTransactions` and `fetchTransactionSummary` (`user_id`, `account_id`, `category_id`, `type`, `source`, `amount_min`, `amount_max`, `q` across `description` + `notes`, and `COALESCE(accounting_date, timestamp)` for `date_from`/`date_to`).
  - `deleteTransaction(userId, transactionId)` resolves `findLinkedTransactions(userId, transaction)` (internal transfer pairs via `transfer_group_id` and spread slices via `amortization.group_id`), reverses `getBalanceDeltaFromTransaction(leg)` on each `Account` inside `sequelize.transaction(...)`, and soft-deletes (`paranoid: true`) each leg.
  - `updateTransaction(userId, transactionId, data)` enforces `transfer_leg === "mirror"` read-only rejection, blocks `category_id` edits on `isInternalTransferSavings` and `getAmortizationGroupId`, and validates `normalizeTransactionType(category.type) === nextType`.
  - `budget.service.js` (`getBudgetSummary`) aggregates spending per `category_id` using `amount_base_minor`, and `goal.service.js` aggregates `savings` contributions by `category_id`. Neither alters account balances when `category_id` changes on eligible transactions.
- **No `transactions` foreign-key cascades**: Only `Goal` and `Budget` reference `Category`; no child table cascades from `transactions.transaction_id` (`transactions` uses soft delete via `deleted_at`).

---

## Goals / Non-Goals

**Goals:**
- Support explicit ID selection across pages **and** server-authoritative `all_matching` selection with `expected_total` concurrency verification.
- Provide atomic, single-DB-transaction bulk delete and bulk category reassignment on the backend, deduplicating linked transfer/amortization groups cleanly.
- Provide injection-safe, full-scope CSV export from the backend preserving Phase 4 `notes`, Unicode, precision across currency minor units, and RFC 4180 quoting.
- Match the Liquid Glass v3 selection UX (`design/transaction page/pocketpal-liquid-glass-mockup-v3.html`) faithfully across Desktop, iPad, and iPhone in Midnight Emerald and Frosted Pearl.

**Non-Goals:**
- Bulk duplication (explicitly deferred out of scope).
- Database migrations or new columns/tables.
- New npm dependencies on frontend or backend.
- Direct batch re-categorization of linked internal transfer pairs or amortized spread expense slices (blocked safely with clear user guidance).

---

## Decisions

### 1. Selection-State & Scope Architecture

Represent selection explicitly as a discriminated union rather than overloading a bare `Set<number>`:

```ts
export type TransactionSelectionScope =
  | {
      kind: "ids"
      ids: number[]
    }
  | {
      kind: "all_matching"
      expectedTotal: number
      excludedIds: number[]
    }
```

- **Supporting state in `TransactionsPage`:**
  - `selectionScope: TransactionSelectionScope` (default `{ kind: "ids", ids: [] }`)
  - `isSelectionMode: boolean` (controls tablet/mobile circular selection indicators and iPhone bottom-dock suppression; automatically set `false` when cancelled/cleared)
  - `selectedRowCache: Map<number, TransactionTableRow>` (caches rows seen during the current active query so client-side checks know types/linked flags for multi-page `ids` without re-fetching)
- **Active query signature & hygiene matrix:**

| User / System Event | `ids` Scope | `all_matching` Scope | `isSelectionMode` |
| :--- | :--- | :--- | :--- |
| Check/uncheck row | Adds/removes ID in `ids` | Adds/removes ID in `excludedIds` (if all excluded -> resets to empty `ids`) | Preserved (`true` on mobile/tablet) |
| Toggle header "Select page" | Adds all `rows` on current page (or removes them if all on page checked) | Unchecking removes current page IDs into `excludedIds`; checking removes current page IDs from `excludedIds` | Preserved |
| Click "Select all N matching" | Switches to `{ kind: "all_matching", expectedTotal: total, excludedIds: [] }` | No-op | Preserved |
| Change `page` or `limit` | **Preserved** (`ids` kept; `selectedRowCache` retains visited rows) | **Preserved** (`expectedTotal` & `excludedIds` kept) | Preserved |
| Change filters, period, search, or sort | **Cleared** to `{ kind: "ids", ids: [] }` | **Cleared** | Reset to `false` |
| Data refresh (same query, e.g. single edit/delete) | Reconcile current-page vanished IDs + update `expectedTotal` only via server truth; on single delete remove deleted ID(s) | Clear selection on ledger mutation (`delete`/`edit`/`create`) so `all_matching` never drifts silently; reconcile on manual retry | Preserved on passive retry; cleared after mutations |
| Click `Clear` or `Cancel` | Cleared to empty `ids` | Reset to empty `ids` | Reset to `false` |

- **Header checkbox tri-state on Desktop:**
  - On Desktop `DataTableBase` header cell: `checked={allVisibleSelected ? true : someVisibleSelected ? "indeterminate" : false}` (Radix `Checkbox` supports `"indeterminate"` natively; extend `Checkbox` indicator icon check cleanly if needed so `"indeterminate"` displays a horizontal dash matching `#select-page:indeterminate` in the mockup).

---

### 2. Server-Authoritative `all_matching` Resolution & Concurrency Control

Can the backend safely support "Select all matching"? **Yes**, because:
1. Both `GET /api/v1/transactions` and `GET /api/v1/transactions/summary` share one pure `buildTransactionsWhere(userId, filterParams)` builder.
2. Recomputing the exact matching set inside `sequelize.transaction(...)` guarantees zero reliance on truncated client memory.
3. Passing `expected_total` (captured from `total` on the client when `all_matching` was activated) allows the server to abort with `409 Conflict` if any matching transaction was added, deleted, or modified to enter/leave the filter window concurrently.

**Unified Server Scope Payload (`scope` object):**
```json
// Mode A: Explicit IDs (current page or cross-page manual picks)
{
  "mode": "ids",
  "transaction_ids": [265, 268, 270]
}

// Mode B: All matching active filter query (with optional exclusions)
{
  "mode": "filter",
  "filters": {
    "q": "zepto",
    "type": "expense",
    "source": "manual",
    "account_id": 1,
    "category_id": 3,
    "amount_min": 10000,
    "amount_max": 500000,
    "date_from": "2026-11-01",
    "date_to": "2026-11-30"
  },
  "exclude_ids": [269],
  "expected_total": 46
}
```
- When `mode === "ids"`: server deduplicates `transaction_ids` (1..500 per request guard; clear error if exceeded), fetches all matching rows scoped by `user_id: req.user.user_id`. If `foundRows.length !== uniqueIds.length`, throws `404` (`"One or more selected transactions could not be found"`), preventing cross-user probing (`404` matches existing `fetchTransaction` ownership semantics).
- When `mode === "filter"`: server builds `where = buildTransactionsWhere(userId, filters)`. If `expected_total` is provided, server first checks `totalMatching = await Transaction.count({ where, transaction: dbTx })`; if `totalMatching !== expected_total`, rolls back immediately and throws `409 Conflict` (`"Matching transactions changed (${expected_total} expected, ${totalMatching} found). Refresh and review your selection before continuing."`). Then if `exclude_ids?.length`, excludes `transaction_id NOT IN exclude_ids` (capped gracefully, e.g., `<= 500`). If final resolved set is empty (`length === 0`), throws `400` (`"No matching transactions selected"`).

---

### 3. Proposed API Contracts

Register static bulk/export routes **before** `router.route("/:id")` in `backend/src/routes/transaction.routes.js` so Express 5 does not capture `"bulk"` or `"export"` as `:id`:

1. **`POST /api/v1/transactions/bulk/preview`** (`verifyJWT`)
   - **Body:** `{ scope }` (`ids` or `filter`)
   - **Response (`200 ApiResponse`):**
     ```json
     {
       "statusCode": 200,
       "success": true,
       "message": "Bulk selection preview computed",
       "data": {
         "matched_count": 12,
         "effective_delete_count": 14,
         "linked_extra_count": 2,
         "distinct_types": ["expense"],
         "has_mixed_types": false,
         "has_internal_transfer": false,
         "has_mirror_leg": false,
         "has_amortized_slice": true,
         "can_bulk_recategorize": false,
         "recategorize_block_reason": "amortized_or_transfer",
         "common_category_id": 3
       }
     }
     ```
   - **Rationale:** Gives the confirmation dialog exact server-verified numbers (`matched_count` vs `effective_delete_count` when transfers/amortizations expand across unviewed pages) and catches mixed types or linked blocks before the user even selects a category.

2. **`PATCH /api/v1/transactions/bulk/category`** (`verifyJWT`)
   - **Body:** `{ scope, category_id: number }`
   - **Behavior:**
     - Validates `scope` & `category_id` via Joi.
     - Inside `sequelize.transaction(...)`:
       1. Resolves target rows for `userId` (`expected_total` guard on `filter`, ownership guard on `ids`).
       2. Computes distinct normalized types (`normalizeTransactionType(tx.type)`). If `distinctTypes.length !== 1`, throws `400` (`"Bulk category changes require transactions of a single type"`).
       3. Checks every row against existing edit guards: rejects (`400`) if any row has `metadata.transfer_leg === "mirror"`, `isTransferSavingsTransaction(tx) && isInternalTransferSavings(metadata)`, or `getAmortizationGroupId(tx)`.
       4. Resolves target `Category` (`user_id: null | userId`, `is_active: true`), checks `UserHiddenCategory` (`findOne({ where: { user_id: userId, category_id } })` -> reject `400` if hidden), and asserts `normalizeTransactionType(category.type) === singleType` (`400` on mismatch).
       5. Performs bulk `Transaction.update({ category_id }, { where: { user_id: userId, transaction_id: resolvedIds }, transaction: dbTransaction })`.
       6. Emits non-blocking `void createLog(...)` audit record (`action: "transaction_bulk_category"`, counts & `category_id` only — zero `notes` or descriptions).
     - **Response (`200 ApiResponse`):** `{ updated_count, category_id, transaction_type }`.

3. **`POST /api/v1/transactions/bulk/delete`** (`verifyJWT`) *(Uses `POST` instead of `DELETE` body because HTTP `DELETE` request bodies are stripped by some proxies/clients and axios `api.delete` options ergonomics)*
   - **Body:** `{ scope }`
   - **Behavior:**
     - Inside `sequelize.transaction(...)`:
       1. Resolves initial selected transactions for `userId` (`expected_total` guard on `filter`, strict ownership check on `ids`).
       2. Collects linked groups **once per group** in deterministic order:
          - Unique `transfer_group_id` values -> queries all user transactions in those groups (`[Op.or]` on `metadata.transfer_group_id`).
          - Unique `amortization.group_id` values -> queries all user transactions in those groups.
          - Builds a deduplicated `Map<number, Transaction>` (`allAffectedRows`) ordered deterministically by `account_id ASC, transaction_id ASC`.
       3. Aggregates net balance reversal per `account_id`:
          `balanceReversalByAccount.set(row.account_id, prev + (-getBalanceDeltaFromTransaction(row)))`.
       4. Locks/verifies affected `Account` rows belonging to `userId` (`Account.findAll({ where: { user_id: userId, account_id: [...accountIds] }, transaction: dbTransaction })`) and applies each non-zero net reversal via `account.increment("balance_minor", { by: netReverseDelta, transaction: dbTransaction })`.
       5. Soft-deletes all resolved transactions in one call (`Transaction.destroy({ where: { user_id: userId, transaction_id: allAffectedIds }, transaction: dbTransaction })`) — note `Transaction` has `paranoid: true`, so `deleted_at` is stamped atomically.
       6. Emits non-blocking `void createLog(...)` audit record (`action: "transaction_bulk_delete"`, `requested_count`, `deleted_count`).
     - **Idempotency / Concurrency:** Because soft-deleted rows get `deleted_at IS NOT NULL`, an identical retry finds either `0` matching rows (`404` for `ids`, `409` or `400` for `filter`), guaranteeing account balances are **never** reversed twice. All-or-nothing rollback ensures no partial deletion occurs on error.
     - **Response (`200 ApiResponse`):** `{ requested_count, deleted_count, linked_extra_count, affected_account_ids }`.

4. **`POST /api/v1/transactions/export`** (`verifyJWT`)
   - **Body:** `{ scope, sort_by?: "timestamp" | "amount_minor", sort_order?: "asc" | "desc" }`
   - **Why `POST`?** Sending `transaction_ids[]` or search query `q` in a `POST` body keeps private search strings/notes/IDs out of browser URLs, proxy logs, and `Referer` headers, and handles arbitrarily large `ids` sets cleanly without URL length limits.
   - **Behavior:**
     - Validates `scope` & sort params via Joi.
     - Resolves matching rows owned by `req.user.user_id` (ordered by `sort_by`/`sort_order`, tie-breaker `transaction_id DESC`), including `Account` (`name`, `currency_code`), `Category` (`name`), and looking up `Currency.minor_unit` (map cached per export request) to format amounts cleanly via integer-string/BigInt decimal formatting (`formatMinorAmountExact`) without float rounding drift!
     - Streams/responds with `200 OK`, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="pocketpal-transactions-<YYYY-MM-DD>.csv"`, `Cache-Control: no-store`.
     - Frontend uses `api` axios client (`responseType: 'blob'` / raw fetch wrapper using same refresh-retry helper or dedicated `downloadCsv` helper in `frontend/src/features/transactions/utils/bulkSelection.ts` using `api` with `responseType: 'blob'`) to trigger Blob download and surface normalized errors on 4xx/5xx without silent navigation errors.

---

### 4. CSV Format & Injection / Note Representation Design

Columns exported cleanly in order:
`Transaction ID,Date,Time,Type,Description,Account,Category,Amount,Currency,Source,Notes,Financial Detail`

1. **Phase 4 Notes Representation:**
   - Reuse `notesToPlainText(row.notes)` from `backend/src/utils/transactionNotes.js` for the `Notes` column! Why? `notesToPlainText` already parses the canonical Markdown AST (`paragraph`, `bullet_list`, `ordered_list`, bold/italic spans) cleanly into readable structured plain text (with line breaks preserved across paragraphs and list items) without raw `**`/`*` syntax noise, and returns `""` when `notes` is null.
2. **Precision & Currency Formatting:**
   - `Amount` column formats signed exact decimal string using the transaction currency's `Currency.minor_unit` (fallback `2`): `expense` prefixed `-` (ASCII hyphen for spreadsheet numeric parsing!), `income` unsigned positive (`1250.50`), `savings` unsigned (`5000.00`), e.g. `formatCsvAmount(amount_minor, minorUnit, type)` using integer arithmetic (`quotient` and zero-padded `remainder` so even `BIGINT` values beyond `Number.MAX_SAFE_INTEGER` never suffer float loss!). `Currency` sits in its own explicit column (`INR`, `USD`, `JPY`, etc.) so multi-currency exports remain unambiguous.
3. **Spreadsheet Formula Injection & RFC 4180 Safety (`backend/src/utils/transactionCsv.js`):**
   - Output begins with UTF-8 BOM `\uFEFF` so Excel opens Unicode (`₹`, accented names, emoji in notes) cleanly, and uses `\r\n` line endings.
   - Every cell escapes `"` as `""` and wraps in `"..."`.
   - Every **text** cell (all columns except signed numeric `Amount` and integer `Transaction ID`) matching `/^[\s\t\r\n]*[=+\-@]/` (or leading `\t` / `\r` followed by formula chars) is neutralized with a leading single quote `'` inside the quotes so malicious descriptions/notes starting with `=cmd|...`, `+SUM(...)`, `@IMPORT`, or `\t=1+1` cannot execute in Excel/Google Sheets/Calc. Note: negative `Amount` (`-2280.00`) is intentionally excluded from `'` prefixing when strictly matching numeric pattern `/^-?\d+(\.\d+)?$/`, matching the mockup rule (`i !== 7`).

---

### 5. Responsive UI & Visual Fidelity (Liquid Glass v3 Mockup)

Match `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` lines 558–653 and 783–819 using existing semantic tokens (`--glass-bg-strong`, `--stroke-strong`, `--accent` / `v3-accent`, `--negative` / `destructive`, `--chip`, `--raised`):

- **iPad & iPhone Header Selection Toggle (`TransactionsPage`):**
  - Place a compact `Select` / `Cancel` button (`aria-pressed={isSelectionMode}`) immediately beside `{total} transactions` in the `Recent activity` panel header, visible at `< xl` (`xl:hidden`), hidden on Desktop (`>= 1280px`) where checkboxes are always visible in column 1.
- **iPad & iPhone Activity Feed (`TransactionsActivityFeed`):**
  - Remove the permanent `<Checkbox>` column from normal feed rows.
  - When `isSelectionMode === false`: show category icon tiles (`.feed-icon`) cleanly; tapping a row opens the iPad split inspector / iPhone detail sheet.
  - When `isSelectionMode === true`: hide the category icon tile and reveal a `24px` rounded-full selection circle (unselected: `border-[1.5px] border-stroke-strong`; selected: `bg-v3-accent border-v3-accent text-v3-accent-foreground` with `Check` icon) and highlight selected rows (`bg-chip`). Tapping anywhere on a feed row toggles its selection (`aria-pressed`).
- **iPhone Bottom Dock Coordination (`AppShell`):**
  - Expose a lightweight UI store flag or `useUIStore` action (e.g. `isMobileSelectionActive: boolean`, reset in `useEffect` cleanup when leaving `/transactions`) or `PageHeaderControlsContext` property so `AppShell` adds `opacity-0 invisible pointer-events-none` to the mobile `<nav aria-label="Bottom navigation">` while `isSelectionMode` is active on `< md`, keeping `.bulk-bar` unobstructed and safe-area-aware (`bottom-[max(0.9375rem,env(safe-area-inset-bottom))]`).
- **Floating Contextual Bulk Bar (`TransactionsBulkBar.tsx`):**
  - Rendered as `.liquid-glass-strong` floating bar (`z-45`, above bottom dock/table, below modal dialogs `z-50`).
  - **Desktop (`xl:`):** Centered at bottom of viewport (offset slightly for expanded sidebar if needed via CSS container/fixed positioning centered in content frame, `max-w-[calc(100%-28px)]`, `rounded-[19px]`):
    - Left count block: `<b>{selectedCount} selected</b>` + `<small>{scopeSubtitle}</small>` (e.g. `"Current page"`, `"Across N pages"`, or `"All matching filters"`, never fictional `"Demo transactions"`).
    - Scope link: `"Select all {total} matching"` button (when `!isAllMatching && total > selectedCount`), or `"All matching"` indicator when all matching records are selected.
    - Vertical divider + 3 action buttons (`Tag` **Category**, `Download` **Export**, `Trash2` **Delete** with `text-destructive`) + `Clear` (`X` / text) button.
  - **iPad (`md: xl:hidden`):** Centered over the main pane beside collapsed sidebar (`md:left-[calc(50%+43px)]`), stacked scope subtitle cleanly so buttons fit comfortably inside `calc(100% - 110px)`.
  - **iPhone (`md:hidden`):** `w-[calc(100%-28px)]` rounded-`[22px]` 2-column grid top row (selected count on left, scope action on right), 3 equal-width action buttons (`Category`, `Export`, `Delete`) across row 2, and a floating `Clear` pill positioned at top-right (`-top-[38px] right-1`) matching `.preview-shell[data-device="mobile"] .bulk-close`.
- **Confirmation & Category Dialogs (`TransactionsBulkDialogs.tsx`):**
  - Compose `AppModal` / Radix `Dialog` with Liquid Glass styling (`.v3-modal-glass`), warning/tag icon tile, single primary action, inline validation/conflict/server errors, and pending `Loader2` spinners locking duplicate submits.
  - **Bulk Category Dialog states:**
    1. *Mixed-type block state*: shows warning icon & clear prompt `"Select one transaction type"`, `Got it` dismiss button.
    2. *Linked-record block state*: shows info/warning icon & clear prompt `"Review linked transactions separately"` explaining internal transfers / spread expenses cannot be bulk-recategorized.
    3. *Eligible state*: shows active categories filtered by the single resolved transaction `type` (using shadcn `Select`), pre-selecting `common_category_id` if uniform, plus clear budget/goal attribution note (e.g., `"Applies to N selected expense transactions without changing amounts or account balances. Budget category totals will update accordingly."` or for savings: `"Goal progress linked to categories will update accordingly."`).
  - **Bulk Delete Dialog states:**
    - Displays exact selected count and, when `linked_extra_count > 0` (`effective_delete_count > matched_count`), explicitly discloses the total affected ledger records (e.g., `"Removes 3 selected transactions plus 2 linked transfer/spread records (5 ledger entries total) and reverses their balance effects. This cannot be undone."`).
    - On `409` or `500` error, keeps dialog/inline error visible and **preserves selection** so user can retry or cancel cleanly.

---

### 6. Affected Files Inventory

**Backend:**
- `backend/src/routes/transaction.routes.js` — add `/bulk/preview`, `/bulk/category`, `/bulk/delete`, `/export` routes before `/:id`
- `backend/src/validators/transaction.validation.js` — Joi schemas for bulk scopes, preview, category update, delete, and export
- `backend/src/controllers/transaction.controller.js` — Express handlers returning `ApiResponse` / CSV stream
- `backend/src/services/transaction.service.js` — `previewBulkTransactions`, `bulkUpdateTransactionCategory`, `bulkDeleteTransactions`, `exportTransactionsCsv`
- `backend/src/utils/transactionCsv.js` — pure RFC 4180 + formula-safe + BigInt minor-unit CSV serialization helper
- `backend/tests/transactionBulkCsv.test.js` & `backend/tests/transactions-and-transfers.test.js` — unit & service regression suites

**Frontend:**
- `frontend/src/types/transaction.ts` — selection scope and bulk API types
- `frontend/src/stores/useUIStore.ts` — minimal `isMobileTransactionSelectionActive` boolean for iPhone dock hiding
- `frontend/src/components/ui/checkbox.tsx` — support `MinusIcon` rendering for `data-state="indeterminate"`
- `frontend/src/components/layout/AppShell.tsx` — hide mobile bottom dock smoothly when `isMobileTransactionSelectionActive` is true
- `frontend/src/features/transactions/utils/bulkSelection.ts` — pure selection state transitions, effective count calculation, client compatibility inspection helpers, Blob CSV download helper
- `frontend/src/features/transactions/components/TransactionsBulkBar.tsx` — responsive Liquid Glass floating toolbar
- `frontend/src/features/transactions/components/TransactionsBulkDialogs.tsx` — Category reassignment & Delete confirmation modals
- `frontend/src/features/transactions/components/TransactionsActivityFeed.tsx` — `isSelectionMode` circular indicator UX
- `frontend/src/features/transactions/components/index.ts` — barrel exports
- `frontend/src/pages/TransactionsPage.tsx` — integrated selection state, tablet/mobile Select toggle, desktop tri-state checkbox, bulk preview/mutate/export handlers, post-success refresh & `sonner` feedback toasts
- `frontend/src/index.css` — any Liquid Glass / floating bulk-bar safe-area & motion polish tokens
- `frontend/tests/transactionBulkSelection.test.ts` — unit tests for scope semantics, pagination/filter transitions, and client helpers

---

## Risks / Trade-offs

- **Risk 1: `all_matching` ledger drift between selection and confirmation** → *Mitigation*: Require `expected_total` on `mode: "filter"` mutations and preview before confirmation; abort atomically with `409 Conflict` if count changed, preserving selection without partial writes.
- **Risk 2: Large `ids` arrays or `all_matching` CSV exports on big ledgers** → *Mitigation*: Cap explicit `transaction_ids` and `exclude_ids` bounds in Joi (e.g. `max(1000)`), enforce an upper safety cap or efficient query attributes on bulk ops, and deduplicate linked transfer/spread groups cleanly inside `sequelize.transaction`.
- **Risk 3: Concurrent requests hitting `bulk/delete` or overlapping transfer legs** → *Mitigation*: Single DB transaction, deterministic `account_id, transaction_id` ordering for account balance updates, and `paranoid: true` soft deletes ensuring repeat clicks cannot double-reverse balances.
- **Risk 4: Mobile fixed positioning vs safe area / keyboard / iPhone bottom dock overlap** → *Mitigation*: Suppress `.mobile-dock` via `useUIStore` while `isSelectionMode` is active on `< md` viewports (auto-cleared on route leave), and apply `env(safe-area-inset-bottom)` spacing identically to `.mobile-dock`.
- **Risk 5 (Requires Approval Prior to Implementation):** Adding 4 authenticated `/api/v1/transactions/*` endpoints (`bulk/preview`, `bulk/category`, `bulk/delete`, `export`); zero database schema changes and zero new dependencies.
