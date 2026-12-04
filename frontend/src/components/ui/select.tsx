import * as React from "react"
import { Select as SelectPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { ChevronDownIcon, CheckIcon, ChevronUpIcon } from "lucide-react"

type SelectSurface = "default" | "v4"

const SelectSurfaceContext = React.createContext<SelectSurface>("default")

function Select({
  surface = "default",
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Root> & {
  surface?: SelectSurface
}) {
  return (
    <SelectSurfaceContext.Provider value={surface}>
      <SelectPrimitive.Root data-slot="select" {...props} />
    </SelectSurfaceContext.Provider>
  )
}

function SelectGroup({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Group>) {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn("scroll-my-1 p-1", className)}
      {...props}
    />
  )
}

function SelectValue({
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Value>) {
  return <SelectPrimitive.Value data-slot="select-value" {...props} />
}

function SelectTrigger({
  className,
  size = "default",
  surface,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Trigger> & {
  size?: "sm" | "default"
  surface?: SelectSurface
}) {
  const inheritedSurface = React.useContext(SelectSurfaceContext)
  const resolvedSurface = surface ?? inheritedSurface

  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      data-surface={resolvedSurface}
      className={cn(
        "flex w-fit items-center justify-between gap-1.5 border border-input bg-transparent text-sm whitespace-nowrap transition-[color,border-color,background-color,box-shadow] outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/30 data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        resolvedSurface === "v4"
          ? "h-11 w-full rounded-[14px] border-stroke-strong bg-background-alt px-3 text-xs font-semibold text-foreground hover:bg-raised data-[state=open]:border-v3-accent data-[state=open]:ring-2 data-[state=open]:ring-v3-accent/15 sm:h-10 sm:rounded-[12px] [&_svg:not([class*='size-'])]:size-3.5"
          : "rounded-lg py-2 pr-2 pl-2.5 data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),10px)] dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDownIcon className="pointer-events-none size-3.5 text-muted-foreground" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  position,
  align,
  sideOffset,
  collisionPadding,
  surface,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Content> & {
  surface?: SelectSurface
}) {
  const inheritedSurface = React.useContext(SelectSurfaceContext)
  const resolvedSurface = surface ?? inheritedSurface
  const resolvedPosition = position ?? (resolvedSurface === "v4" ? "popper" : "item-aligned")
  const resolvedAlign = align ?? (resolvedSurface === "v4" ? "start" : "center")
  const resolvedSideOffset = sideOffset ?? (resolvedSurface === "v4" ? 6 : undefined)
  const resolvedCollisionPadding =
    collisionPadding ?? (resolvedSurface === "v4" ? 12 : undefined)

  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        data-slot="select-content"
        data-align-trigger={resolvedPosition === "item-aligned"}
        data-surface={resolvedSurface}
        className={cn(
          "pointer-events-auto relative z-[60] max-h-[var(--radix-select-content-available-height)] origin-[var(--radix-select-content-transform-origin)] overflow-x-hidden overflow-y-auto text-popover-foreground data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:duration-standard data-[state=open]:ease-enter data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=closed]:duration-fast data-[state=closed]:ease-exit",
          resolvedSurface === "v4"
            ? "v4-control-panel min-w-[min(230px,calc(100vw-22px))] w-[var(--radix-select-trigger-width)] max-w-[calc(100vw-22px)] rounded-[18px] bg-transparent p-1.5 text-foreground"
            : "min-w-36 rounded-lg bg-popover shadow-md ring-1 ring-foreground/10",
          resolvedPosition === "popper" &&
            resolvedSurface !== "v4" &&
            "data-[side=bottom]:translate-y-1 data-[side=left]:-translate-x-1 data-[side=right]:translate-x-1 data-[side=top]:-translate-y-1",
          className
        )}
        position={resolvedPosition}
        align={resolvedAlign}
        sideOffset={resolvedSideOffset}
        collisionPadding={resolvedCollisionPadding}
        {...props}
      >
        <SelectScrollUpButton />
        <SelectPrimitive.Viewport
          data-position={resolvedPosition}
          className={cn(
            resolvedSurface === "v4"
              ? "max-h-[260px] w-full min-w-[var(--radix-select-trigger-width)] scroll-my-1 space-y-0.5 p-0.5"
              : resolvedPosition === "popper" &&
                  "w-full min-w-[var(--radix-select-trigger-width)] p-1",
          )}
        >
          {children}
        </SelectPrimitive.Viewport>
        <SelectScrollDownButton />
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Label>) {
  const inheritedSurface = React.useContext(SelectSurfaceContext)
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      className={cn(
        inheritedSurface === "v4"
          ? "px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground"
          : "px-1.5 py-1 text-xs text-muted-foreground",
        className
      )}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  const inheritedSurface = React.useContext(SelectSurfaceContext)
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "relative flex w-full cursor-pointer items-center gap-2 outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        inheritedSurface === "v4"
          ? "min-h-[42px] rounded-[12px] border border-transparent py-2 pr-9 pl-3 text-xs font-semibold text-soft transition-colors focus:bg-raised focus:text-foreground data-[state=checked]:border-stroke-strong data-[state=checked]:bg-chip data-[state=checked]:font-bold data-[state=checked]:text-foreground"
          : "rounded-md py-1 pr-8 pl-1.5 text-sm focus:bg-accent focus:text-accent-foreground",
        className
      )}
      {...props}
    >
      <span className="pointer-events-none absolute right-2.5 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon
            className={cn(
              "pointer-events-none size-4",
              inheritedSurface === "v4" && "text-v3-accent",
            )}
          />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.Separator>) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

function SelectScrollUpButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpButton>) {
  return (
    <SelectPrimitive.ScrollUpButton
      data-slot="select-scroll-up-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronUpIcon
      />
    </SelectPrimitive.ScrollUpButton>
  )
}

function SelectScrollDownButton({
  className,
  ...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownButton>) {
  return (
    <SelectPrimitive.ScrollDownButton
      data-slot="select-scroll-down-button"
      className={cn(
        "z-10 flex cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      <ChevronDownIcon
      />
    </SelectPrimitive.ScrollDownButton>
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectScrollDownButton,
  SelectScrollUpButton,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
