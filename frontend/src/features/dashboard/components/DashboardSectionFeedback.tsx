import { Link } from "react-router-dom"
import { AlertCircle, ArrowUpRight, RotateCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type DashboardSectionErrorCardProps = {
  title: string
  message: string
  onRetry: () => void
  actionLabel?: string
  actionTo?: string
  className?: string
}

export function DashboardSectionErrorCard({
  title,
  message,
  onRetry,
  actionLabel,
  actionTo,
  className,
}: DashboardSectionErrorCardProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col justify-between gap-3 rounded-2xl border border-[var(--trend-negative)]/30 bg-[color-mix(in_srgb,var(--trend-negative)_7%,var(--surface))] p-4 text-sm",
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 size-4 shrink-0 text-[var(--trend-negative)]"
          aria-hidden
        />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-foreground">{title}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {message}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetry}
          className="h-8 gap-1.5 rounded-lg border-stroke-strong bg-glass px-3 text-xs font-semibold hover:bg-raised"
        >
          <RotateCw className="size-3.5" aria-hidden />
          Retry
        </Button>
        {actionLabel && actionTo ? (
          <Button
            asChild
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <Link to={actionTo}>
              {actionLabel}
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
