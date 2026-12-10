import { createElement, useId, useRef, type KeyboardEvent } from "react"
import {
  Landmark,
  PieChart,
  Plus,
  ReceiptText,
  ShieldCheck,
  Target,
  X,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { cn } from "@/lib/utils"
import { useCreateSession } from "../useCreateSession"
import { getLauncherGridNextIndex } from "../createSessionLogic"
import {
  LAUNCHER_OPTIONS,
  type CreateEntityKind,
  type CreateEntityTone,
} from "../types"

const ENTITY_ICONS: Record<CreateEntityKind, LucideIcon> = {
  transaction: ReceiptText,
  account: Landmark,
  budget: PieChart,
  goal: Target,
}

const TILE_TONE_CLASSES: Record<CreateEntityTone, string> = {
  mint: "ppc-tile-mint",
  blue: "ppc-tile-blue",
  amber: "ppc-tile-amber",
  violet: "ppc-tile-violet",
}

export function UniversalCreateLauncher() {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const {
    isLauncherOpen,
    activeSession,
    launcherTriggerRef,
    suppressLauncherCloseFocusRestoreRef,
    openLauncher,
    closeLauncher,
    toggleLauncher,
    openCreate,
  } = useCreateSession()

  const menuId = useId()
  const titleId = useId()
  const firstTileRef = useRef<HTMLButtonElement | null>(null)
  const tileRefs = useRef<Array<HTMLButtonElement | null>>([])

  const isDisabled = activeSession !== null

  const handleSelectOption = (kind: CreateEntityKind) => {
    openCreate(kind, { source: "universal-launcher" })
  }

  const handleGridKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const nextIndex = getLauncherGridNextIndex(
      index,
      event.key,
      LAUNCHER_OPTIONS.length,
    )
    if (nextIndex == null) return
    event.preventDefault()
    tileRefs.current[nextIndex]?.focus({ preventScroll: true })
  }

  const menuHeader = (
    <div className="ppc-launcher-head flex items-center gap-3 border-b border-stroke px-[18px] py-4">
      <span
        className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-v3-accent text-v3-accent-foreground shadow-sm"
        aria-hidden
      >
        <Plus className="size-5 stroke-[2.25]" />
      </span>
      <div className="min-w-0 flex-1">
        <h2
          id={titleId}
          className="text-[18px] font-extrabold leading-tight tracking-[-0.04em] text-foreground"
        >
          Create new
        </h2>
        <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
          One place to start anything
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        onClick={() => closeLauncher()}
        aria-label="Close Create menu"
        className="size-8 shrink-0 rounded-[11px] border-stroke-strong bg-raised text-soft hover:bg-chip hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  )

  const menuGrid = (
    <div
      role="group"
      aria-label="Choose what to create"
      className="grid grid-cols-2 gap-2 bg-surface-solid p-3.5"
    >
      {LAUNCHER_OPTIONS.map((option, index) => {
        const Icon = ENTITY_ICONS[option.kind]
        return (
          <button
            key={option.kind}
            ref={(el) => {
              tileRefs.current[index] = el
              if (index === 0) firstTileRef.current = el
            }}
            type="button"
            onClick={() => handleSelectOption(option.kind)}
            onKeyDown={(event) => handleGridKeyDown(event, index)}
            className={cn(
              "group flex min-h-[118px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-[19px] border border-transparent bg-transparent px-2.5 py-3 text-center transition-all duration-fast ease-standard",
              "hover:-translate-y-0.5 hover:border-stroke-strong hover:bg-chip",
              "focus-visible:border-stroke-strong focus-visible:bg-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              "motion-reduce:hover:translate-y-0",
            )}
          >
            <span
              className={cn(
                "mb-1 grid size-11 place-items-center rounded-[16px] border border-stroke transition-transform duration-fast group-hover:scale-105 motion-reduce:group-hover:scale-100",
                TILE_TONE_CLASSES[option.tone],
              )}
              aria-hidden
            >
              {createElement(Icon, { className: "size-[22px] stroke-[1.75]" })}
            </span>
            <span className="text-xs font-bold tracking-[-0.02em] text-foreground">
              {option.title}
            </span>
            <span className="text-[11px] font-medium text-muted-foreground">
              {option.description}
            </span>
          </button>
        )
      })}
    </div>
  )

  const menuFooter = (
    <div className="flex items-center gap-2 border-t border-stroke bg-surface-solid px-4 py-3 text-[11px] leading-snug text-muted-foreground">
      <ShieldCheck className="size-3.5 shrink-0 text-v3-accent" aria-hidden />
      <span>Creates live records in your PocketPal ledger.</span>
    </div>
  )

  const triggerButton = (
    <Button
      ref={launcherTriggerRef}
      type="button"
      disabled={isDisabled}
      onClick={isCompactViewport ? toggleLauncher : undefined}
      aria-label={isLauncherOpen ? "Close Create menu" : "Open Create menu"}
      aria-haspopup="dialog"
      aria-expanded={isLauncherOpen}
      aria-controls={isLauncherOpen ? menuId : undefined}
      title={isLauncherOpen ? "Close Create menu" : "Create new"}
      className="v3-cta-primary size-[42px] shrink-0 rounded-full p-0 text-xs font-bold md:h-[41px] md:w-auto md:gap-[7px] md:rounded-[13px] md:px-[17px]"
    >
      <Plus
        data-expanded={isLauncherOpen ? "true" : "false"}
        className="ppc-trigger-plus size-[21px] md:size-4"
        aria-hidden
      />
      <span className="hidden md:inline">Create</span>
    </Button>
  )

  if (isCompactViewport) {
    return (
      <>
        {triggerButton}
        <Sheet
          open={isLauncherOpen}
          onOpenChange={(nextOpen) => {
            if (nextOpen) openLauncher()
            else closeLauncher()
          }}
        >
          <SheetContent
            id={menuId}
            side="bottom"
            showCloseButton={false}
            aria-labelledby={titleId}
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              requestAnimationFrame(() =>
                firstTileRef.current?.focus({ preventScroll: true }),
              )
            }}
            onCloseAutoFocus={(event) => {
              if (suppressLauncherCloseFocusRestoreRef.current) {
                event.preventDefault()
              }
            }}
            className="max-h-[86dvh] w-full !max-w-full gap-0 overflow-y-auto rounded-b-none rounded-t-[28px] border-x-0 border-b-0 border-t border-stroke-strong bg-surface-solid p-0 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl"
          >
            <SheetTitle className="sr-only">Create new</SheetTitle>
            <SheetDescription className="sr-only">
              Choose whether to record a transaction, create an account, plan a
              budget, or start a savings goal.
            </SheetDescription>
            <div
              className="mx-auto mb-1 mt-2.5 h-[5px] w-[37px] shrink-0 rounded-full bg-stroke-strong"
              aria-hidden
            />
            {menuHeader}
            {menuGrid}
            {menuFooter}
          </SheetContent>
        </Sheet>
      </>
    )
  }

  return (
    <>
      {isLauncherOpen ? (
        <div
          aria-hidden="true"
          className="ppc-backdrop-scrim fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] animate-in fade-in-0 duration-fast motion-reduce:animate-none"
          onClick={() => closeLauncher()}
        />
      ) : null}

      <Popover
        modal
        open={isLauncherOpen}
        onOpenChange={(nextOpen) => {
          if (nextOpen) openLauncher()
          else closeLauncher()
        }}
      >
        <PopoverTrigger asChild>{triggerButton}</PopoverTrigger>
        <PopoverContent
          id={menuId}
          align="end"
          sideOffset={10}
          collisionPadding={12}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            requestAnimationFrame(() =>
              firstTileRef.current?.focus({ preventScroll: true }),
            )
          }}
          onCloseAutoFocus={(event) => {
            if (suppressLauncherCloseFocusRestoreRef.current) {
              event.preventDefault()
            }
          }}
          className="w-[354px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[28px] border border-stroke-strong bg-surface-solid p-0 text-foreground shadow-2xl ring-0"
        >
          {menuHeader}
          {menuGrid}
          {menuFooter}
        </PopoverContent>
      </Popover>
    </>
  )
}
