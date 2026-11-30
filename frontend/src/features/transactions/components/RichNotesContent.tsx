import { Fragment } from "react"
import {
  parseNotesMarkdown,
  type NoteInlineRun,
} from "@/features/transactions/utils/noteMarkdown"
import { cn } from "@/lib/utils"

type RichNotesContentProps = {
  notes: string | null | undefined
  className?: string
}

const renderInlineRuns = (runs: NoteInlineRun[], keyPrefix: string) =>
  runs.map((run, index) => {
    const key = `${keyPrefix}-${index}`
    if (run.bold && run.italic) {
      return (
        <strong key={key}>
          <em>{run.text}</em>
        </strong>
      )
    }
    if (run.bold) {
      return <strong key={key}>{run.text}</strong>
    }
    if (run.italic) {
      return <em key={key}>{run.text}</em>
    }
    return <Fragment key={key}>{run.text}</Fragment>
  })

export const RichNotesContent = ({ notes, className }: RichNotesContentProps) => {
  const doc = parseNotesMarkdown(notes)
  if (doc.blocks.length === 0) return null

  return (
    <div className={cn("v3-note-display", className)}>
      {doc.blocks.map((block, blockIndex) => {
        if (block.type === "paragraph") {
          return (
            <p key={`p-${blockIndex}`}>
              {block.lines.map((lineRuns, lineIndex) => (
                <Fragment key={`l-${blockIndex}-${lineIndex}`}>
                  {lineIndex > 0 ? <br /> : null}
                  {renderInlineRuns(lineRuns, `r-${blockIndex}-${lineIndex}`)}
                </Fragment>
              ))}
            </p>
          )
        }

        if (block.type === "bullet_list") {
          return (
            <ul key={`ul-${blockIndex}`}>
              {block.items.map((itemRuns, itemIndex) => (
                <li key={`uli-${blockIndex}-${itemIndex}`}>
                  {renderInlineRuns(itemRuns, `ulr-${blockIndex}-${itemIndex}`)}
                </li>
              ))}
            </ul>
          )
        }

        return (
          <ol key={`ol-${blockIndex}`}>
            {block.items.map((itemRuns, itemIndex) => (
              <li key={`oli-${blockIndex}-${itemIndex}`}>
                {renderInlineRuns(itemRuns, `olr-${blockIndex}-${itemIndex}`)}
              </li>
            ))}
          </ol>
        )
      })}
    </div>
  )
}
