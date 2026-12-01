import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRequire } from "node:module";
import {
  getVisibleNotesLength,
  MAX_TRANSACTION_NOTES_RAW_LENGTH,
  MAX_TRANSACTION_NOTES_VISIBLE_LENGTH,
  normalizeAndValidateTransactionNotes,
  notesToPlainText,
  parseNotesMarkdown,
  redactTransactionLogData,
  serializeNotesMarkdown,
} from "../src/utils/transactionNotes.js";

const require = createRequire(import.meta.url);
const addNotesMigration = require("../src/migrations/20261129000000-add-transaction-notes.cjs");

describe("transactionNotes canonical Markdown normalization and security helpers", () => {
  it("normalizes empty, null, undefined, and whitespace-only notes to null", () => {
    for (const value of [null, undefined, "", "   \n\n\t  ", "-   \n1.   "]) {
      const result = normalizeAndValidateTransactionNotes(value);
      assert.equal(result.error, null);
      assert.equal(result.canonical, null);
      assert.equal(result.visibleLength, 0);
    }
  });

  it("preserves multiline ordered lists, bullet lists, bold, italic, Unicode, and emoji", () => {
    const sample = [
      "**Groceries from Zepto** *weekend run*",
      "",
      "1. Milk — 2 packets",
      "2. Bread — 1 loaf 🍞",
      "3. Tomatoes — 1 kg",
      "",
      "- **Organic** eggs × 12",
      "- Coffee beans *medium roast* ☕",
    ].join("\n");

    const parsed = parseNotesMarkdown(sample);
    assert.equal(parsed.blocks.length, 3);
    assert.equal(parsed.blocks[0].type, "paragraph");
    assert.equal(parsed.blocks[1].type, "ordered_list");
    assert.equal(parsed.blocks[2].type, "bullet_list");

    const roundTripped = serializeNotesMarkdown(parsed);
    assert.equal(roundTripped, sample);

    const validated = normalizeAndValidateTransactionNotes(sample);
    assert.equal(validated.error, null);
    assert.equal(validated.canonical, sample);
    assert.ok(validated.visibleLength > 0);
  });

  it("counts visible characters cleanly without counting Markdown formatting delimiters", () => {
    const formatted = "**abcd**\n- *efgh*\n1. ijkl";
    // Visible text is: "abcd\nefgh\nijkl" = 14 chars (with \n\n separating blocks = 16 chars)
    const plain = notesToPlainText(formatted);
    assert.equal(plain, "abcd\n\nefgh\n\nijkl");
    assert.equal(getVisibleNotesLength(formatted), plain.length);

    const exactLimit = "a".repeat(MAX_TRANSACTION_NOTES_VISIBLE_LENGTH);
    const wrappedExact = `**${exactLimit}**`;
    const okResult = normalizeAndValidateTransactionNotes(wrappedExact);
    assert.equal(okResult.error, null);
    assert.equal(okResult.visibleLength, MAX_TRANSACTION_NOTES_VISIBLE_LENGTH);

    const overLimit = "a".repeat(MAX_TRANSACTION_NOTES_VISIBLE_LENGTH + 1);
    const errResult = normalizeAndValidateTransactionNotes(overLimit);
    assert.ok(errResult.error);
  });

  it("rejects payloads exceeding raw encoded size bound", () => {
    const oversizedRaw = "\\*".repeat(MAX_TRANSACTION_NOTES_RAW_LENGTH);
    const result = normalizeAndValidateTransactionNotes(oversizedRaw);
    assert.ok(result.error);
  });

  it("retains literal malicious HTML/script strings as inert plain text and strips control bytes", () => {
    const payload = "Test\x00 <script>alert('xss')</script> & <img src=x onerror=alert(1)>";
    const result = normalizeAndValidateTransactionNotes(payload);
    assert.equal(result.error, null);
    assert.ok(!result.canonical.includes("\x00"));
    assert.ok(result.canonical.includes("<script>alert('xss')</script>"));
    assert.ok(result.canonical.includes("<img src=x onerror=alert(1)>"));
  });

  it("escapes literal asterisks safely across round-trips", () => {
    const doc = {
      blocks: [
        {
          type: "paragraph",
          lines: [[{ text: "5 * 2 = 10 and C:\\path", bold: false, italic: false }]],
        },
      ],
    };
    const serialized = serializeNotesMarkdown(doc);
    assert.equal(serialized, "5 \\* 2 = 10 and C:\\\\path");
    const reparsed = parseNotesMarkdown(serialized);
    assert.equal(notesToPlainText(reparsed), "5 * 2 = 10 and C:\\path");
  });

  it("redacts raw note bodies from structured logging metadata", () => {
    const redacted = redactTransactionLogData({
      userId: 9,
      amount_minor: 5000,
      notes: "1. Secret purchase item",
    });
    assert.equal(redacted.notes, undefined);
    assert.equal(redacted.has_notes, true);
    assert.equal(redacted.notes_length, "1. Secret purchase item".length);
    assert.equal(redacted.amount_minor, 5000);
  });

  it("executes additive idempotent up/down SQL in transaction notes migration", async () => {
    const executedSql = [];
    const mockQueryInterface = {
      sequelize: {
        async query(sql) {
          executedSql.push(sql);
        },
      },
    };

    await addNotesMigration.up(mockQueryInterface);
    assert.equal(executedSql.length, 1);
    assert.match(executedSql[0], /ALTER TABLE transactions/i);
    assert.match(executedSql[0], /ADD COLUMN IF NOT EXISTS notes TEXT/i);

    await addNotesMigration.down(mockQueryInterface);
    assert.equal(executedSql.length, 2);
    assert.match(executedSql[1], /DROP COLUMN IF EXISTS notes/i);
  });
});
