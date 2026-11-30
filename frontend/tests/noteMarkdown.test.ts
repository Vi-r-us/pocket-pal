import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  getVisibleNotesLength,
  hasNonEmptyNotes,
  MAX_TRANSACTION_NOTES_VISIBLE_LENGTH,
  normalizeAndValidateTransactionNotes,
  notesToPlainText,
  parseNotesMarkdown,
  sanitizeClipboardPasteText,
  serializeNotesMarkdown,
} from "../src/features/transactions/utils/noteMarkdown"

describe("noteMarkdown AST, serialization, sanitization, and limits", () => {
  it("parses and round-trips paragraphs, multiline notes, bold, italic, and lists cleanly", () => {
    const markdown = [
      "**Groceries from Zepto** *priority*",
      "",
      "1. Milk — 2 packets",
      "2. Bread — 1 loaf",
      "3. Eggs — 12 pieces",
      "",
      "- **Apples** 1 kg",
      "- *Bananas* 6 pcs 🍌",
    ].join("\n")

    const doc = parseNotesMarkdown(markdown)
    assert.equal(doc.blocks.length, 3)
    assert.equal(doc.blocks[0].type, "paragraph")
    assert.equal(doc.blocks[1].type, "ordered_list")
    assert.equal(doc.blocks[2].type, "bullet_list")
    assert.equal(serializeNotesMarkdown(doc), markdown)
    assert.equal(hasNonEmptyNotes(markdown), true)
  })

  it("handles null, empty, and marker-only notes safely", () => {
    assert.equal(hasNonEmptyNotes(null), false)
    assert.equal(hasNonEmptyNotes(""), false)
    assert.equal(hasNonEmptyNotes("   \n\n "), false)
    assert.equal(normalizeAndValidateTransactionNotes("-   \n1.   ").canonical, null)
  })

  it("treats malicious HTML and script payloads as inert literal text", () => {
    const xss = '<script>alert("xss")</script><img src=x onerror=alert(1)> javascript:void(0)'
    const validated = normalizeAndValidateTransactionNotes(xss)
    assert.equal(validated.error, null)
    assert.equal(validated.canonical, xss)
    assert.equal(notesToPlainText(validated.canonical), xss)
  })

  it("sanitizes pasted plain text and clips excess length to remaining visible budget", () => {
    const pasted = sanitizeClipboardPasteText("Line 1\r\n\r\n\r\nLine\x00 2", undefined, 10)
    assert.equal(pasted, "Line 1\n\nLi")
  })

  it("enforces the 4,000 visible character limit excluding Markdown delimiters", () => {
    const exact = "a".repeat(MAX_TRANSACTION_NOTES_VISIBLE_LENGTH)
    const wrapped = `**${exact}**`
    const ok = normalizeAndValidateTransactionNotes(wrapped)
    assert.equal(ok.error, null)
    assert.equal(getVisibleNotesLength(wrapped), MAX_TRANSACTION_NOTES_VISIBLE_LENGTH)

    const over = "a".repeat(MAX_TRANSACTION_NOTES_VISIBLE_LENGTH + 1)
    const rejected = normalizeAndValidateTransactionNotes(over)
    assert.ok(rejected.error)
  })

  it("preserves Unicode, emoji, and escaped literal asterisks cleanly", () => {
    const doc = {
      blocks: [
        {
          type: "paragraph" as const,
          lines: [[{ text: "5 * 2 = ₹10 🧾", bold: false, italic: false }]],
        },
      ],
    }
    const serialized = serializeNotesMarkdown(doc)
    assert.equal(serialized, "5 \\* 2 = ₹10 🧾")
    assert.equal(notesToPlainText(parseNotesMarkdown(serialized)), "5 * 2 = ₹10 🧾")
  })
})
