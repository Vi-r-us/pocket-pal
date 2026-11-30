import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react"
import { Bold, Italic, List, ListOrdered, StickyNote } from "lucide-react"
import {
  domToNoteDocument,
  getVisibleNotesLength,
  MAX_TRANSACTION_NOTES_VISIBLE_LENGTH,
  parseNotesMarkdown,
  sanitizeClipboardPasteText,
  serializeNotesMarkdown,
  type NoteDocument,
  type NoteInlineRun,
} from "@/features/transactions/utils/noteMarkdown"
import { cn } from "@/lib/utils"

type RichNotesEditorProps = {
  id?: string
  value: string
  onChange: (nextMarkdown: string) => void
  disabled?: boolean
  error?: string
  placeholder?: string
}

type ActiveFormats = {
  bold: boolean
  italic: boolean
  bullet: boolean
  ordered: boolean
}

const ZERO_WIDTH_SPACE = "\u200B"

const createRunsFragment = (runs: NoteInlineRun[]): DocumentFragment => {
  const frag = document.createDocumentFragment()
  for (const run of runs) {
    let node: Node = document.createTextNode(run.text)
    if (run.italic) {
      const em = document.createElement("em")
      em.appendChild(node)
      node = em
    }
    if (run.bold) {
      const strong = document.createElement("strong")
      strong.appendChild(node)
      node = strong
    }
    frag.appendChild(node)
  }
  return frag
}

const renderDocumentToDom = (root: HTMLElement, doc: NoteDocument) => {
  while (root.firstChild) {
    root.removeChild(root.firstChild)
  }

  for (const block of doc.blocks) {
    if (block.type === "paragraph") {
      const p = document.createElement("p")
      block.lines.forEach((lineRuns, idx) => {
        if (idx > 0) p.appendChild(document.createElement("br"))
        p.appendChild(createRunsFragment(lineRuns))
      })
      root.appendChild(p)
    } else if (block.type === "bullet_list") {
      const ul = document.createElement("ul")
      for (const itemRuns of block.items) {
        const li = document.createElement("li")
        li.appendChild(createRunsFragment(itemRuns))
        ul.appendChild(li)
      }
      root.appendChild(ul)
    } else if (block.type === "ordered_list") {
      const ol = document.createElement("ol")
      for (const itemRuns of block.items) {
        const li = document.createElement("li")
        li.appendChild(createRunsFragment(itemRuns))
        ol.appendChild(li)
      }
      root.appendChild(ol)
    }
  }
}

const findAncestorTag = (
  node: Node | null,
  root: HTMLElement,
  tagNames: string[],
): HTMLElement | null => {
  let current: Node | null = node
  while (current && current !== root) {
    if (current.nodeType === 1) {
      const el = current as HTMLElement
      if (tagNames.includes(el.tagName)) return el
    }
    current = current.parentNode
  }
  return null
}

const findBlockElement = (node: Node | null, root: HTMLElement): HTMLElement | null => {
  let current: Node | null = node
  while (current && current !== root) {
    if (current.nodeType === 1) {
      const el = current as HTMLElement
      if (["P", "DIV", "LI"].includes(el.tagName)) {
        return el
      }
    }
    current = current.parentNode
  }
  return null
}

const unwrapElement = (el: HTMLElement) => {
  const parent = el.parentNode
  if (!parent) return
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el)
  }
  parent.removeChild(el)
}

const getSelectedTextNodes = (range: Range, root: HTMLElement): Text[] => {
  if (range.collapsed) return []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const matching: Text[] = []
  let current = walker.nextNode()
  while (current) {
    if (range.intersectsNode(current)) {
      matching.push(current as Text)
    }
    current = walker.nextNode()
  }

  const normalized: Text[] = []
  for (const textNode of matching) {
    let working = textNode
    if (working === range.endContainer && range.endOffset < working.length) {
      working.splitText(range.endOffset)
    }
    if (working === range.startContainer && range.startOffset > 0) {
      working = working.splitText(range.startOffset)
    }
    if (working.length > 0 && working.nodeValue !== ZERO_WIDTH_SPACE) {
      normalized.push(working)
    }
  }
  return normalized
}

export const RichNotesEditor = ({
  id = "tx-rich-notes",
  value,
  onChange,
  disabled = false,
  error,
  placeholder = "List what you bought, add context, or jot down reminders...",
}: RichNotesEditorProps) => {
  const editorRef = useRef<HTMLDivElement | null>(null)
  const isComposingRef = useRef(false)
  const lastCommittedRef = useRef<string>(value || "")
  const historyRef = useRef<{ stack: string[]; index: number }>({
    stack: [value || ""],
    index: 0,
  })
  const [activeFormats, setActiveFormats] = useState<ActiveFormats>({
    bold: false,
    italic: false,
    bullet: false,
    ordered: false,
  })
  const [visibleLength, setVisibleLength] = useState<number>(() =>
    getVisibleNotesLength(value),
  )

  const syncActiveFormats = useCallback(() => {
    const root = editorRef.current
    if (!root) return
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) {
      setActiveFormats({ bold: false, italic: false, bullet: false, ordered: false })
      return
    }
    const anchor = selection.anchorNode
    if (!anchor || !root.contains(anchor)) return

    setActiveFormats({
      bold: Boolean(findAncestorTag(anchor, root, ["STRONG", "B"])),
      italic: Boolean(findAncestorTag(anchor, root, ["EM", "I"])),
      bullet: Boolean(findAncestorTag(anchor, root, ["UL"])),
      ordered: Boolean(findAncestorTag(anchor, root, ["OL"])),
    })
  }, [])

  // Mount / external value sync when value diverges outside local edits
  useEffect(() => {
    const root = editorRef.current
    if (!root) return
    const nextVal = value || ""
    if (nextVal !== lastCommittedRef.current || root.childNodes.length === 0) {
      renderDocumentToDom(root, parseNotesMarkdown(nextVal))
      lastCommittedRef.current = nextVal
      setVisibleLength(getVisibleNotesLength(nextVal))
    }
  }, [value])

  useEffect(() => {
    const handleSelectionChange = () => syncActiveFormats()
    document.addEventListener("selectionchange", handleSelectionChange)
    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange)
    }
  }, [syncActiveFormats])

  const pushHistory = (canonical: string) => {
    const { stack, index } = historyRef.current
    if (stack[index] === canonical) return
    const nextStack = stack.slice(0, index + 1)
    nextStack.push(canonical)
    if (nextStack.length > 50) nextStack.shift()
    historyRef.current = {
      stack: nextStack,
      index: nextStack.length - 1,
    }
  }

  const commitFromDom = useCallback(
    (recordHistory = true) => {
      const root = editorRef.current
      if (!root) return
      const doc = domToNoteDocument(root)
      const canonical = serializeNotesMarkdown(doc)
      const nextLen = getVisibleNotesLength(doc)

      if (nextLen > MAX_TRANSACTION_NOTES_VISIBLE_LENGTH) {
        // Restore last valid state if excess characters arrived unexpectedly
        const fallback = lastCommittedRef.current
        renderDocumentToDom(root, parseNotesMarkdown(fallback))
        setVisibleLength(getVisibleNotesLength(fallback))
        return
      }

      lastCommittedRef.current = canonical
      setVisibleLength(nextLen)
      if (recordHistory) {
        pushHistory(canonical)
      }
      if (canonical !== value) {
        onChange(canonical)
      }
      syncActiveFormats()
    },
    [onChange, syncActiveFormats, value],
  )

  const ensureSelectionInRoot = (root: HTMLElement): { selection: Selection; range: Range } | null => {
    const selection = window.getSelection()
    if (!selection) return null
    if (
      selection.rangeCount === 0 ||
      !root.contains(selection.getRangeAt(0).commonAncestorContainer)
    ) {
      const fallback = document.createRange()
      fallback.selectNodeContents(root)
      fallback.collapse(false)
      selection.removeAllRanges()
      selection.addRange(fallback)
    }
    return { selection, range: selection.getRangeAt(0) }
  }

  const handleApplyInlineFormat = (kind: "bold" | "italic") => {
    if (disabled) return
    const root = editorRef.current
    if (!root) return
    root.focus()

    const ensured = ensureSelectionInRoot(root)
    if (!ensured) return
    const { selection, range } = ensured

    const tags = kind === "bold" ? ["STRONG", "B"] : ["EM", "I"]
    const createWrapper = () =>
      document.createElement(kind === "bold" ? "strong" : "em")

    if (range.collapsed) {
      const existingTag = findAncestorTag(range.startContainer, root, tags)
      if (existingTag && existingTag.parentNode) {
        // Move caret immediately after the inline format tag with a clean text node
        const afterRange = range.cloneRange()
        afterRange.setEndAfter(existingTag)
        const trailingFrag = afterRange.extractContents()
        const spacer = document.createTextNode(ZERO_WIDTH_SPACE)
        existingTag.parentNode.insertBefore(spacer, existingTag.nextSibling)
        if (trailingFrag.textContent) {
          existingTag.parentNode.insertBefore(trailingFrag, spacer.nextSibling)
        }
        const nextRange = document.createRange()
        nextRange.setStart(spacer, 1)
        nextRange.collapse(true)
        selection.removeAllRanges()
        selection.addRange(nextRange)
      } else {
        const wrapper = createWrapper()
        const placeholderNode = document.createTextNode(ZERO_WIDTH_SPACE)
        wrapper.appendChild(placeholderNode)
        range.insertNode(wrapper)
        const nextRange = document.createRange()
        nextRange.setStart(placeholderNode, 1)
        nextRange.collapse(true)
        selection.removeAllRanges()
        selection.addRange(nextRange)
      }
      syncActiveFormats()
      return
    }

    const selectedTexts = getSelectedTextNodes(range, root)
    if (selectedTexts.length === 0) return

    const allAlreadyFormatted = selectedTexts.every((textNode) =>
      Boolean(findAncestorTag(textNode, root, tags)),
    )

    if (allAlreadyFormatted) {
      const processedTags = new Set<HTMLElement>()
      for (const textNode of selectedTexts) {
        const ancestor = findAncestorTag(textNode, root, tags)
        if (ancestor && !processedTags.has(ancestor)) {
          processedTags.add(ancestor)
          unwrapElement(ancestor)
        }
      }
    } else {
      for (const textNode of selectedTexts) {
        if (findAncestorTag(textNode, root, tags)) continue
        const wrapper = createWrapper()
        textNode.parentNode?.insertBefore(wrapper, textNode)
        wrapper.appendChild(textNode)
      }
    }

    const newRange = document.createRange()
    newRange.setStartBefore(selectedTexts[0])
    newRange.setEndAfter(selectedTexts[selectedTexts.length - 1])
    selection.removeAllRanges()
    selection.addRange(newRange)

    commitFromDom(true)
  }

  const handleToggleList = (listKind: "bullet" | "ordered") => {
    if (disabled) return
    const root = editorRef.current
    if (!root) return
    root.focus()

    const targetTag = listKind === "bullet" ? "UL" : "OL"
    const otherTag = listKind === "bullet" ? "OL" : "UL"
    const ensured = ensureSelectionInRoot(root)
    if (!ensured) return
    const { selection, range } = ensured

    if (root.childNodes.length === 0) {
      const listEl = document.createElement(targetTag.toLowerCase())
      const li = document.createElement("li")
      li.appendChild(document.createElement("br"))
      listEl.appendChild(li)
      root.appendChild(listEl)
      const nextRange = document.createRange()
      nextRange.setStart(li, 0)
      nextRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(nextRange)
      commitFromDom(true)
      return
    }

    const activeList = findAncestorTag(range.startContainer, root, [targetTag, otherTag])
    if (activeList) {
      if (activeList.tagName === targetTag) {
        // Unwrap active list back to paragraphs cleanly
        const frag = document.createDocumentFragment()
        let firstParagraph: HTMLElement | null = null
        Array.from(activeList.querySelectorAll(":scope > li")).forEach((li) => {
          const p = document.createElement("p")
          while (li.firstChild) {
            p.appendChild(li.firstChild)
          }
          if (p.childNodes.length === 0) p.appendChild(document.createElement("br"))
          if (!firstParagraph) firstParagraph = p
          frag.appendChild(p)
        })
        activeList.parentNode?.replaceChild(frag, activeList)
        if (firstParagraph) {
          const nextRange = document.createRange()
          nextRange.selectNodeContents(firstParagraph)
          nextRange.collapse(false)
          selection.removeAllRanges()
          selection.addRange(nextRange)
        }
      } else {
        // Convert OL <-> UL directly
        const replacement = document.createElement(targetTag.toLowerCase())
        while (activeList.firstChild) {
          replacement.appendChild(activeList.firstChild)
        }
        activeList.parentNode?.replaceChild(replacement, activeList)
        const nextRange = document.createRange()
        nextRange.selectNodeContents(replacement.lastElementChild || replacement)
        nextRange.collapse(false)
        selection.removeAllRanges()
        selection.addRange(nextRange)
      }
      commitFromDom(true)
      return
    }

    // Wrap current block (or loose root content) in a list
    const block = findBlockElement(range.startContainer, root)
    const listEl = document.createElement(targetTag.toLowerCase())
    const li = document.createElement("li")

    if (block && block.parentNode === root) {
      while (block.firstChild) {
        li.appendChild(block.firstChild)
      }
      if (li.childNodes.length === 0) li.appendChild(document.createElement("br"))
      listEl.appendChild(li)
      root.replaceChild(listEl, block)
    } else {
      const startNode = range.startContainer
      if (startNode.parentNode === root && startNode.nodeType === 3) {
        li.appendChild(startNode.cloneNode(true))
        listEl.appendChild(li)
        root.replaceChild(listEl, startNode)
      } else {
        li.appendChild(document.createElement("br"))
        listEl.appendChild(li)
        root.appendChild(listEl)
      }
    }

    const nextRange = document.createRange()
    nextRange.selectNodeContents(li)
    nextRange.collapse(false)
    selection.removeAllRanges()
    selection.addRange(nextRange)

    commitFromDom(true)
  }

  const applyUndoRedo = (direction: -1 | 1) => {
    const root = editorRef.current
    if (!root) return
    const { stack, index } = historyRef.current
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex >= stack.length) return

    historyRef.current.index = nextIndex
    const snapshot = stack[nextIndex]
    renderDocumentToDom(root, parseNotesMarkdown(snapshot))
    lastCommittedRef.current = snapshot
    setVisibleLength(getVisibleNotesLength(snapshot))
    onChange(snapshot)

    const selection = window.getSelection()
    if (selection) {
      const nextRange = document.createRange()
      nextRange.selectNodeContents(root)
      nextRange.collapse(false)
      selection.removeAllRanges()
      selection.addRange(nextRange)
    }
    syncActiveFormats()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || event.nativeEvent.isComposing || isComposingRef.current) return

    const mod = event.ctrlKey || event.metaKey
    if (mod) {
      const lower = event.key.toLowerCase()
      if (lower === "b") {
        event.preventDefault()
        handleApplyInlineFormat("bold")
        return
      }
      if (lower === "i") {
        event.preventDefault()
        handleApplyInlineFormat("italic")
        return
      }
      if (lower === "z") {
        event.preventDefault()
        applyUndoRedo(event.shiftKey ? 1 : -1)
        return
      }
      if (lower === "y") {
        event.preventDefault()
        applyUndoRedo(1)
        return
      }
    }

    const root = editorRef.current
    if (!root) return
    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    const activeLi = findAncestorTag(range.startContainer, root, ["LI"])

    if (event.key === "Enter" && activeLi && !event.shiftKey) {
      const liText = (activeLi.textContent || "").replace(/\u200B/g, "").trim()
      const parentList = activeLi.parentElement
      if (!liText && parentList && (parentList.tagName === "UL" || parentList.tagName === "OL")) {
        // Exit empty list item into a clean paragraph
        event.preventDefault()
        const newParagraph = document.createElement("p")
        newParagraph.appendChild(document.createElement("br"))

        const followingItems: Element[] = []
        let sibling = activeLi.nextElementSibling
        while (sibling) {
          followingItems.push(sibling)
          sibling = sibling.nextElementSibling
        }

        parentList.removeChild(activeLi)

        if (followingItems.length > 0) {
          const splitList = document.createElement(parentList.tagName.toLowerCase())
          followingItems.forEach((item) => splitList.appendChild(item))
          parentList.parentNode?.insertBefore(newParagraph, parentList.nextSibling)
          parentList.parentNode?.insertBefore(splitList, newParagraph.nextSibling)
        } else {
          parentList.parentNode?.insertBefore(newParagraph, parentList.nextSibling)
        }

        if (parentList.children.length === 0) {
          parentList.parentNode?.removeChild(parentList)
        }

        const nextRange = document.createRange()
        nextRange.setStart(newParagraph, 0)
        nextRange.collapse(true)
        selection.removeAllRanges()
        selection.addRange(nextRange)
        commitFromDom(true)
        return
      }
    }

    if (
      event.key === "Backspace" &&
      activeLi &&
      range.collapsed &&
      range.startOffset === 0 &&
      (activeLi.firstChild === range.startContainer || activeLi === range.startContainer)
    ) {
      const parentList = activeLi.parentElement
      if (parentList && activeLi === parentList.firstElementChild) {
        const liText = (activeLi.textContent || "").replace(/\u200B/g, "").trim()
        if (!liText) {
          event.preventDefault()
          const p = document.createElement("p")
          p.appendChild(document.createElement("br"))
          parentList.removeChild(activeLi)
          parentList.parentNode?.insertBefore(p, parentList)
          if (parentList.children.length === 0) {
            parentList.parentNode?.removeChild(parentList)
          }
          const nextRange = document.createRange()
          nextRange.setStart(p, 0)
          nextRange.collapse(true)
          selection.removeAllRanges()
          selection.addRange(nextRange)
          commitFromDom(true)
        }
      }
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    const root = editorRef.current
    if (!root) return

    const plain = event.clipboardData?.getData("text/plain") || ""
    const html = event.clipboardData?.getData("text/html") || ""
    const remaining = Math.max(0, MAX_TRANSACTION_NOTES_VISIBLE_LENGTH - visibleLength)
    const sanitized = sanitizeClipboardPasteText(plain, html, remaining)
    if (!sanitized) return

    const selection = window.getSelection()
    if (!selection || selection.rangeCount === 0) return
    const range = selection.getRangeAt(0)
    if (!root.contains(range.commonAncestorContainer)) return

    range.deleteContents()
    const lines = sanitized.split("\n")
    const frag = document.createDocumentFragment()
    let lastInserted: Node | null = null
    lines.forEach((line, idx) => {
      if (idx > 0) {
        const br = document.createElement("br")
        frag.appendChild(br)
        lastInserted = br
      }
      if (line.length > 0) {
        const textNode = document.createTextNode(line)
        frag.appendChild(textNode)
        lastInserted = textNode
      }
    })
    range.insertNode(frag)
    if (lastInserted) {
      const nextRange = document.createRange()
      nextRange.setStartAfter(lastInserted)
      nextRange.collapse(true)
      selection.removeAllRanges()
      selection.addRange(nextRange)
    }

    commitFromDom(true)
  }

  const handleToolbarPointerDown = (event: MouseEvent<HTMLButtonElement>) => {
    // Keep editor selection and mobile keyboard open when tapping toolbar buttons
    event.preventDefault()
  }

  const showPlaceholder =
    visibleLength === 0 && !activeFormats.bullet && !activeFormats.ordered

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-soft">
        <label htmlFor={id}>
          Purchase notes{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <StickyNote className="size-3.5 text-muted-foreground" aria-hidden />
      </div>

      <div
        className={cn(
          "v3-rich-editor",
          error && "border-destructive",
          disabled && "opacity-60",
        )}
      >
        <div
          className="v3-rich-toolbar"
          role="toolbar"
          aria-label="Note formatting"
        >
          <button
            type="button"
            disabled={disabled}
            aria-label="Bold"
            aria-pressed={activeFormats.bold}
            title="Bold (Ctrl/Cmd + B)"
            onMouseDown={handleToolbarPointerDown}
            onClick={() => handleApplyInlineFormat("bold")}
            className="v3-rich-toolbar-btn"
          >
            <Bold className="size-3.5" aria-hidden />
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-label="Italic"
            aria-pressed={activeFormats.italic}
            title="Italic (Ctrl/Cmd + I)"
            onMouseDown={handleToolbarPointerDown}
            onClick={() => handleApplyInlineFormat("italic")}
            className="v3-rich-toolbar-btn"
          >
            <Italic className="size-3.5" aria-hidden />
          </button>

          <span className="v3-rich-toolbar-divider" aria-hidden />

          <button
            type="button"
            disabled={disabled}
            aria-label="Bullet list"
            aria-pressed={activeFormats.bullet}
            title="Bullet list"
            onMouseDown={handleToolbarPointerDown}
            onClick={() => handleToggleList("bullet")}
            className="v3-rich-toolbar-btn"
          >
            <List className="size-4" aria-hidden />
          </button>

          <button
            type="button"
            disabled={disabled}
            aria-label="Numbered list"
            aria-pressed={activeFormats.ordered}
            title="Numbered list"
            onMouseDown={handleToolbarPointerDown}
            onClick={() => handleToggleList("ordered")}
            className="v3-rich-toolbar-btn"
          >
            <ListOrdered className="size-4" aria-hidden />
          </button>
        </div>

        <div
          id={id}
          ref={editorRef}
          contentEditable={!disabled}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Formatted purchase notes"
          aria-invalid={error ? true : undefined}
          spellCheck
          data-placeholder={placeholder}
          onCompositionStart={() => {
            isComposingRef.current = true
          }}
          onCompositionEnd={() => {
            isComposingRef.current = false
            commitFromDom(true)
          }}
          onInput={() => {
            if (!isComposingRef.current) {
              commitFromDom(true)
            }
          }}
          onBlur={() => {
            if (!isComposingRef.current) {
              commitFromDom(true)
            }
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onMouseUp={syncActiveFormats}
          onKeyUp={syncActiveFormats}
          className={cn(
            "v3-rich-content scroll-mb-32",
            showPlaceholder && "is-empty",
          )}
        />
      </div>

      <div className="flex items-start justify-between gap-2.5 text-[10px] leading-relaxed text-muted-foreground">
        <span>
          {error ? (
            <span className="text-type-expense">{error}</span>
          ) : (
            "Bold, italic, bullet and numbered lists. Paste is plain text."
          )}
        </span>
        <span className="shrink-0 whitespace-nowrap tabular-nums">
          {visibleLength.toLocaleString()} / {MAX_TRANSACTION_NOTES_VISIBLE_LENGTH.toLocaleString()}
        </span>
      </div>
    </div>
  )
}
