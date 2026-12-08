import { createElement } from "react"
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Calendar,
  MoreHorizontal,
  Pencil,
  PlusCircle,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { formatMinorCurrency } from "@/features/transactions/utils/presentation"
import { getGoalVisualTone, resolveGoalIcon } from "@/lib/goalIcons"
import { cn } from "@/lib/utils"
import type { GoalListItem } from "@/types/goal"
import {
  formatGoalDateLabel,
  formatGoalPercent,
  getGoalFundabilityState,
  getGoalHealthBadgeLabel,
  getGoalProgressBarWidth,
  GOAL_PRIORITY_LABELS,
} from "../utils/goalsPresentation"

type GoalCardProps = {
  goal: GoalListItem
  onInspect: (goal: GoalListItem) => void
  onEdit: (goal: GoalListItem) => void
  onAddSavings: (goal: GoalListItem) => void
  onArchiveOrRestore: (goal: GoalListItem) => void
  onNavigateTransactions?: (url: string) => void
  transactionsUrl: string | null
}

const PRIORITY_BADGE_CLASSES = {
  high: "border-[color-mix(in_srgb,var(--type-expense)_34%,transparent)] bg-[color-mix(in_srgb,var(--type-expense)_11%,transparent)] text-type-expense",
  medium: "border-stroke-strong bg-chip text-soft",
  low: "border-stroke bg-chip text-muted-foreground",
} as const

export const GoalCard = ({
  goal,
  onInspect,
  onEdit,
  onAddSavings,
  onArchiveOrRestore,
  onNavigateTransactions,
  transactionsUrl,
}: GoalCardProps) => {
  const tone = getGoalVisualTone(goal.health_status, goal.is_overdue)
  const barWidth = getGoalProgressBarWidth(goal.completion_percent)
  const fundability = getGoalFundabilityState(goal)
  const healthLabel = getGoalHealthBadgeLabel(goal)
  const isArchived = goal.status === "archived"

  const monthlySummary =
    goal.required_monthly_minor != null && !goal.is_completed && !isArchived
      ? `Need ${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo`
      : goal.monthly_plan_minor != null && goal.monthly_plan_minor > 0 && !isArchived
        ? `Plan ${formatMinorCurrency(goal.monthly_plan_minor, goal.target_currency)}/mo`
        : null

  return (
    <article
      className={cn(
        "flex flex-col justify-between rounded-[20px] border border-stroke bg-card p-4 shadow-sm transition-[border-color,transform] duration-fast ease-standard hover:border-stroke-strong md:p-[18px]",
        isArchived && "opacity-85",
      )}
    >
      <div>
        <div className="flex items-start justify-between gap-2.5">
          <button
            type="button"
            onClick={() => onInspect(goal)}
            className="group flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-[13px] border transition-transform duration-fast group-hover:scale-[1.03]",
                  tone.bubbleClassName,
                )}
              >
                {createElement(
                  resolveGoalIcon(goal.icon_key, goal.category?.icon_key),
                  { className: "size-[18px]", "aria-hidden": true },
                )}
              </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="truncate text-[15px] font-bold tracking-[-0.02em] text-foreground group-hover:text-v3-accent">
                  {goal.name}
                </h3>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="truncate">
                  {goal.category?.name ?? "Uncategorized goal"}
                </span>
                <span aria-hidden>·</span>
                <span className="font-semibold uppercase text-soft">
                  {goal.target_currency}
                </span>
              </div>
            </div>
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`More actions for ${goal.name}`}
                className="size-8 shrink-0 rounded-[10px] text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => onInspect(goal)}>
                Inspect details
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onEdit(goal)}>
                <Pencil className="mr-2 size-3.5" aria-hidden />
                Edit goal
              </DropdownMenuItem>
              {!isArchived ? (
                <DropdownMenuItem
                  disabled={!fundability.canFund}
                  onSelect={() => {
                    if (fundability.canFund) onAddSavings(goal)
                  }}
                >
                  <PlusCircle className="mr-2 size-3.5" aria-hidden />
                  Add savings
                </DropdownMenuItem>
              ) : null}
              {transactionsUrl && onNavigateTransactions ? (
                <DropdownMenuItem
                  onSelect={() => onNavigateTransactions(transactionsUrl)}
                >
                  <ArrowUpRight className="mr-2 size-3.5" aria-hidden />
                  View in Transactions
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => onArchiveOrRestore(goal)}>
                {isArchived ? (
                  <>
                    <ArchiveRestore className="mr-2 size-3.5" aria-hidden />
                    Restore goal
                  </>
                ) : (
                  <>
                    <Archive className="mr-2 size-3.5" aria-hidden />
                    Archive goal
                  </>
                )}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Badge
            variant="outline"
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-bold",
              tone.badgeClassName,
            )}
          >
            {healthLabel}
          </Badge>
          <Badge
            variant="outline"
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-semibold",
              PRIORITY_BADGE_CLASSES[goal.priority],
            )}
          >
            {GOAL_PRIORITY_LABELS[goal.priority]} priority
          </Badge>
          <span className="inline-flex items-center gap-1 rounded-full border border-stroke bg-chip px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
            <Calendar className="size-2.5 shrink-0" aria-hidden />
            {goal.end_date
              ? formatGoalDateLabel(goal.end_date)
              : "Flexible target"}
          </span>
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[19px] font-bold tracking-[-0.03em] text-foreground tabular-nums">
                {formatMinorCurrency(goal.progress_minor, goal.target_currency)}
              </p>
              <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                of {formatMinorCurrency(goal.target_amount_minor, goal.target_currency)}
              </p>
            </div>
            <span className="shrink-0 text-sm font-bold text-foreground tabular-nums">
              {formatGoalPercent(goal.completion_percent)}
            </span>
          </div>

          <div
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--stroke-strong)_55%,transparent)]"
            role="progressbar"
            aria-label={`${goal.name} completion`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(barWidth)}
          >
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-medium ease-standard",
                tone.progressFillClassName,
              )}
              style={{ width: `${barWidth}%` }}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
            <span>
              {goal.is_completed
                ? "Target reached"
                : `${formatMinorCurrency(goal.remaining_minor, goal.target_currency)} remaining`}
            </span>
            {monthlySummary ? (
              <span className="font-semibold text-soft">{monthlySummary}</span>
            ) : null}
          </div>
        </div>

        {goal.attribution_warning ? (
          <div className="mt-3 flex items-start gap-2 rounded-[12px] border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-warning-wash px-2.5 py-2 text-[11px] leading-snug text-warning">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{goal.attribution_warning.message}</span>
          </div>
        ) : goal.category?.is_active === false ? (
          <div className="mt-3 flex items-start gap-2 rounded-[12px] border border-stroke bg-chip px-2.5 py-2 text-[11px] leading-snug text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
            <span>
              Linked savings category is deactivated; reactivate it in Settings
              before adding savings.
            </span>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stroke pt-3">
        {isArchived ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onArchiveOrRestore(goal)}
            className="h-9 flex-1 rounded-[11px] border-stroke-strong bg-chip text-xs font-semibold text-foreground hover:bg-hover"
          >
            <ArchiveRestore className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
            Restore
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!fundability.canFund}
            title={fundability.reason ?? `Add savings to ${goal.name}`}
            onClick={() => onAddSavings(goal)}
            className="h-9 flex-1 rounded-[11px] border-stroke-strong bg-chip text-xs font-semibold text-foreground hover:bg-hover disabled:cursor-not-allowed disabled:opacity-55"
          >
            <PlusCircle className="mr-1.5 size-3.5 text-v3-accent" aria-hidden />
            Add savings
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onInspect(goal)}
          className="h-9 rounded-[11px] px-3 text-xs font-semibold text-soft hover:bg-hover hover:text-foreground"
        >
          Details
        </Button>
      </div>
    </article>
  )
}
