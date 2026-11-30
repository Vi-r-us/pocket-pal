import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

type DataTableToolbarProps = {
  leftSlot?: ReactNode
  rightSlot?: ReactNode
  stackUntilXl?: boolean
  className?: string
}

export const DataTableToolbar = ({
  leftSlot,
  rightSlot,
  stackUntilXl = false,
  className,
}: DataTableToolbarProps) => {
  return (
    <div
      className={cn(
        "flex flex-col gap-3",
        stackUntilXl
          ? "xl:flex-row xl:items-center xl:justify-between"
          : "sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 flex-1">{leftSlot}</div>
      <div
        className={cn(
          "flex shrink-0 items-center justify-end gap-2",
          stackUntilXl && "w-full xl:w-auto",
        )}
      >
        {rightSlot}
      </div>
    </div>
  )
}
