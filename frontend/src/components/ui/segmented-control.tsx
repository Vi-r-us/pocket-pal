import { useRef, type KeyboardEvent } from "react"
import { cn } from "@/lib/utils"

export type SegmentedControlOption<TValue extends string> = {
  value: TValue
  label: string
  ariaLabel?: string
}

type SegmentedControlProps<TValue extends string> = {
  value: TValue
  onValueChange: (value: TValue) => void
  options: ReadonlyArray<SegmentedControlOption<TValue>>
  ariaLabel: string
  className?: string
  itemClassName?: string
}

export const SegmentedControl = <TValue extends string>({
  value,
  onValueChange,
  options,
  ariaLabel,
  className,
  itemClassName,
}: SegmentedControlProps<TValue>) => {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (options.length === 0) return

    let nextIndex: number | null = null
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % options.length
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + options.length) % options.length
    } else if (event.key === "Home") {
      nextIndex = 0
    } else if (event.key === "End") {
      nextIndex = options.length - 1
    }

    if (nextIndex === null) return
    event.preventDefault()
    const nextOption = options[nextIndex]
    if (!nextOption) return
    itemRefs.current[nextIndex]?.focus()
    onValueChange(nextOption.value)
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn("v4-segmented-track flex items-center", className)}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value
        return (
          <button
            key={option.value}
            ref={(element) => {
              itemRefs.current[index] = element
            }}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={option.ariaLabel ?? option.label}
            tabIndex={isSelected ? 0 : -1}
            onKeyDown={(event) => handleKeyDown(event, index)}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "v4-segmented-item inline-flex items-center justify-center whitespace-nowrap px-2.5 py-2 text-[11px] font-bold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              itemClassName,
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
