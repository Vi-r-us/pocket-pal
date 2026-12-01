const MAX_TRANSACTION_NOTES_VISIBLE_LENGTH = 4000;
const MAX_TRANSACTION_NOTES_RAW_LENGTH = 16000;

/** Strip null bytes and unsupported ASCII control characters while normalizing newlines and tabs. */
function sanitizeControlCharacters(input) {
  return String(input)
    .replace(/\u200B/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}

function unescapeMarkdownLiteral(text) {
  return String(text).replace(/\\([\\*])/g, "$1");
}

function escapeMarkdownLiteral(text) {
  return String(text).replace(/([\\*])/g, "\\$1");
}

function mergeAdjacentRuns(runs) {
  const merged = [];
  for (const run of runs) {
    if (!run || !run.text) continue;
    const bold = Boolean(run.bold);
    const italic = Boolean(run.italic);
    const prev = merged[merged.length - 1];
    if (prev && prev.bold === bold && prev.italic === italic) {
      prev.text += run.text;
    } else {
      merged.push({ text: run.text, bold, italic });
    }
  }
  return merged;
}

/**
 * Find closing unescaped delimiter (`**` or `*`) cleanly without matching `\\*`.
 */
function findClosingDelimiter(input, startIndex, delimiter) {
  let index = startIndex;
  while (index < input.length) {
    const ch = input[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (input.startsWith(delimiter, index)) {
      if (delimiter === "*" && input[index + 1] === "*") {
        // Skip `**` when looking for single `*`, unless immediately closing `***` (both bold + italic)
        if (input[index + 2] === "*") {
          return index;
        }
        index += 2;
        continue;
      }
      return index;
    }
    index += 1;
  }
  return -1;
}

/**
 * Parse constrained inline Markdown spans (`**bold**`, `*italic*`, `***bold+italic***`)
 * into typed inline runs while preserving unrecognized characters safely as literal text.
 */
function parseInlineMarkdown(text, activeStyle = { bold: false, italic: false }) {
  const src = String(text ?? "");
  const runs = [];
  let buffer = "";
  let index = 0;

  const flushBuffer = () => {
    if (buffer.length > 0) {
      runs.push({
        text: buffer,
        bold: activeStyle.bold,
        italic: activeStyle.italic,
      });
      buffer = "";
    }
  };

  while (index < src.length) {
    const ch = src[index];

    if (ch === "\\" && index + 1 < src.length && (src[index + 1] === "*" || src[index + 1] === "\\")) {
      buffer += src[index + 1];
      index += 2;
      continue;
    }

    if (src.startsWith("***", index) && !activeStyle.bold && !activeStyle.italic) {
      const closeIndex = findClosingDelimiter(src, index + 3, "***");
      if (closeIndex > index + 3) {
        flushBuffer();
        const inner = src.slice(index + 3, closeIndex);
        runs.push(...parseInlineMarkdown(inner, { bold: true, italic: true }));
        index = closeIndex + 3;
        continue;
      }
    }

    if (src.startsWith("**", index) && !activeStyle.bold) {
      const closeIndex = findClosingDelimiter(src, index + 2, "**");
      if (closeIndex > index + 2) {
        flushBuffer();
        const inner = src.slice(index + 2, closeIndex);
        runs.push(...parseInlineMarkdown(inner, { bold: true, italic: activeStyle.italic }));
        index = closeIndex + 2;
        continue;
      }
    }

    if (ch === "*" && src[index + 1] !== "*" && !activeStyle.italic) {
      const closeIndex = findClosingDelimiter(src, index + 1, "*");
      if (closeIndex > index + 1) {
        flushBuffer();
        const inner = src.slice(index + 1, closeIndex);
        runs.push(...parseInlineMarkdown(inner, { bold: activeStyle.bold, italic: true }));
        index = closeIndex + 1;
        continue;
      }
    }

    buffer += ch;
    index += 1;
  }

  flushBuffer();
  return mergeAdjacentRuns(runs);
}

/**
 * Parse constrained canonical Markdown notes into blocks:
 * `paragraph` (with `lines: InlineRun[][]`), `bullet_list` (`items: InlineRun[][]`),
 * and `ordered_list` (`items: InlineRun[][]`).
 */
function parseNotesMarkdown(markdown) {
  if (!markdown || typeof markdown !== "string") {
    return { blocks: [] };
  }

  const normalized = sanitizeControlCharacters(markdown)
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
  if (!normalized.trim()) {
    return { blocks: [] };
  }

  const rawLines = normalized.split("\n");
  const blocks = [];
  let currentParagraphLines = [];
  let currentList = null;

  const flushParagraph = () => {
    if (currentParagraphLines.length > 0) {
      blocks.push({
        type: "paragraph",
        lines: currentParagraphLines.map((line) => parseInlineMarkdown(line)),
      });
      currentParagraphLines = [];
    }
  };

  const flushList = () => {
    if (currentList && currentList.items.length > 0) {
      blocks.push(currentList);
    }
    currentList = null;
  };

  for (const rawLine of rawLines) {
    const bulletMatch = /^\s*(?:-|\*|•)\s+(.*)$/.exec(rawLine);
    if (bulletMatch) {
      flushParagraph();
      if (!currentList || currentList.type !== "bullet_list") {
        flushList();
        currentList = { type: "bullet_list", items: [] };
      }
      currentList.items.push(parseInlineMarkdown(bulletMatch[1].replace(/[ \t]+$/g, "")));
      continue;
    }

    const orderedMatch = /^\s*\d+\.\s+(.*)$/.exec(rawLine);
    if (orderedMatch) {
      flushParagraph();
      if (!currentList || currentList.type !== "ordered_list") {
        flushList();
        currentList = { type: "ordered_list", items: [] };
      }
      currentList.items.push(parseInlineMarkdown(orderedMatch[1].replace(/[ \t]+$/g, "")));
      continue;
    }

    const trimmedRight = rawLine.replace(/[ \t]+$/g, "");
    if (trimmedRight.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }

    flushList();
    currentParagraphLines.push(trimmedRight);
  }

  flushParagraph();
  flushList();

  return { blocks };
}

function serializeInlineRuns(runs) {
  const merged = mergeAdjacentRuns(runs);
  return merged
    .map((run) => {
      const escaped = escapeMarkdownLiteral(run.text);
      if (!escaped) return "";
      if (run.bold && run.italic) return `***${escaped}***`;
      if (run.bold) return `**${escaped}**`;
      if (run.italic) return `*${escaped}*`;
      return escaped;
    })
    .join("");
}

/** Serialize AST document back to canonical Markdown (`""` when empty). */
function serializeNotesMarkdown(doc) {
  if (!doc || !Array.isArray(doc.blocks) || doc.blocks.length === 0) {
    return "";
  }

  const serializedBlocks = [];
  for (const block of doc.blocks) {
    if (block.type === "paragraph") {
      const lines = (block.lines || [])
        .map((runs) => serializeInlineRuns(runs).replace(/[ \t]+$/g, ""))
        .filter((line) => line.trim().length > 0);
      if (lines.length > 0) {
        serializedBlocks.push(lines.join("\n"));
      }
    } else if (block.type === "bullet_list") {
      const items = (block.items || [])
        .map((runs) => serializeInlineRuns(runs).trim())
        .filter((item) => item.length > 0)
        .map((item) => `- ${item}`);
      if (items.length > 0) {
        serializedBlocks.push(items.join("\n"));
      }
    } else if (block.type === "ordered_list") {
      const items = (block.items || [])
        .map((runs) => serializeInlineRuns(runs).trim())
        .filter((item) => item.length > 0)
        .map((item, idx) => `${idx + 1}. ${item}`);
      if (items.length > 0) {
        serializedBlocks.push(items.join("\n"));
      }
    }
  }

  return serializedBlocks.join("\n\n");
}

function runsToPlainText(runs) {
  return (runs || []).map((run) => run.text || "").join("");
}

/** Extract visible plain text (excluding canonical Markdown syntax delimiters). */
function notesToPlainText(markdownOrDoc) {
  const doc =
    typeof markdownOrDoc === "string"
      ? parseNotesMarkdown(markdownOrDoc)
      : markdownOrDoc && Array.isArray(markdownOrDoc.blocks)
        ? markdownOrDoc
        : { blocks: [] };

  const blockTexts = [];
  for (const block of doc.blocks) {
    if (block.type === "paragraph") {
      const text = (block.lines || []).map(runsToPlainText).join("\n").trim();
      if (text) blockTexts.push(text);
    } else if (block.type === "bullet_list" || block.type === "ordered_list") {
      const items = (block.items || [])
        .map((item) => runsToPlainText(item).trim())
        .filter((item) => item.length > 0);
      if (items.length > 0) blockTexts.push(items.join("\n"));
    }
  }

  return blockTexts.join("\n\n");
}

function getVisibleNotesLength(markdownOrDoc) {
  return notesToPlainText(markdownOrDoc).length;
}

/**
 * Normalize and validate user-supplied transaction notes cleanly for storage.
 * Returns `{ canonical: string | null, visibleLength: number, error: string | null }`.
 */
function normalizeAndValidateTransactionNotes(input) {
  if (input === undefined || input === null) {
    return { canonical: null, visibleLength: 0, error: null };
  }

  if (typeof input !== "string") {
    return { canonical: null, visibleLength: 0, error: "Notes must be a text string" };
  }

  const sanitized = sanitizeControlCharacters(input);
  if (sanitized.length > MAX_TRANSACTION_NOTES_RAW_LENGTH) {
    return {
      canonical: null,
      visibleLength: getVisibleNotesLength(sanitized),
      error: `Notes exceed maximum encoded size (${MAX_TRANSACTION_NOTES_RAW_LENGTH} characters)`,
    };
  }

  const doc = parseNotesMarkdown(sanitized);
  const plainText = notesToPlainText(doc);
  const visibleLength = plainText.length;

  if (visibleLength === 0) {
    return { canonical: null, visibleLength: 0, error: null };
  }

  if (visibleLength > MAX_TRANSACTION_NOTES_VISIBLE_LENGTH) {
    return {
      canonical: null,
      visibleLength,
      error: `Notes must be ${MAX_TRANSACTION_NOTES_VISIBLE_LENGTH} characters or fewer`,
    };
  }

  const canonical = serializeNotesMarkdown(doc);
  return { canonical: canonical || null, visibleLength, error: null };
}

/**
 * Produce a redacted copy of transaction service payload for safe structured logging
 * so private purchase note bodies never appear in logs.
 */
function redactTransactionLogData(data) {
  if (!data || typeof data !== "object") return data;
  if (!Object.prototype.hasOwnProperty.call(data, "notes")) {
    return data;
  }
  const { notes, ...rest } = data;
  return {
    ...rest,
    has_notes: typeof notes === "string" && notes.trim().length > 0,
    notes_length: typeof notes === "string" ? notes.length : 0,
  };
}

export {
  MAX_TRANSACTION_NOTES_RAW_LENGTH,
  MAX_TRANSACTION_NOTES_VISIBLE_LENGTH,
  getVisibleNotesLength,
  normalizeAndValidateTransactionNotes,
  notesToPlainText,
  parseInlineMarkdown,
  parseNotesMarkdown,
  redactTransactionLogData,
  sanitizeControlCharacters,
  serializeNotesMarkdown,
  unescapeMarkdownLiteral,
};
