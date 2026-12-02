# transactions-rich-text-notes Specification

## Purpose

Defines persistent, lightweight formatted transaction purchase notes separated cleanly from short transaction titles (`description`), including safe constrained formatting, XSS-proof rendering, partial-update semantics, cloning, server-side search, import compatibility, and strict per-user privacy and financial invariance.

## Requirements

### Requirement: Transaction title and formatted purchase notes are stored as separate fields

The system SHALL store the short transaction title (`description`) and optional purchase notes (`notes`) as separate fields without heuristically splitting historical `description` values on punctuation.

#### Scenario: Creating a transaction stores title and formatted notes independently
- **WHEN** an authenticated user creates an Expense, Income, or Savings transaction with a short title (`Groceries from Zepto`) and multiline bullet/numbered notes
- **THEN** `description` persists strictly as the transaction title, `notes` persists separately as normalized formatted content (`null` when omitted or empty), and existing financial fields remain unchanged

#### Scenario: Historical descriptions with punctuation remain intact without automatic splitting
- **WHEN** a user views, searches, or edits a historical transaction whose `description` contains parentheses or dashes (such as `Amazon (India)` or `Netflix — Family`) and whose `notes` is `null`
- **THEN** the full string displays verbatim as the transaction title (`description`) and `notes` renders empty until explicitly added by the user

### Requirement: Purchase notes support constrained safe formatting and a 4,000-character limit

Purchase notes SHALL support plain paragraphs, multiline text, bold, italic, bullet lists, and numbered lists up to 4,000 visible characters while rejecting unsupported markup and oversized payloads.

#### Scenario: Constrained rich-text formatting serializes and renders accurately
- **WHEN** a user formats purchase notes with bold, italic, bullet lists, numbered lists, multiline paragraphs, Unicode, or emoji in the editor and saves
- **THEN** the formatted structure persists canonically and renders identically in Stage 2 Review and Transaction Inspector views without arbitrary fonts, colors, headings, links, or embedded media

#### Scenario: Character counter and backend validation enforce the 4,000 visible character limit
- **WHEN** a user enters or submits notes exceeding `4,000` visible characters
- **THEN** the editor prevents exceeding the limit cleanly with a live counter and the backend rejects oversized `POST` or `PATCH` payloads with HTTP `400` validation errors

#### Scenario: Pasting rich clipboard HTML converts safely without injecting raw HTML
- **WHEN** a user pastes formatted or arbitrary HTML content (including tables, inline styles, links, or `<script>` tags) into the purchase notes editor
- **THEN** clipboard HTML tags and attributes are stripped or flattened to clean text/lines and inserted without calling `document.execCommand`, keeping total visible length within `4,000` characters

### Requirement: Stored notes prevent XSS execution and enforce user privacy

All notes input and rendering SHALL treat stored notes as untrusted user-generated content, preventing script execution, blocking unauthorized access, and omitting raw note contents from server logs and unrelated endpoints.

#### Scenario: Malicious HTML or script payloads render as inert escaped text
- **WHEN** notes containing `<script>alert(1)</script>`, `<img onerror=...>`, `<svg onload=...>`, or `javascript:` payloads are returned by the API and rendered in the UI
- **THEN** zero raw HTML is evaluated or injected via `dangerouslySetInnerHTML`, and literal text characters display harmlessly

#### Scenario: Per-user ownership, privacy, and safe logging are enforced
- **WHEN** transactions with notes are created, queried, updated, or deleted via the API or accessed by another user
- **THEN** non-owners receive HTTP `404`, structured server logs redact/omit raw note text, and unrelated endpoints omit transaction notes

### Requirement: API partial updates, linked records, cloning, search, and imports preserve data integrity

The backend API and search/import flows SHALL handle partial note updates safely, support notes on transfers and amortized expenses consistently, include notes in server-side ledger search, and exclude notes from affecting any financial math.

#### Scenario: Omitting, updating, and clearing notes on PATCH behave deterministically
- **WHEN** a `PATCH` request omits `notes`
- **THEN** existing stored `notes` remain intact; **WHEN** a `PATCH` request sends new `notes`, only `notes` (plus any other supplied safe fields) updates; **WHEN** a `PATCH` request explicitly sends `null` or whitespace-only text, `notes` is cleared to `null`

#### Scenario: Linked transfers, amortized expenses, and clones preserve financial and note behavior
- **WHEN** creating or cloning a transaction with notes
- **THEN** single entries, primary internal transfers, external savings transfers, and all generated monthly slices of a spread expense persist `notes` while mirror transfer legs keep `notes: null`, direct editing of mirror legs remains rejected (`400`), updating `notes` on primary transfers or spread slices succeeds without mutating balances/amounts, cloning copies `notes` cleanly into a new standalone entry, and zero balance/budget/summary figures change

#### Scenario: Server-side search matches notes across list and summary endpoints
- **WHEN** a user submits a search query `q` matching words inside `notes` (or `description`)
- **THEN** `GET /transactions` and `GET /transactions/summary` both apply the exact same filter across the user's entire ledger (beyond the current page) while maintaining existing ownership, period, filter, sort, and pagination behavior
