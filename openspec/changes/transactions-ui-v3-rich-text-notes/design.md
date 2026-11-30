# Design: Phase 4 — Rich-Text Transaction Notes

See [proposal.md](./proposal.md) for motivation and scope summary, and [transactions-rich-text-notes/spec.md](./specs/transactions-rich-text-notes/spec.md) for formal behavioral requirements.

---

## 1. Existing-Data Analysis

Inspection of the current local codebase (including Phase 1–3 local changes) establishes the baseline state:

1. **PostgreSQL & Sequelize Schema ([transaction.model.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/models/transaction.model.js)):**
   - `transactions` table has `description` (`TEXT`, nullable, `defaultValue: ""`) and `metadata` (`JSONB`, nullable), and **no** `notes` column.
   - `accounts` table ([account.model.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/models/account.model.js#L35)) already uses a nullable `notes: { type: DataTypes.TEXT, allowNull: true }` column for account notes.
2. **Backend Pipeline ([transaction.validation.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/validators/transaction.validation.js), [transaction.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/transaction.service.js), [import.service.js](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/backend/src/services/import.service.js)):**
   - `createTransactionSchema` / `updateTransactionSchema` accept `description` (`allow("")`, optional) and do not accept `notes`.
   - `buildTransactionsWhere` filters search query `q` strictly on `where.description = { [Op.iLike]: `%${q.trim()}%` }` (applied uniformly to both `fetchTransactions` and `fetchTransactionSummary`).
   - `logger.info` in `createTransaction` and `updateTransaction` currently logs raw `data` (`{ userId, data }`).
   - `import.service.js` defines `IMPORT_FIELD_CATALOG.transactions.optionalFields` (`currency`, `description`, `source`, `timestamp`) and does not yet map transaction `notes`.
   - `goal.service.js` (line 56) exposes only `description` in goal contribution previews; PocketPal currently has no CSV/JSON transaction export service.
3. **Frontend Forms & Presenters ([transactionForm.ts](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/utils/transactionForm.ts), [CreateTransactionModal.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/CreateTransactionModal.tsx), [TransactionInspectorDetails.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionInspectorDetails.tsx), [TransactionDetailSheet.tsx](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/frontend/src/features/transactions/components/TransactionDetailSheet.tsx)):**
   - Phase 3 stores `Payee (notes)` into `description` via `buildDescription(payee, notes)` and splits via regex `parseDescriptionParts(description)` matching `(...)` and ` — `. As noted in requirements, heuristic splitting corrupts merchant titles containing parentheses or dashes (e.g., `"Amazon (India)"`, `"Netflix — Family"`) and prevents clean multiline/rich-text notes.

---

## 2. Goals / Non-Goals

**Goals:**
- Separate `description` (short transaction title/merchant) and `notes` (optional formatted purchase notes) across PostgreSQL, Sequelize, Express API, imports, search, and React UI.
- Support bold, italic, bullet lists, numbered lists, paragraphs/multiline text, Unicode, and emoji up to `4,000` visible characters cleanly without installing third-party editor packages or using `document.execCommand` / `dangerouslySetInnerHTML`.
- Guarantee zero regressions to balances, FX snapshots, `accounting_date`, savings transfers, or amortized spreads.

**Non-Goals:**
- Headings, links, images, tables, code blocks, checklists, colors, fonts, or file attachments inside notes.
- Destructive automated backfill rewriting existing `description` values into `notes`.
- Phase 5 mobile/tablet bulk-select mode toggle, bulk category update, or bulk CSV export.

---

## 3. Storage Format Decision and Rationale

### Decision: Constrained Canonical Markdown Stored in Nullable `transactions.notes` (`TEXT`)

**Format Grammar (Strict Subset):**
- **Blocks:**
  - Paragraphs separated by `\n\n` (single `\n` preserved inside paragraphs as line breaks)
  - Unordered lists: lines starting with `"- "` (`- item`)
  - Ordered lists: lines starting with `"N. "` (`1. item`, `2. item`)
- **Inline Formatting:**
  - Bold: `**text**`
  - Italic: `*text*`
  - Literal `*` and `\` inside text escaped deterministically (`\*`, `\\`) during serialization so user punctuation (`5 * 2 = 10`, `a\b`) never mis-parses as formatting.

**Why Canonical Markdown over Stored HTML or JSON ProseMirror/Delta:**
1. **Zero Stored HTML Surface:** HTML markup is never stored or executed; `<script>`, `<img>`, and inline styles serialize as plain literal text.
2. **Searchable & Portable:** PostgreSQL `ILIKE` search (`q`), CSV/JSON imports, and future exports operate directly on compact human-readable UTF-8 `TEXT` without SQL HTML stripping or JSONB path extraction.
3. **Zero New Dependencies (`dependency-approval.md`):** Both parsing and serialization require ~200 lines of pure, unit-tested TypeScript/JS with zero external library weight (`TipTap`, `Lexical`, `Quill`, `marked`, `DOMPurify` avoided completely).
4. **Clean `null` Semantics:** Empty or whitespace-only notes normalize to `null` cleanly rather than storing empty tags (`<p><br></p>`).

**Alternative Considered & Rejected:**
- Storing sanitized HTML directly (even via `DOMParser`): harder to guarantee SQL search fidelity (`<strong>Mi</strong>lk` fails `ILIKE '%Milk%'` or creates false hits on HTML tag names like `strong`, `li`, `ol`), requires DOM parser on backend Node.js, and increases XSS maintenance burden.

---

## 4. Backward-Compatible Schema & API Strategy

### Schema
- **New Column:** `notes TEXT NULL DEFAULT NULL` on `transactions` (matching existing `accounts.notes` convention).
- **`description` Preserved:** Remains `TEXT DEFAULT ''` for the short transaction title; zero existing columns altered or removed.

### API Request & Response Contracts

| Endpoint / Operation | `notes` Input Behavior | `notes` Output Behavior | Backward Compatibility |
| --- | --- | --- | --- |
| `POST /transactions` | Optional (`string \| null`, omitted -> `null`). Normalizes empty/whitespace to `null`. Rejects `> 4,000` visible chars (`> 16,000` raw chars) with `400`. | Returned on created DTO (`notes: string \| null`). | Legacy clients omitting `notes` continue working seamlessly (`notes: null`). |
| `PATCH /transactions/:id` | Optional (`string \| null`). **Omitted (`undefined`) -> untouched**. Explicit `""` or `null` -> clears to `null`. Allowed alongside `description`/`timestamp` on normal entries, primary internal transfers, and spread slices. Mirror legs remain blocked (`400`). | Returned on updated DTO (`notes: string \| null`). | Partial updates from older clients or non-note edits never erase existing `notes`. |
| `GET /transactions` & `GET /transactions/:id` | `q` query param matches `description ILIKE %q%` **OR** `notes ILIKE %q%`. | List DTO and Detail DTO include `notes: string \| null`. `description` stays raw title. | Existing fields (`amount_minor`, `currency`, `metadata`, `accounting_date`, `account`, `category`) unchanged. |
| `GET /transactions/summary` | Uses identical `buildTransactionsWhere` (`q` matches `description` OR `notes`). | Summary totals match paginated table/feed totals 1:1. | Existing response shape unchanged. |
| **Savings Transfers & Amortization** | Primary transfer saves `notes`; mirror leg stores `notes: null` (synthesized `"Transfer from ..."`). Spread expenses propagate `notes` onto every monthly slice so all slices remain inspectable/searchable. | Primary/slices return `notes`; mirror leg returns `null`. | Transfer invariants and amortization balance sums untouched. |
| **Cloning (`CreateTransactionModal` clone)** | Pre-populates `form.notes` cleanly from source `transaction.notes` and sends via `POST /transactions`. | New standalone record receives copied `notes` (without copying transfer/spread group metadata). | Clone works identically across Expense, Income, and Savings. |
| **Import (`import.service.js`)** | Optional `notes` column added to `IMPORT_FIELD_CATALOG.transactions.optionalFields`; normalized & validated via `createTransaction`. | Imported count unaffected when CSV/XLSX/JSON omits `notes`. | Existing mappings remain valid. |

### Rolling Deployment Compatibility
1. **Step 1 (Database):** Run additive migration adding nullable `notes TEXT`. Old backend & frontend instances run unaffected.
2. **Step 2 (Backend):** Deploy updated backend reading/writing `notes`, returning `notes: null` for legacy rows, keeping `description` intact. Old frontend clients continue working untouched.
3. **Step 3 (Frontend):** Deploy updated frontend with separate `Transaction title` (`description`) and `RichNotesEditor` (`notes`). Phase 4 frontend renders `transaction.description` verbatim without regex splitting and reads/writes `transaction.notes`.

---

## 5. Migration & Rollback Plan

- **Forward Migration (`backend/src/migrations/<timestamp>-add-transaction-notes.cjs`):**
  ```sql
  ALTER TABLE transactions ADD COLUMN IF NOT EXISTS notes TEXT;
  ```
  *(Additive, instant metadata-only operation in PostgreSQL with no table rewrite and zero lock on existing rows; uses `IF NOT EXISTS` matching `20260621000000-add-transaction-accounting-date.cjs`.)*
- **Search Index Consideration:** Initial Phase 4 uses parameterized Sequelize `[Op.or]` with `[Op.iLike]` across `(description, notes)` scoped by `user_id` (existing `idx_transactions_user_timestamp` narrows per-user row sets cleanly). Adding a `pg_trgm` GIN index is deferred unless telemetry shows slow note queries for high-volume users, because `CREATE EXTENSION pg_trgm` may require elevated Postgres permissions.
- **No Historical Backfill:** Existing rows retain `notes = NULL` and unmodified `description` strings.
- **Rollback Plan:**
  - Application rollback: Revert frontend and backend releases; existing nullable `notes` column is safely ignored by earlier code versions without needing immediate DDL rollback.
  - Database rollback (`down()`): Executes `ALTER TABLE transactions DROP COLUMN IF EXISTS notes;` **only after explicit product-owner approval**, since dropping the column permanently discards saved Phase 4 notes.

---

## 6. Frontend Editor Architecture (Zero `execCommand`, Zero Third-Party Packages)

To match the approved WYSIWYG Liquid Glass UX of [pocketpal-liquid-glass-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/transaction%20page/pocketpal-liquid-glass-mockup-v3.html) while obeying strict security and zero-dependency rules:

### Pure Modules
1. **`frontend/src/features/transactions/utils/noteMarkdown.ts` (mirrored on backend at `backend/src/utils/transactionNotes.js`):**
   - `parseNotesMarkdown(markdown: string): NoteDocument` — parses safe subset (`paragraph`, `bullet_list`, `ordered_list`, `bold`, `italic`, line breaks) into typed AST nodes. Unrecognized tokens/HTML stay literal text.
   - `serializeNotesMarkdown(doc: NoteDocument): string` — deterministic canonical Markdown serializer (escapes literal `*`/`\`, drops empty styling spans, collapses blank lines cleanly).
   - `getVisibleNotesLength(value: string): number` — counts exact visible Unicode code points (`Array.from(visibleText).length` or `visibleText.length` cleanly matched between frontend and backend — standardize on UTF-16 code units `.length` matching JS/UI input limits or code points consistently; use consistent pure helper on both client & server) excluding Markdown tokens (`**`, `*`, `- `, `1. `).
   - `notesToPlainText(markdown: string): string` — plain text extraction for clipboard copy, accessible summaries, and character measurement.
2. **`RichNotesEditor.tsx` (Custom Selection/Range Controlled ContentEditable Editor):**
   - Renders `.rich-editor` wrapper matching the v3 mockup (`bg-background-alt`, `border-stroke-strong`, `:focus-within` accent ring, `.rich-toolbar` header with `Bold`, `Italic`, divider, `Bullet list`, `Numbered list`, and `.rich-content` editable body).
   - **No `document.execCommand`:**
     - **Inline formatting (`Bold`, `Italic` via toolbar button or `Ctrl/Cmd + B` / `Ctrl/Cmd + I`):** Implemented cleanly via pure DOM `Selection` / `Range` + AST helpers (`toggleInlineFormatInDom(rootEl, "bold" | "italic")`): inspects active selection anchor/focus, updates `activeFormats` state (`aria-pressed`), wraps/unwraps `<strong>` / `<em>` spans within text nodes cleanly, or toggles pending caret mark when selection is collapsed!
     - **Block formatting (`Bullet list`, `Numbered list`):** Implemented via pure block-DOM transformer (`toggleListBlockInDom(rootEl, "ul" | "ol")`) converting current paragraph(s) into `<ul><li>` / `<ol><li>`, converting between `<ul>` and `<ol>`, or unwrapping list items back into `<p>`.
     - **Keyboard interactions (`onKeyDown`):**
       - `Enter` inside an empty `<li>` exits the list cleanly into a `<p>`; inside a non-empty `<li>` splits cleanly into a new `<li>`.
       - `Backspace` at offset `0` of first/empty `<li>` unwraps out of list cleanly.
       - `Mod+B` -> toggle bold, `Mod+I` -> toggle italic.
       - Composition guard (`isComposing` / `nativeEvent.isComposing`) prevents disrupting mobile IME/swipe typing.
     - **Deterministic Sync (`onInput` / `onBlur`):** Walks editor DOM (`domToNoteDocument(rootEl)`) filtering strictly allowed elements (`P`, `DIV`, `BR`, `STRONG`, `B`, `EM`, `I`, `UL`, `OL`, `LI`), ignores any unexpected elements as plain text, enforces max `4,000` visible chars (clamping excess cleanly on paste/overflow with visual feedback), serializes to canonical Markdown `value`, and reports `{ markdown, visibleLength }` upward via `onChange(nextMarkdown)`.
     - **Focus retention:** Toolbar buttons call `onMouseDown={(e) => e.preventDefault()}` so tapping `Bold` or `Bullet list` on Desktop, iPad, or iPhone keeps keyboard focus and selection inside the editor instead of blurring/dismissing the soft keyboard!
     - **Paste Handling (`onPaste`):** Always calls `event.preventDefault()`. Reads `clipboardData.getData("text/plain")` cleanly (falling back to inert `DOMParser` text extraction only if `text/plain` is absent), strips disallowed control characters, truncates safely to remaining `4,000`-char allowance, and inserts via `Range.insertNode(document.createTextNode(text))` followed by immediate DOM->AST normalization.
3. **`RichNotesContent.tsx` (Safe React JSX Renderer):**
   - Consumes stored `notes: string | null | undefined`.
   - Parses via `parseNotesMarkdown(notes)` and renders pure semantic React elements (`<p>`, `<strong>`, `<em>`, `<ul>`, `<ol>`, `<li>`, `<br />`) with v3 `.note-display` typography (`text-xs`, `leading-[1.65]`, `break-words [overflow-wrap:anywhere]`).
   - Zero `dangerouslySetInnerHTML`, zero `innerHTML`.

---

## 7. Security and Sanitization Strategy

| Threat Vector | Defense Layer | Verification Target |
| --- | --- | --- |
| **Stored XSS (`<script>`, `<img onerror=...>`, `<svg>`)** | Canonical Markdown storage + strict React JSX AST renderer (`RichNotesContent.tsx` emits text nodes only; zero `dangerouslySetInnerHTML`). | Malicious payloads render as visible literal strings; zero script execution. |
| **Clipboard HTML Injection** | `RichNotesEditor` intercepts `onPaste`, suppresses native browser HTML insertion (`preventDefault()`), extracts strictly sanitized plain text, and inserts via `Text` node. | Pasting complex Word/Web HTML inserts clean text lines with zero foreign DOM tags/styles. |
| **Payload Bloat / DoS** | Backend Joi + normalizer caps `notes` at `4,000` visible chars AND `16,000` raw chars; frontend caps visible counter at `4,000` and disables oversize paste overflow. | Requests exceeding `4,000` visible chars or `16,000` raw chars fail with HTTP `400`. |
| **Control Characters / Null Bytes** | Backend normalizer strips `\0` and disallowed ASCII C0/C1 control chars (`0x00–0x08`, `0x0B–0x1F`, `0x7F`), preserving `\n` and `\t` -> normalized space. | Binary/null-byte payloads normalized cleanly without Postgres UTF-8 errors. |
| **Wildcard / SQL Injection (`q` search)** | Parameterized Sequelize `[Op.iLike]` query scoped with `user_id = req.user.user_id`; consider escaping `%`/`_` literals in `q` or documenting literal wildcard safety. | Searching `'; DROP TABLE transactions;--` executes safely as a literal string query. |
| **Unauthorized Access (IDOR)** | Every read/create/update/delete scopes Sequelize `where` by `req.user.user_id` from `verifyJWT`. | Another user's `transaction_id` returns `404 Transaction not found`. |
| **Log / Secondary Endpoint Leaks** | Redact raw `notes` strings from Pino `logger.info` payloads in `transaction.service.js` (`notes_length` metadata only); `goal.service.js` & `log.service.js` do not expose `notes`. | Server logs never print private user note bodies. |

---

## 8. Responsive Implementation Plan

Matching [pocketpal-liquid-glass-mockup-v3.html](file:///e:/prolly%20projects%20abandoned/Web%20Dev/GitHub/pocket-pal/design/transaction%20page/pocketpal-liquid-glass-mockup-v3.html) across **Midnight Emerald** and **Frosted Pearl**:

1. **Table & Feed Compact Note Indicators (No inline note sprawl):**
   - **Desktop (`>= 1280px`):** `TransactionsPage.tsx` description cell wraps title + subtle `<FileText className="size-3.5 shrink-0 text-muted-foreground" />` (`.note-indicator`) when `Boolean(row.notes?.trim())`, keeping `truncate` title layout and row height identical.
   - **iPad (`768px–1279px`) & iPhone (`< 768px`):** `TransactionsActivityFeed.tsx` renders the compact note indicator next to row title while staying single-line truncated.
2. **Inspector & Review Displays:**
   - **`TransactionInspectorDetails.tsx` (Desktop drawer & iPad sticky panel):** Renders `.note-preview-card` / `.inspector-note` (`Purchase notes` eyebrow + `<RichNotesContent notes={transaction.raw_transaction.notes} />`) whenever `notes` is non-empty. Also exposes updated `title` directly from `transaction.description` cleanly without parenthesis parsing.
   - **`TransactionDetailSheet.tsx` (iPhone bottom sheet):** Displays `<RichNotesContent />` cleanly inside scrollable `.sheet-scroll` above secondary actions (`Duplicate`, `Delete`) and sticky `Done` / `Edit transaction` footer.
   - **`CreateTransactionModal.tsx` Stage 2 (`Review`):** Renders `Transaction title` directly (`form.payee.trim() || selectedCategory?.name`) in summary rows and shows a dedicated `Purchase notes` card (`<RichNotesContent notes={form.notes} />`) when notes are non-empty.
3. **Editor Responsiveness Across Devices (`CreateTransactionModal.tsx` Stage 1 + `RichNotesEditor.tsx`):**
   - **Desktop (`>= 768px` centered Dialog):** Inline `.rich-editor` (`min-h-[122px] max-h-[245px]` scrollable editable area), crisp `:focus-within` border + subtle glow, compact keyboard-navigable toolbar (`B`, `I`, divider, bullet list, numbered list), live `X / 4,000` counter and `Bold, italic, bullet and numbered lists. Paste is plain text.` helper text cleanly fitting inside `88dvh`.
   - **iPad (`768px–1279px`):** Toolbar buttons expand to comfortable touch size (`min-w-[38px] min-h-[38px]`) with clear `aria-pressed` active state; editor grows comfortably inside scrollable dialog body.
   - **iPhone (`< 768px` `91dvh` bottom `Sheet`):** Touch-friendly toolbar (`min-w-[44px] min-h-[40px]`), `scroll-mb-32` on `.rich-content` so caret & bottom lines stay comfortably above sticky footer (`Cancel` / `Review`) when virtual keyboard opens, preserving unsaved `form.notes` across Stage 1 <-> Stage 2 navigation and triggering existing dirty-check confirmation (`"Discard your changes?"`) cleanly if edited!

---

## 9. Exact Files Expected to Change

- **Database / Backend New:**
  - `backend/src/migrations/<timestamp>-add-transaction-notes.cjs`
  - `backend/src/utils/transactionNotes.js`
  - `backend/tests/transactionNotes.test.js`
- **Backend Modified:**
  - `backend/src/models/transaction.model.js`
  - `backend/src/validators/transaction.validation.js`
  - `backend/src/services/transaction.service.js`
  - `backend/src/services/import.service.js`
  - `backend/tests/transactions-and-transfers.test.js`
- **Frontend New:**
  - `frontend/src/features/transactions/utils/noteMarkdown.ts`
  - `frontend/src/features/transactions/components/RichNotesEditor.tsx`
  - `frontend/src/features/transactions/components/RichNotesContent.tsx`
  - `frontend/tests/noteMarkdown.test.ts`
- **Frontend Modified:**
  - `frontend/src/types/transaction.ts`
  - `frontend/src/types/import.ts` (optional `notes` field compatibility)
  - `frontend/src/features/transactions/utils/presentation.ts` (`notes?: string | null` on `TransactionTableRow`)
  - `frontend/src/features/transactions/utils/transactionForm.ts` (stop merging/splitting `description`, track separate `notes`, validate `notes <= 4,000` visible chars, clean `PATCH` partial payload)
  - `frontend/src/features/transactions/components/CreateTransactionModal.tsx`
  - `frontend/src/features/transactions/components/TransactionInspectorDetails.tsx`
  - `frontend/src/features/transactions/components/TransactionDetailSheet.tsx`
  - `frontend/src/features/transactions/components/TransactionsActivityFeed.tsx`
  - `frontend/src/features/transactions/components/index.ts`
  - `frontend/src/pages/TransactionsPage.tsx` (search aria-label `"Search transactions by title, notes, category, or account"`, map `notes`, render desktop row note indicator)
  - `frontend/src/index.css` (`.v3-rich-editor`, `.v3-rich-toolbar`, `.v3-note-display`, Midnight Emerald & Frosted Pearl contrast tokens)
  - `frontend/tests/transactionForm.test.ts`
  - `frontend/tsconfig.test.json`

---

## 10. Regression Tests Required

- **Backend Unit & Integration Tests (`backend/tests/transactionNotes.test.js` & `transactions-and-transfers.test.js`):**
  1. Create transaction with formatted notes vs without notes (`null`).
  2. Partial `PATCH`: omitted `notes` preserves existing value; updated `notes` updates value; `""` / `null` explicitly clears to `null`.
  3. Oversized notes (`> 4,000` visible chars or `> 16,000` raw chars) rejected with `400`; Unicode/emoji counted and preserved cleanly; historical `description` values with parentheses untouched.
  4. Amortized expense slices inherit `notes`; primary internal transfer stores `notes` while mirror leg stays `null`; direct mirror edit still returns `400`; `notes` edit allowed on primary internal transfer & spread slice without altering balances/amounts/dates.
  5. `buildTransactionsWhere` `q` search builds `[Op.or]` matching both `description` and `notes` across `fetchTransactions` & `fetchTransactionSummary`; non-owner `user_id` access still returns `404`; `createTransaction`/`updateTransaction` logger mock confirms raw `notes` text is redacted.
  6. Import mapping accepts optional `notes` on CSV/JSON transaction imports and validates cleanly.
- **Frontend Unit Tests (`frontend/tests/noteMarkdown.test.ts` & `transactionForm.test.ts`):**
  1. Markdown AST round-trip: paragraphs, multiline text, bold, italic, bullet lists, numbered lists, literal asterisks/backslashes, Unicode/emoji.
  2. Visible character counting (`getVisibleNotesLength`): confirms formatting tokens do not count toward the `4,000`-character limit and enforces clamping accurately.
  3. XSS / sanitization checks: `<script>`, `<img onerror=...>`, `<svg onload=...>`, and pasted HTML flatten safely and produce zero executable markup or `dangerouslySetInnerHTML`.
  4. Form & mutation helpers: historical `"Amazon (India)"` `description` stays intact without regex splitting; `buildTransactionMutationPayload` sends separate `description` and `notes`; omitted/unchanged vs cleared (`null`) `PATCH` behavior; `clone` preserves formatted `notes`.
- **Visual, Responsive & Interactive E2E QA:**
  - Midnight Emerald & Frosted Pearl parity against `design/transaction page/pocketpal-liquid-glass-mockup-v3.html` across `375×812`, `390×844`, `430×932`, `768×1024`, `820×1180`, `1024×768`, `1280×800`, `1440×900`, `1920×1080` covering create/edit/clone formatted grocery list (`Groceries from Zepto` + numbered items), toolbar focus retention, mobile keyboard scrolling, compact row indicators, search match outside page 1, and reduced motion/transparency fallbacks.

---

## 11. Risks / Trade-offs & Items Requiring Explicit Approval

1. **Database Schema Migration (Approval Required):** Adding `notes TEXT NULL` to `transactions` (and supporting `down()` `DROP COLUMN IF EXISTS notes`) modifies PostgreSQL schema per `AGENTS.md` / `openspec/config.yaml` and requires explicit product-owner approval before implementation/execution.
2. **Legacy Phase 3 Parenthesized Notes (Behavior Trade-off):** Any test transaction created during Phase 3 that stored `"Title (notes)"` inside `description` will keep that string inside `description` rather than attempting risky automatic regex splitting (which would corrupt merchants like `"Amazon (India)"`). Users can manually move text into `Purchase notes` on edit cleanly.
3. **[Custom Selection/Range `contentEditable` behavior across mobile IME/iOS keyboards] → Mitigation:** Guard `isComposing` events, restore/normalize DOM strictly via allowed-tag whitelist (`P`, `DIV`, `BR`, `STRONG`, `B`, `EM`, `I`, `UL`, `OL`, `LI`), avoid rewriting active DOM nodes mid-keystroke when already canonical (normalize on blur/toggle/paste), and verify manually + via headless browser across mobile viewports.
4. **[Search `q` containing Markdown characters or SQL LIKE wildcards] → Mitigation:** Parameterized Sequelize bindings prevent injection; matching `notes` via `[Op.iLike]` covers user keywords reliably (with `%`/`_` wildcard escaping considered cleanly in `buildTransactionsWhere`).
