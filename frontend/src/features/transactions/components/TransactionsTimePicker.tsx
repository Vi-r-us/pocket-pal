import { useEffect, useRef, useState } from "react"
import { ChevronDown, Clock, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  composeTime24From12Parts,
  formatTime24ToDisplayLabel,
  getCurrentTime12Parts,
  HOURS_12,
  MINUTES_60,
  parseTime24To12Parts,
  TIME_PERIODS,
  type Time12Parts,
} from "@/features/transactions/utils/timePicker"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"

type TransactionsTimePickerProps = {
  id: string
  value: string
  placeholder?: string
  disabled?: boolean
  ariaInvalid?: boolean
  onChange: (value: string) => void
}

export const TransactionsTimePicker = ({
  id,
  value,
  placeholder = "Choose time",
  disabled = false,
  ariaInvalid = false,
  onChange,
}: TransactionsTimePickerProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Time12Parts>(() => parseTime24To12Parts(value))
  const wheelWrapRef = useRef<HTMLDivElement>(null)

  const scrollChosenIntoView = () => {
    requestAnimationFrame(() => {
      const container = wheelWrapRef.current
      if (!container) return
      container
        .querySelectorAll<HTMLButtonElement>('button[aria-pressed="true"]')
        .forEach((button) => {
          button.scrollIntoView({ block: "center" })
        })
    })
  }

  useEffect(() => {
    if (!open) return
    scrollChosenIntoView()
  }, [open])

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled && nextOpen) return
    if (nextOpen) {
      setDraft(parseTime24To12Parts(value))
    }
    setOpen(nextOpen)
  }

  const handleUseCurrentTime = () => {
    setDraft(getCurrentTime12Parts())
    scrollChosenIntoView()
  }

  const handleApplyTime = () => {
    onChange(composeTime24From12Parts(draft))
    setOpen(false)
  }

  const hasValidValue = /^([01]\d|2[0-3]):([0-5]\d)$/.test(value.trim())

  const triggerButton = (
    <button
      id={id}
      type="button"
      disabled={disabled}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-invalid={ariaInvalid || undefined}
      onClick={isCompactViewport ? () => handleOpenChange(true) : undefined}
      className={cn(
        "flex h-11 w-full min-w-0 items-center gap-[9px] rounded-[14px] border border-stroke-strong bg-background-alt px-3 text-left text-xs font-semibold text-foreground transition-[border-color,background-color,box-shadow] hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-55 sm:h-10 sm:rounded-[12px]",
        open && "border-v3-accent ring-2 ring-v3-accent/15",
        ariaInvalid && "border-destructive",
      )}
    >
      <Clock className="size-4 shrink-0 text-v3-accent" aria-hidden />
      <span
        className={cn(
          "min-w-0 flex-1 truncate tabular-nums",
          !hasValidValue && "font-medium text-muted-foreground",
        )}
      >
        {hasValidValue ? formatTime24ToDisplayLabel(value) : placeholder}
      </span>
      <ChevronDown
        className={cn(
          "size-3.5 shrink-0 text-muted-foreground transition-transform duration-fast",
          open && "rotate-180",
        )}
        aria-hidden
      />
    </button>
  )

  const wheelContent = (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm font-bold tracking-[-0.03em] text-foreground">
          Transaction time
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close time picker"
          className="grid size-[27px] place-items-center rounded-[9px] border border-stroke bg-raised text-soft transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      <div
        ref={wheelWrapRef}
        className="grid grid-cols-[1fr_1fr_0.8fr] gap-2"
      >
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-center text-[10px] font-bold text-muted-foreground">
            Hour
          </span>
          <div
            role="group"
            aria-label="Select hour"
            className={cn(
              "overflow-y-auto rounded-[14px] border border-stroke bg-background-alt p-[5px] scrollbar-thin",
              isCompactViewport ? "h-[207px]" : "h-[183px]",
            )}
          >
            {HOURS_12.map((hour) => {
              const isChosen = draft.hour === hour
              return (
                <button
                  key={hour}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() => setDraft((previous) => ({ ...previous, hour }))}
                  className={cn(
                    "block min-h-[37px] w-full rounded-[9px] border border-transparent text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isChosen
                      ? "border-stroke-strong bg-chip text-v3-accent"
                      : "text-soft hover:bg-raised hover:text-foreground",
                  )}
                >
                  {String(hour).padStart(2, "0")}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-center text-[10px] font-bold text-muted-foreground">
            Minute
          </span>
          <div
            role="group"
            aria-label="Select minute"
            className={cn(
              "overflow-y-auto rounded-[14px] border border-stroke bg-background-alt p-[5px] scrollbar-thin",
              isCompactViewport ? "h-[207px]" : "h-[183px]",
            )}
          >
            {MINUTES_60.map((minute) => {
              const isChosen = draft.minute === minute
              return (
                <button
                  key={minute}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() => setDraft((previous) => ({ ...previous, minute }))}
                  className={cn(
                    "block min-h-[37px] w-full rounded-[9px] border border-transparent text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isChosen
                      ? "border-stroke-strong bg-chip text-v3-accent"
                      : "text-soft hover:bg-raised hover:text-foreground",
                  )}
                >
                  {String(minute).padStart(2, "0")}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-center text-[10px] font-bold text-muted-foreground">
            Period
          </span>
          <div
            role="group"
            aria-label="Select period"
            className={cn(
              "overflow-y-auto rounded-[14px] border border-stroke bg-background-alt p-[5px] scrollbar-thin",
              isCompactViewport ? "h-[207px]" : "h-[183px]",
            )}
          >
            {TIME_PERIODS.map((period) => {
              const isChosen = draft.period === period
              return (
                <button
                  key={period}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() => setDraft((previous) => ({ ...previous, period }))}
                  className={cn(
                    "block min-h-[37px] w-full rounded-[9px] border border-transparent text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isChosen
                      ? "border-stroke-strong bg-chip text-v3-accent"
                      : "text-soft hover:bg-raised hover:text-foreground",
                  )}
                >
                  {period}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={handleUseCurrentTime}
          className="h-9 rounded-[10px] border-stroke-strong bg-raised px-3 text-[11px] font-bold text-soft hover:bg-chip hover:text-foreground"
        >
          Use current time
        </Button>
        <Button
          type="button"
          onClick={handleApplyTime}
          className="v3-cta-primary h-9 flex-1 rounded-[10px] px-3 text-[11px] font-bold"
        >
          Set time
        </Button>
      </div>
    </>
  )

  if (isCompactViewport) {
    return (
      <>
        {triggerButton}
        <Sheet open={open} onOpenChange={handleOpenChange}>
          <SheetContent
            side="bottom"
            showCloseButton={false}
            className="v4-control-panel pointer-events-auto z-[60] max-h-[82dvh] overflow-y-auto rounded-b-none rounded-t-[26px] border-x-0 border-b-0 bg-transparent px-[21px] pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3 text-foreground"
          >
            <div
              className="mx-auto mb-3.5 h-[5px] w-[37px] rounded-full bg-stroke-strong"
              aria-hidden
            />
            <SheetTitle className="sr-only">Choose transaction time</SheetTitle>
            <SheetDescription className="sr-only">
              Select hour, minute, and AM or PM period for this transaction.
            </SheetDescription>
            {wheelContent}
          </SheetContent>
        </Sheet>
      </>
    )
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        collisionPadding={12}
        className="v4-control-panel pointer-events-auto z-[60] w-[334px] max-w-[calc(100vw-22px)] bg-transparent p-3 text-foreground outline-none"
      >
        {wheelContent}
      </PopoverContent>
    </Popover>
  )
}
