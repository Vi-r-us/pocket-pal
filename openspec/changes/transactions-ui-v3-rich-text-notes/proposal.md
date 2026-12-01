# Proposal

## Why

PocketPal currently has no dedicated `notes` column on transactions: Phase 3 temporarily packs title and notes together inside `description` (`Payee (notes)`) and parses parentheses/em-dashes back out on edit/inspect, which breaks legitimate merchant names containing punctuation and prevents structured formatting, multi-line lists, and reliable separation between short titles and purchase details. Introducing a dedicated nullable `notes` column backed by a constrained, safe Markdown editor and XSS-free React renderer delivers the approved PocketPal Liquid Glass v3 purchase notes experience while keeping `description`, balances, budgets, transfers, and amortized expenses intact.

## What Changes

- **Additive Backend Persistence & API Support (`transactions.notes`):**
  - Add an optional, nullable `TEXT` column `notes` to the `transactions` table via a backward-compatible Sequelize migration (`ADD COLUMN IF NOT EXISTS notes TEXT`) and Sequelize `Transaction` model update.
  - Extend Joi `createTransactionSchema` and `updateTransactionSchema` to accept optional `notes` (`string | null`, empty normalized to `null`, capped at `4,000` visible text characters / safe raw character bound) while preserving full backward compatibility for legacy callers that omit `notes`.
  - Enforce safe partial-update semantics on `PATCH /api/v1/transactions/:id`: omitting `notes` leaves existing notes untouched; sending `null` or `""` clears notes explicitly; internal primary transfers and spread expense slices permit safe `notes` updates alongside `description`/`timestamp`, while mirror legs remain read-only (`400`).
  - Persist `notes` on single entries, allocate/external/primary internal transfers (keeping mirror legs `notes: null` to avoid duplicate hits), and spread expense slices (propagated across slices), and preserve `notes` across clones without leaking `notes` text into server logs or unrelated endpoints.
  - Extend `GET /api/v1/transactions` and `GET /api/v1/transactions/summary` search (`q`) in SQL (`[Op.or]` on `description` and `notes`) so full-ledger note search works identically across list, pagination, and summary totals; extend `import.service.js` optional transaction fields to accept `notes`.
- **Stop Destructive Description Splitting:**
  - Remove heuristic parenthesis/em-dash splitting (`parseDescriptionParts` / `buildDescription`) from `transactionForm.ts` and UI components so `description` strictly maps to the short transaction title (`Payee / Merchant`) and `notes` strictly maps to `Purchase notes`. Historical `description` strings are preserved verbatim with zero automated data rewriting.
- **Constrained Safe Rich-Text Editor & Renderer (Zero New npm Dependencies):**
  - Store notes in a constrained canonical Markdown subset (paragraphs, multiline line breaks, `**bold**`, `*italic*`, `- bullet lists`, `1. numbered lists`) with a `4,000` visible-character cap and inert literal rendering for HTML/script text.
  - Build a custom zero-dependency React rich-text notes editor (`RichNotesEditor.tsx`) using controlled DOM Selection/Range formatting helpers (zero `document.execCommand`, zero third-party rich-text packages) with compact Liquid Glass toolbar controls (`Bold`, `Italic`, `Bullet list`, `Numbered list`), plain-text clipboard paste sanitization, live `X / 4,000` visible character counter, keyboard shortcuts (`Ctrl/Cmd+B`, `Ctrl/Cmd+I`), and responsive Midnight Emerald / Frosted Pearl styling across Desktop, iPad, and iPhone.
  - Render stored notes exclusively through a safe AST React renderer (`RichNotesContent.tsx`, zero `dangerouslySetInnerHTML`) inside the Desktop/iPad/iPhone Transaction Inspector (`TransactionInspectorDetails.tsx`, `TransactionDetailSheet.tsx`), Stage 2 `Review` card (`CreateTransactionModal.tsx`), and show a compact note indicator icon (without expanding full note text) on desktop table rows and tablet/mobile feed rows (`TransactionsPage.tsx`, `TransactionsActivityFeed.tsx`).

## Capabilities

### New Capabilities

- `transactions-rich-text-notes`: Dedicated nullable `transactions.notes` persistence, constrained safe Markdown storage/validation/sanitization (`<= 4,000` visible chars), server-side `q` search across `description` and `notes`, zero-dependency rich-text editor without `document.execCommand`, safe AST JSX rendering without `dangerouslySetInnerHTML`, privacy-preserving logging, and note-aware cloning/import behavior.

### Modified Capabilities

- `transactions-responsive-layout`: Add subtle compact note indicators on desktop table rows and iPad/iPhone activity feed rows when `notes` exist (without displaying full note text in rows), and update the Phase 4 scope exclusion boundary so formatted purchase notes are included across responsive inspector, review, and sheet views while keeping Phase 5 bulk category/CSV actions out of scope.

## Impact

- **Database:** Additive nullable `notes TEXT` column on `transactions` (`backend/src/migrations/<timestamp>-add-transaction-notes.cjs`). Requires explicit approval prior to implementation/execution. No destructive change to existing columns, IDs, balances, transfers, or amortization metadata.
- **Backend (`backend/src/`):** Updates to `Transaction` model, `transaction.validation.js`, `transaction.service.js`, `import.service.js`, plus new pure note normalization utility (`backend/src/utils/transactionNotes.js`) and backend unit tests (`backend/tests/transactions-and-transfers.test.js`, `backend/tests/transactionNotes.test.js`).
- **Frontend (`frontend/src/`):** Updates to `transaction.ts`, `presentation.ts`, `transactionForm.ts`, `CreateTransactionModal.tsx`, `TransactionInspectorDetails.tsx`, `TransactionDetailSheet.tsx`, `TransactionsActivityFeed.tsx`, `TransactionsPage.tsx`, `index.css`, new pure Markdown AST/codec & editor/renderer modules (`noteMarkdown.ts`, `RichNotesEditor.tsx`, `RichNotesContent.tsx`), and frontend unit tests (`tests/noteMarkdown.test.ts`, `tests/transactionForm.test.ts`).
- **Dependencies:** Zero new npm dependencies added to `backend/package.json` or `frontend/package.json`.
- **Financial Integrity & Security:** Zero changes to monetary calculations, balance deltas, FX conversion, accounting dates, or user scoping; privacy-safe logging omits `notes` contents; React JSX AST rendering prevents stored XSS.
