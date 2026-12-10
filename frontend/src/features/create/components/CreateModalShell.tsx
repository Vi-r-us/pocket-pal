import type { ReactNode, Ref } from "react"
import { Check, Lock, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import { evaluateModalDismissAttempt } from "../createSessionLogic"
import type { CreateEntityTone } from "../types"

export type CreateModalStep = {
  key: string
  label: string
  shortLabel?: string
}

type CreateModalShellProps = {
  open: boolean
  onRequestClose: () => void
  isSubmitting?: boolean
  isDirty?: boolean
  isDiscardConfirmOpen?: boolean
  size?: "md" | "lg"
  icon: ReactNode
  entityTone?: CreateEntityTone
  eyebrow: string
  title: string
  description: string
  closeAriaLabel: string
  steps?: readonly CreateModalStep[]
  currentStepIndex?: number
  onSelectStep?: (stepKey: string) => void
  stepsAriaLabel?: string
  bodyRef?: Ref<HTMLDivElement>
  bodyClassName?: string
  footer: ReactNode
  footerHint?: string
  children: ReactNode
}

const SYMBOL_TONE_CLASSES: Record<CreateEntityTone, string> = {
  mint: "ppc-tile-mint",
  blue: "ppc-tile-blue",
  amber: "ppc-tile-amber",
  violet: "ppc-tile-violet",
}

const isNestedPortalInteraction = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  Boolean(
    target.closest(
      '[data-slot="select-content"], [data-slot="popover-content"], [data-radix-popper-content-wrapper]',
    ),
  )

export function CreateModalShell({
  open,
  onRequestClose,
  isSubmitting = false,
  isDirty = false,
  isDiscardConfirmOpen = false,
  size = "md",
  icon,
  entityTone = "mint",
  eyebrow,
  title,
  description,
  closeAriaLabel,
  steps,
  currentStepIndex = 0,
  onSelectStep,
  stepsAriaLabel = "Creation progress",
  bodyRef,
  bodyClassName,
  footer,
  footerHint,
  children,
}: CreateModalShellProps) {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")

  const handleEscapeKeyDown = (event: KeyboardEvent) => {
    const decision = evaluateModalDismissAttempt({
      isSubmitting,
      isDiscardConfirmOpen,
      isDirty,
    })
    if (decision === "block") {
      event.preventDefault()
      return
    }
    if (decision === "prompt-discard") {
      event.preventDefault()
      onRequestClose()
    }
  }

  const handleInteractOutside = (event: {
    target: EventTarget | null
    preventDefault: () => void
  }) => {
    const decision = evaluateModalDismissAttempt({
      isSubmitting,
      isDiscardConfirmOpen,
      isDirty,
      isNestedPortalTarget: isNestedPortalInteraction(event.target),
    })
    if (decision === "block") {
      event.preventDefault()
      return
    }
    if (decision === "prompt-discard") {
      event.preventDefault()
      onRequestClose()
    }
  }

  const headerContent = (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-[14px] border border-stroke-strong",
            SYMBOL_TONE_CLASSES[entityTone],
          )}
          aria-hidden
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[9.5px] font-extrabold uppercase tracking-[0.13em] text-v3-accent">
            {eyebrow}
          </p>
          <h2 className="mt-0.5 truncate text-[19px] font-bold leading-tight tracking-[-0.035em] text-foreground sm:text-[20px]">
            {title}
          </h2>
          <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
            {description}
          </p>
        </div>
      </div>

      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        disabled={isSubmitting}
        onClick={onRequestClose}
        aria-label={closeAriaLabel}
        className="size-8 shrink-0 rounded-[11px] border-stroke-strong bg-raised text-soft hover:bg-chip hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  )

  const progressContent =
    steps && steps.length > 1 ? (
      <nav
        aria-label={stepsAriaLabel}
        className="flex items-center gap-2 border-b border-stroke bg-surface-solid px-5 py-3 sm:px-6"
      >
        {steps.map((step, index) => {
          const isCurrent = index === currentStepIndex
          const isCompleted = index < currentStepIndex
          return (
            <div
              key={step.key}
              className="flex min-w-0 flex-1 items-center gap-2 last:flex-none"
            >
              <button
                type="button"
                disabled={isSubmitting || !onSelectStep}
                onClick={() => onSelectStep?.(step.key)}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full text-left text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none",
                  isCurrent
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    "grid size-[22px] shrink-0 place-items-center rounded-full border text-[10.5px] font-bold tabular-nums",
                    isCurrent
                      ? "border-transparent bg-v3-accent text-v3-accent-foreground"
                      : isCompleted
                        ? "border-v3-accent/60 bg-chip text-v3-accent"
                        : "border-stroke-strong bg-raised text-muted-foreground",
                  )}
                >
                  {isCompleted ? (
                    <Check className="size-3" aria-hidden />
                  ) : (
                    index + 1
                  )}
                </span>
                <span className="hidden truncate sm:inline">{step.label}</span>
                <span className="truncate sm:hidden">
                  {step.shortLabel ?? step.label}
                </span>
              </button>
              {index < steps.length - 1 ? (
                <span
                  className={cn(
                    "h-px flex-1",
                    isCompleted ? "bg-v3-accent/60" : "bg-stroke-strong",
                  )}
                  aria-hidden
                />
              ) : null}
            </div>
          )
        })}
      </nav>
    ) : null

  const bodySection = (
    <div
      ref={bodyRef}
      className={cn(
        "min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface-solid px-5 py-4 sm:px-6",
        bodyClassName,
      )}
    >
      {children}
    </div>
  )

  const footerSection = (
    <div
      className={cn(
        "flex shrink-0 flex-col gap-2.5 border-t border-stroke bg-surface-solid px-5 pt-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6",
        isCompactViewport ? "pb-[max(1rem,env(safe-area-inset-bottom))]" : "pb-4",
      )}
    >
      {footerHint ? (
        <p className="hidden items-center gap-1.5 text-[10.5px] leading-snug text-muted-foreground sm:flex">
          <Lock className="size-3 shrink-0 text-v3-accent" aria-hidden />
          <span>{footerHint}</span>
        </p>
      ) : null}
      <div
        className={cn(
          "flex w-full items-center justify-end gap-2.5",
          footerHint && "sm:w-auto",
        )}
      >
        {footer}
      </div>
    </div>
  )

  if (isCompactViewport) {
    return (
      <Sheet
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) onRequestClose()
        }}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          onEscapeKeyDown={handleEscapeKeyDown}
          onInteractOutside={handleInteractOutside}
          className="flex h-[91dvh] max-h-[92dvh] w-full !max-w-full flex-col gap-0 overflow-hidden rounded-b-none rounded-t-[26px] border-x-0 border-b-0 border-t border-stroke-strong bg-surface-solid p-0 text-foreground shadow-2xl"
        >
          <SheetTitle className="sr-only">{title}</SheetTitle>
          <SheetDescription className="sr-only">{description}</SheetDescription>

          <div className="v3-create-head shrink-0 border-b border-stroke px-5 pb-3.5 pt-2.5">
            <div
              className="mx-auto mb-2.5 h-[5px] w-[37px] rounded-full bg-stroke-strong"
              aria-hidden
            />
            {headerContent}
          </div>

          {progressContent}
          {bodySection}
          {footerSection}
        </SheetContent>
      </Sheet>
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onRequestClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={handleEscapeKeyDown}
        onInteractOutside={handleInteractOutside}
        className={cn(
          "flex max-h-[88dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-[26px] border border-stroke-strong bg-surface-solid p-0 text-foreground shadow-2xl ring-0",
          size === "lg" ? "sm:max-w-[650px]" : "sm:max-w-[560px]",
        )}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>

        <div className="v3-create-head shrink-0 border-b border-stroke px-6 pb-4 pt-5">
          {headerContent}
        </div>

        {progressContent}
        {bodySection}
        {footerSection}
      </DialogContent>
    </Dialog>
  )
}
