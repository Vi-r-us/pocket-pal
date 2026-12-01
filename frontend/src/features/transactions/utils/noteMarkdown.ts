export const MAX_TRANSACTION_NOTES_VISIBLE_LENGTH = 4000
export const MAX_TRANSACTION_NOTES_RAW_LENGTH = 16000

export type NoteInlineRun = {
  text: string
  bold: boolean
  italic: boolean
}

export type NoteBlock =
  | { type: "paragraph"; lines: NoteInlineRun[][] }
  | { type: "bullet_list"; items: NoteInlineRun[][] }
  | { type: "ordered_list"; items: NoteInlineRun[][] }

export type NoteDocument = {
  blocks: NoteBlock[]
}

export const sanitizeControlCharacters = (input: string): string =>
  String(input)
    .replace(/\u200B/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")

const escapeMarkdownLiteral = (text: string): string =>
  String(text).replace(/([\\*])/g, "\\$1")

const mergeAdjacentRuns = (runs: NoteInlineRun[]): NoteInlineRun[] => {
  const merged: NoteInlineRun[] = []
  for (const run of runs) {
    if (!run || !run.text) continue
    const bold = Boolean(run.bold)
    const italic = Boolean(run.italic)
    const prev = merged[merged.length - 1]
    if (prev && prev.bold === bold && prev.italic === italic) {
      prev.text += run.text
    } else {
      merged.push({ text: run.text, bold, italic })
    }
  }
  return merged
}

const findClosingDelimiter = (
  input: string,
  startIndex: number,
  delimiter: string,
): number => {
  let index = startIndex
  while (index < input.length) {
    const ch = input[index]
    if (ch === "\\") {
      index += 2
      continue
    }
    if (input.startsWith(delimiter, index)) {
      if (delimiter === "*" && input[index + 1] === "*") {
        if (input[index + 2] === "*") {
          return index
        }
        index += 2
        continue
      }
      return index
    }
    index += 1
  }
  return -1
}

export const parseInlineMarkdown = (
  text: string,
  activeStyle: { bold: boolean; italic: boolean } = { bold: false, italic: false },
): NoteInlineRun[] => {
  const src = String(text ?? "")
  const runs: NoteInlineRun[] = []
  let buffer = ""
  let index = 0

  const flushBuffer = () => {
    if (buffer.length > 0) {
      runs.push({
        text: buffer,
        bold: activeStyle.bold,
        italic: activeStyle.italic,
      })
      buffer = ""
    }
  }

  while (index < src.length) {
    const ch = src[index]

    if (
      ch === "\\" &&
      index + 1 < src.length &&
      (src[index + 1] === "*" || src[index + 1] === "\\")
    ) {
      buffer += src[index + 1]
      index += 2
      continue
    }

    if (src.startsWith("***", index) && !activeStyle.bold && !activeStyle.italic) {
      const closeIndex = findClosingDelimiter(src, index + 3, "***")
      if (closeIndex > index + 3) {
        flushBuffer()
        const inner = src.slice(index + 3, closeIndex)
        runs.push(...parseInlineMarkdown(inner, { bold: true, italic: true }))
        index = closeIndex + 3
        continue
      }
    }

    if (src.startsWith("**", index) && !activeStyle.bold) {
      const closeIndex = findClosingDelimiter(src, index + 2, "**")
      if (closeIndex > index + 2) {
        flushBuffer()
        const inner = src.slice(index + 2, closeIndex)
        runs.push(
          ...parseInlineMarkdown(inner, { bold: true, italic: activeStyle.italic }),
        )
        index = closeIndex + 2
        continue
      }
    }

    if (ch === "*" && src[index + 1] !== "*" && !activeStyle.italic) {
      const closeIndex = findClosingDelimiter(src, index + 1, "*")
      if (closeIndex > index + 1) {
        flushBuffer()
        const inner = src.slice(index + 1, closeIndex)
        runs.push(
          ...parseInlineMarkdown(inner, { bold: activeStyle.bold, italic: true }),
        )
        index = closeIndex + 1
        continue
      }
    }

    buffer += ch
    index += 1
  }

  flushBuffer()
  return mergeAdjacentRuns(runs)
}

export const parseNotesMarkdown = (
  markdown: string | null | undefined,
): NoteDocument => {
  if (!markdown || typeof markdown !== "string") {
    return { blocks: [] }
  }

  const normalized = sanitizeControlCharacters(markdown)
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "")
  if (!normalized.trim()) {
    return { blocks: [] }
  }

  const rawLines = normalized.split("\n")
  const blocks: NoteBlock[] = []
  let currentParagraphLines: string[] = []
  let currentList:
    | { type: "bullet_list"; items: NoteInlineRun[][] }
    | { type: "ordered_list"; items: NoteInlineRun[][] }
    | null = null

  const flushParagraph = () => {
    if (currentParagraphLines.length > 0) {
      blocks.push({
        type: "paragraph",
        lines: currentParagraphLines.map((line) => parseInlineMarkdown(line)),
      })
      currentParagraphLines = []
    }
  }

  const flushList = () => {
    if (currentList && currentList.items.length > 0) {
      blocks.push(currentList)
    }
    currentList = null
  }

  for (const rawLine of rawLines) {
    const bulletMatch = /^\s*(?:-|\*|•)\s+(.*)$/.exec(rawLine)
    if (bulletMatch) {
      flushParagraph()
      if (!currentList || currentList.type !== "bullet_list") {
        flushList()
        currentList = { type: "bullet_list", items: [] }
      }
      currentList.items.push(
        parseInlineMarkdown(bulletMatch[1].replace(/[ \t]+$/g, "")),
      )
      continue
    }

    const orderedMatch = /^\s*\d+\.\s+(.*)$/.exec(rawLine)
    if (orderedMatch) {
      flushParagraph()
      if (!currentList || currentList.type !== "ordered_list") {
        flushList()
        currentList = { type: "ordered_list", items: [] }
      }
      currentList.items.push(
        parseInlineMarkdown(orderedMatch[1].replace(/[ \t]+$/g, "")),
      )
      continue
    }

    const trimmedRight = rawLine.replace(/[ \t]+$/g, "")
    if (trimmedRight.trim() === "") {
      flushParagraph()
      flushList()
      continue
    }

    flushList()
    currentParagraphLines.push(trimmedRight)
  }

  flushParagraph()
  flushList()

  return { blocks }
}

const serializeInlineRuns = (runs: NoteInlineRun[]): string => {
  const merged = mergeAdjacentRuns(runs)
  return merged
    .map((run) => {
      const escaped = escapeMarkdownLiteral(run.text)
      if (!escaped) return ""
      if (run.bold && run.italic) return `***${escaped}***`
      if (run.bold) return `**${escaped}**`
      if (run.italic) return `*${escaped}*`
      return escaped
    })
    .join("")
}

export const serializeNotesMarkdown = (doc: NoteDocument): string => {
  if (!doc || !Array.isArray(doc.blocks) || doc.blocks.length === 0) {
    return ""
  }

  const serializedBlocks: string[] = []
  for (const block of doc.blocks) {
    if (block.type === "paragraph") {
      const lines = block.lines
        .map((runs) => serializeInlineRuns(runs).replace(/[ \t]+$/g, ""))
        .filter((line) => line.trim().length > 0)
      if (lines.length > 0) {
        serializedBlocks.push(lines.join("\n"))
      }
    } else if (block.type === "bullet_list") {
      const items = block.items
        .map((runs) => serializeInlineRuns(runs).trim())
        .filter((item) => item.length > 0)
        .map((item) => `- ${item}`)
      if (items.length > 0) {
        serializedBlocks.push(items.join("\n"))
      }
    } else if (block.type === "ordered_list") {
      const items = block.items
        .map((runs) => serializeInlineRuns(runs).trim())
        .filter((item) => item.length > 0)
        .map((item, idx) => `${idx + 1}. ${item}`)
      if (items.length > 0) {
        serializedBlocks.push(items.join("\n"))
      }
    }
  }

  return serializedBlocks.join("\n\n")
}

const runsToPlainText = (runs: NoteInlineRun[]): string =>
  runs.map((run) => run.text || "").join("")

export const notesToPlainText = (
  markdownOrDoc: string | NoteDocument | null | undefined,
): string => {
  if (!markdownOrDoc) return ""
  const doc =
    typeof markdownOrDoc === "string"
      ? parseNotesMarkdown(markdownOrDoc)
      : markdownOrDoc

  const blockTexts: string[] = []
  for (const block of doc.blocks) {
    if (block.type === "paragraph") {
      const text = block.lines.map(runsToPlainText).join("\n").trim()
      if (text) blockTexts.push(text)
    } else {
      const items = block.items
        .map((item) => runsToPlainText(item).trim())
        .filter((item) => item.length > 0)
      if (items.length > 0) blockTexts.push(items.join("\n"))
    }
  }

  return blockTexts.join("\n\n")
}

export const getVisibleNotesLength = (
  markdownOrDoc: string | NoteDocument | null | undefined,
): number => notesToPlainText(markdownOrDoc).length

export const hasNonEmptyNotes = (
  markdown: string | null | undefined,
): boolean => getVisibleNotesLength(markdown) > 0

export const normalizeAndValidateTransactionNotes = (
  input: string | null | undefined,
): { canonical: string | null; visibleLength: number; error: string | null } => {
  if (input === undefined || input === null) {
    return { canonical: null, visibleLength: 0, error: null }
  }

  const sanitized = sanitizeControlCharacters(input)
  if (sanitized.length > MAX_TRANSACTION_NOTES_RAW_LENGTH) {
    return {
      canonical: null,
      visibleLength: getVisibleNotesLength(sanitized),
      error: `Notes exceed maximum encoded size (${MAX_TRANSACTION_NOTES_RAW_LENGTH} characters)`,
    }
  }

  const doc = parseNotesMarkdown(sanitized)
  const visibleLength = notesToPlainText(doc).length
  if (visibleLength === 0) {
    return { canonical: null, visibleLength: 0, error: null }
  }

  if (visibleLength > MAX_TRANSACTION_NOTES_VISIBLE_LENGTH) {
    return {
      canonical: null,
      visibleLength,
      error: `Purchase notes must be ${MAX_TRANSACTION_NOTES_VISIBLE_LENGTH} characters or fewer`,
    }
  }

  const canonical = serializeNotesMarkdown(doc)
  return { canonical: canonical || null, visibleLength, error: null }
}

/**
 * Flatten untrusted pasted clipboard plain text or HTML into sanitized plain lines
 * without inserting foreign markup or executing HTML.
 */
export const sanitizeClipboardPasteText = (
  plainText: string,
  htmlText?: string,
  remainingBudget = MAX_TRANSACTION_NOTES_VISIBLE_LENGTH,
): string => {
  let extracted = plainText || ""
  if (!extracted && htmlText && typeof DOMParser !== "undefined") {
    const parsed = new DOMParser().parseFromString(htmlText, "text/html")
    const walk = (node: Node): string => {
      if (node.nodeType === 3) return node.nodeValue || ""
      if (node.nodeType !== 1) return ""
      const tag = (node as Element).tagName
      if (
        ["SCRIPT", "STYLE", "SVG", "IMG", "IFRAME", "OBJECT", "TEMPLATE", "FORM"].includes(
          tag,
        )
      ) {
        return ""
      }
      if (tag === "BR") return "\n"
      const inner = Array.from(node.childNodes).map(walk).join("")
      if (["P", "DIV", "LI", "TR"].includes(tag)) return `${inner}\n`
      return inner
    }
    extracted = parsed.body ? walk(parsed.body) : ""
  }

  const cleaned = sanitizeControlCharacters(extracted)
    .replace(/\n{3,}/g, "\n\n")
  if (remainingBudget <= 0) return ""
  return cleaned.slice(0, remainingBudget)
}

/**
 * Convert an existing constrained editor DOM container strictly to a canonical NoteDocument AST,
 * ignoring unsupported tags safely while preserving bold/italic and bullet/ordered lists.
 */
export const domToNoteDocument = (root: HTMLElement): NoteDocument => {
  const blocks: NoteBlock[] = []

  const extractRuns = (
    node: Node,
    style: { bold: boolean; italic: boolean } = { bold: false, italic: false },
  ): NoteInlineRun[] => {
    if (node.nodeType === 3) {
      const value = sanitizeControlCharacters(node.nodeValue || "").replace(/\u00a0/g, " ")
      return value ? [{ text: value, bold: style.bold, italic: style.italic }] : []
    }
    if (node.nodeType !== 1) return []
    const el = node as HTMLElement
    const tag = el.tagName
    if (tag === "BR") return [{ text: "\n", bold: false, italic: false }]
    const nextStyle = {
      bold: style.bold || tag === "B" || tag === "STRONG",
      italic: style.italic || tag === "I" || tag === "EM",
    }
    const runs: NoteInlineRun[] = []
    el.childNodes.forEach((child) => {
      runs.push(...extractRuns(child, nextStyle))
    })
    return mergeAdjacentRuns(runs)
  }

  const splitRunsIntoLines = (runs: NoteInlineRun[]): NoteInlineRun[][] => {
    const lines: NoteInlineRun[][] = [[]]
    for (const run of runs) {
      const parts = run.text.split("\n")
      parts.forEach((part, index) => {
        if (index > 0) lines.push([])
        if (part.length > 0) {
          lines[lines.length - 1].push({
            text: part,
            bold: run.bold,
            italic: run.italic,
          })
        }
      })
    }
    return lines
      .map(mergeAdjacentRuns)
      .filter((line) => line.some((run) => run.text.trim().length > 0))
  }

  let looseInlineRuns: NoteInlineRun[] = []

  const flushLooseInlineRuns = () => {
    const lines = splitRunsIntoLines(looseInlineRuns)
    if (lines.length > 0) {
      blocks.push({ type: "paragraph", lines })
    }
    looseInlineRuns = []
  }

  root.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      looseInlineRuns.push(...extractRuns(child))
      return
    }
    if (child.nodeType !== 1) return

    const el = child as HTMLElement
    const tag = el.tagName

    if (tag === "UL" || tag === "OL") {
      flushLooseInlineRuns()
      const listType = tag === "UL" ? "bullet_list" : "ordered_list"
      const items: NoteInlineRun[][] = []
      el.querySelectorAll(":scope > li").forEach((li) => {
        const liRuns = extractRuns(li).map((run) => ({
          ...run,
          text: run.text.replace(/\n+/g, " "),
        }))
        const merged = mergeAdjacentRuns(liRuns)
        if (merged.some((run) => run.text.trim().length > 0)) {
          items.push(merged)
        }
      })
      if (items.length > 0) {
        blocks.push({ type: listType, items })
      }
      return
    }

    if (tag === "P" || tag === "DIV" || tag === "LI") {
      flushLooseInlineRuns()
      const lines = splitRunsIntoLines(extractRuns(el))
      if (lines.length > 0) {
        blocks.push({ type: "paragraph", lines })
      }
      return
    }

    looseInlineRuns.push(...extractRuns(el))
  })

  flushLooseInlineRuns()
  return { blocks }
}
