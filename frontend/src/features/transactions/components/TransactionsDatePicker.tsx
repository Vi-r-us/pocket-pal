import { type ComponentProps, useEffect, useRef, useState } from "react"
import { Calendar as CalendarIcon, ChevronDown, X } from "lucide-react"
import { format, isValid, parse } from "date-fns"
import type { DayButton } from "react-day-picker"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"

type TransactionsDatePickerProps = {
  id: string
  value: string
  placeholder?: string
  disabled?: boolean
  ariaInvalid?: boolean
  onChange: (value: string) => void
}

const parseIsoLocalDate = (value: string): Date | undefined => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return undefined
  const parsed = parse(value.trim(), "yyyy-MM-dd", new Date())
  return isValid(parsed) ? parsed : undefined
}

const formatDisplayDate = (date: Date): string => {
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

const DatePickerDayButton = ({
  day,
  modifiers,
  className,
  ...dayProps
}: ComponentProps<typeof DayButton>) => {
  const ref = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (modifiers.focused) {
      ref.current?.focus()
    }
  }, [modifiers.focused])

  return (
    <button
      ref={ref}
      type="button"
      {...dayProps}
      data-selected-single={Boolean(modifiers.selected)}
      className={cn(
        "grid aspect-square size-full min-h-[34px] w-full place-items-center rounded-[11px] border-0 bg-transparent text-[11px] font-semibold text-soft transition-colors hover:bg-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-[34px]",
        modifiers.outside && "text-muted-foreground/70",
        modifiers.selected &&
          "bg-v3-accent font-extrabold text-v3-accent-foreground shadow-[0_4px_14px_color-mix(in_srgb,var(--v3-accent)_24%,transparent)] hover:bg-v3-accent hover:text-v3-accent-foreground",
        className,
      )}
      aria-label={day.date.toLocaleDateString("en-IN", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })}
    >
      {day.date.getDate()}
    </button>
  )
}

export const TransactionsDatePicker = ({
  id,
  value,
  placeholder = "Choose date",
  disabled = false,
  ariaInvalid = false,
  onChange,
}: TransactionsDatePickerProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [open, setOpen] = useState(false)
  const selectedDate = parseIsoLocalDate(value)
  const [displayMonth, setDisplayMonth] = useState<Date>(() => selectedDate ?? new Date())

  const handleOpenChange = (nextOpen: boolean) => {
    if (disabled && nextOpen) return
    if (nextOpen) {
      setDisplayMonth(selectedDate ?? new Date())
    }
    setOpen(nextOpen)
  }

  const handleSelectDate = (date: Date | undefined) => {
    if (!date || !isValid(date)) return
    onChange(format(date, "yyyy-MM-dd"))
    setOpen(false)
  }

  const handlePickToday = () => {
    const today = new Date()
    setDisplayMonth(today)
    onChange(format(today, "yyyy-MM-dd"))
    setOpen(false)
  }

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
      <CalendarIcon className="size-4 shrink-0 text-v3-accent" aria-hidden />
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          !selectedDate && "font-medium text-muted-foreground",
        )}
      >
        {selectedDate ? formatDisplayDate(selectedDate) : placeholder}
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

  const calendarContent = (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-sm font-bold tracking-[-0.03em] text-foreground">
          Transaction date
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close calendar"
          className="grid size-[27px] place-items-center rounded-[9px] border border-stroke bg-raised text-soft transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>

      <Calendar
        mode="single"
        weekStartsOn={1}
        selected={selectedDate}
        month={displayMonth}
        onMonthChange={setDisplayMonth}
        onSelect={handleSelectDate}
        className="w-full bg-transparent p-0 [--cell-radius:11px] [--cell-size:36px]"
        classNames={{
          root: "w-full",
          months: "w-full",
          month: "flex w-full flex-col gap-2.5",
          nav: "flex w-full items-center justify-between gap-1",
          month_caption:
            "flex h-8 w-full items-center justify-center px-9 text-[13px] font-bold tracking-[-0.02em] text-foreground",
          button_previous:
            "grid size-[31px] place-items-center rounded-[10px] border border-stroke bg-raised p-0 text-soft hover:bg-chip hover:text-foreground",
          button_next:
            "grid size-[31px] place-items-center rounded-[10px] border border-stroke bg-raised p-0 text-soft hover:bg-chip hover:text-foreground",
          weekdays: "grid grid-cols-7 gap-1",
          weekday:
            "py-1 text-center text-[10px] font-bold uppercase text-muted-foreground select-none",
          week: "mt-1 grid grid-cols-7 gap-1",
          day: "group/day relative aspect-square p-0 text-center select-none",
          today:
            "relative after:pointer-events-none after:absolute after:bottom-1 after:left-1/2 after:size-[3px] after:-translate-x-1/2 after:rounded-full after:bg-v3-accent after:content-[''] data-[selected=true]:after:bg-v3-accent-foreground",
          outside: "opacity-35 text-muted-foreground",
        }}
        components={{
          DayButton: DatePickerDayButton,
        }}
      />

      <div className="mt-3 flex items-center justify-between gap-3 border-t border-stroke pt-3">
        <span className="text-[11px] text-muted-foreground">Choose any date</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handlePickToday}
          className="h-9 rounded-[10px] border-stroke-strong bg-raised px-3 text-[11px] font-bold text-soft hover:bg-chip hover:text-foreground"
        >
          Today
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
            <SheetTitle className="sr-only">Choose transaction date</SheetTitle>
            <SheetDescription className="sr-only">
              Navigate months and choose a date for this transaction.
            </SheetDescription>
            {calendarContent}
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
        {calendarContent}
      </PopoverContent>
    </Popover>
  )
}
