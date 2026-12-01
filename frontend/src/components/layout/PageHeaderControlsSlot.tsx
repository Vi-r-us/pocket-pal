import type { PageHeaderControlsConfig } from "@/contexts/PageHeaderControlsContext"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreHorizontal } from "lucide-react"

type PageHeaderControlsSlotProps = {
  controls: PageHeaderControlsConfig
}

export const PageHeaderControlsInline = ({
  controls,
}: PageHeaderControlsSlotProps) => {
  const overflowActions = controls.overflowActions ?? []

  return (
    <div className="hidden min-w-0 shrink-0 items-center gap-2 md:flex">
      {controls.toolbar}
      {overflowActions.map((action) => {
        const Icon = action.icon
        return (
          <Button
            key={action.id}
            type="button"
            variant="outline"
            size="sm"
            className="h-[39px] shrink-0 gap-1.5 rounded-[13px] border-stroke-strong bg-glass text-soft hover:bg-raised hover:text-foreground max-lg:size-[39px] max-lg:px-0"
            title={action.label}
            onClick={action.onSelect}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="hidden lg:inline">{action.label}</span>
            <span className="sr-only lg:hidden">{action.label}</span>
          </Button>
        )
      })}
    </div>
  )
}

export const PageHeaderControlsMobileToolbar = ({
  controls,
}: PageHeaderControlsSlotProps) => {
  const overflowActions = controls.overflowActions ?? []

  return (
    <div className="mt-[18px] flex items-center justify-between gap-2 md:hidden">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {controls.toolbar}
      </div>
      {overflowActions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="size-9 shrink-0 rounded-[12px] border-stroke-strong bg-glass text-soft hover:bg-raised hover:text-foreground"
              aria-label="More page actions"
            >
              <MoreHorizontal className="size-4" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {overflowActions.map((action) => {
              const Icon = action.icon
              return (
                <DropdownMenuItem key={action.id} onSelect={action.onSelect}>
                  <Icon className="size-4" aria-hidden />
                  {action.label}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )
}
