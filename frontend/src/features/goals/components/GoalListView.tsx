import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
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

type GoalListViewProps = {
  goals: readonly GoalListItem[]
  onInspect: (goal: GoalListItem) => void
  onEdit: (goal: GoalListItem) => void
  onAddSavings: (goal: GoalListItem) => void
  onArchiveOrRestore: (goal: GoalListItem) => void
}

export const GoalListView = ({
  goals,
  onInspect,
  onEdit,
  onAddSavings,
  onArchiveOrRestore,
}: GoalListViewProps) => {
  return (
    <div className="space-y-3">
      {/* Compact stacked rows on phones (< 768px) to guarantee zero horizontal overflow */}
      <div className="space-y-2.5 md:hidden">
        {goals.map((goal) => {
          const IconComponent = resolveGoalIcon(goal.icon_key, goal.category?.icon_key)
          const tone = getGoalVisualTone(goal.health_status, goal.is_overdue)
          const fundability = getGoalFundabilityState(goal)
          const healthLabel = getGoalHealthBadgeLabel(goal)
          const barWidth = getGoalProgressBarWidth(goal.completion_percent)
          const isArchived = goal.status === "archived"

          return (
            <div
              key={goal.public_id}
              className="rounded-[17px] border border-stroke bg-card p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onInspect(goal)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-[11px] border",
                      tone.bubbleClassName,
                    )}
                  >
                    <IconComponent className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-bold text-foreground">
                        {goal.name}
                      </span>
                      {goal.attribution_warning ? (
                        <AlertTriangle
                          className="size-3.5 shrink-0 text-warning"
                          aria-label="Attribution warning"
                        />
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {GOAL_PRIORITY_LABELS[goal.priority]} ·{" "}
                      {goal.end_date
                        ? formatGoalDateLabel(goal.end_date)
                        : "Flexible"}
                    </p>
                  </div>
                </button>

                <Badge
                  variant="outline"
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                    tone.badgeClassName,
                  )}
                >
                  {healthLabel}
                </Badge>
              </div>

              <div className="mt-3 flex items-baseline justify-between gap-2 text-xs tabular-nums">
                <span className="font-bold text-foreground">
                  {formatMinorCurrency(goal.progress_minor, goal.target_currency)}{" "}
                  <span className="font-normal text-muted-foreground">
                    / {formatMinorCurrency(goal.target_amount_minor, goal.target_currency)}
                  </span>
                </span>
                <span className="font-semibold text-soft">
                  {formatGoalPercent(goal.completion_percent)}
                </span>
              </div>

              <div
                className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--stroke-strong)_55%,transparent)]"
                role="progressbar"
                aria-label={`${goal.name} completion`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(barWidth)}
              >
                <div
                  className={cn("h-full rounded-full", tone.progressFillClassName)}
                  style={{ width: `${barWidth}%` }}
                />
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                {isArchived ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onArchiveOrRestore(goal)}
                    className="h-9 flex-1 rounded-[10px] text-xs font-semibold"
                  >
                    <ArchiveRestore className="mr-1.5 size-3.5" aria-hidden />
                    Restore
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!fundability.canFund}
                    title={fundability.reason ?? undefined}
                    onClick={() => onAddSavings(goal)}
                    className="h-9 flex-1 rounded-[10px] text-xs font-semibold"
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
                  className="h-9 rounded-[10px] px-3 text-xs font-semibold"
                >
                  Details
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      {/* Tablet & Desktop structured list table (>= 768px) */}
      <div className="hidden overflow-hidden rounded-[18px] border border-stroke bg-card md:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-stroke bg-[color-mix(in_srgb,var(--chip)_75%,transparent)] text-[10px] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                <th scope="col" className="px-4 py-3">
                  Goal
                </th>
                <th scope="col" className="px-3 py-3">
                  Status
                </th>
                <th scope="col" className="hidden px-3 py-3 lg:table-cell">
                  Priority
                </th>
                <th scope="col" className="px-3 py-3">
                  Target date
                </th>
                <th scope="col" className="px-3 py-3">
                  Progress
                </th>
                <th scope="col" className="hidden px-3 py-3 xl:table-cell">
                  Monthly need
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {goals.map((goal) => {
                const IconComponent = resolveGoalIcon(
                  goal.icon_key,
                  goal.category?.icon_key,
                )
                const tone = getGoalVisualTone(goal.health_status, goal.is_overdue)
                const barWidth = getGoalProgressBarWidth(goal.completion_percent)
                const fundability = getGoalFundabilityState(goal)
                const healthLabel = getGoalHealthBadgeLabel(goal)
                const isArchived = goal.status === "archived"

                return (
                  <tr
                    key={goal.public_id}
                    className="border-b border-stroke last:border-b-0 transition-colors hover:bg-hover/60"
                  >
                    <td className="px-4 py-3.5 align-middle">
                      <button
                        type="button"
                        onClick={() => onInspect(goal)}
                        className="flex min-w-0 max-w-[260px] cursor-pointer items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-[10px] border",
                            tone.bubbleClassName,
                          )}
                        >
                          <IconComponent className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5 font-bold text-foreground">
                            <span className="truncate">{goal.name}</span>
                            {goal.attribution_warning ? (
                              <AlertTriangle
                                className="size-3.5 shrink-0 text-warning"
                                aria-label="Attribution warning"
                              />
                            ) : null}
                          </span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {goal.category?.name ?? "Uncategorized"} ·{" "}
                            {goal.target_currency}
                          </span>
                        </span>
                      </button>
                    </td>

                    <td className="px-3 py-3.5 align-middle">
                      <Badge
                        variant="outline"
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap",
                          tone.badgeClassName,
                        )}
                      >
                        {healthLabel}
                      </Badge>
                    </td>

                    <td className="hidden px-3 py-3.5 align-middle font-semibold text-soft lg:table-cell">
                      {GOAL_PRIORITY_LABELS[goal.priority]}
                    </td>

                    <td className="px-3 py-3.5 align-middle whitespace-nowrap text-muted-foreground">
                      {goal.end_date
                        ? formatGoalDateLabel(goal.end_date)
                        : "Flexible"}
                    </td>

                    <td className="min-w-[180px] px-3 py-3.5 align-middle tabular-nums">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-bold text-foreground">
                          {formatMinorCurrency(goal.progress_minor, goal.target_currency)}
                        </span>
                        <span className="text-[11px] font-semibold text-soft">
                          {formatGoalPercent(goal.completion_percent)}
                        </span>
                      </div>
                      <div
                        className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--stroke-strong)_55%,transparent)]"
                        role="progressbar"
                        aria-label={`${goal.name} completion`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(barWidth)}
                      >
                        <div
                          className={cn("h-full rounded-full", tone.progressFillClassName)}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="mt-1 block text-[10px] text-muted-foreground">
                        Target:{" "}
                        {formatMinorCurrency(
                          goal.target_amount_minor,
                          goal.target_currency,
                        )}
                        {!goal.is_completed
                          ? ` · ${formatMinorCurrency(goal.remaining_minor, goal.target_currency)} left`
                          : ""}
                      </span>
                    </td>

                    <td className="hidden px-3 py-3.5 align-middle whitespace-nowrap tabular-nums text-soft xl:table-cell">
                      {goal.required_monthly_minor != null &&
                      !goal.is_completed &&
                      !isArchived
                        ? `${formatMinorCurrency(goal.required_monthly_minor, goal.target_currency)}/mo`
                        : goal.monthly_plan_minor != null &&
                            goal.monthly_plan_minor > 0 &&
                            !isArchived
                          ? `${formatMinorCurrency(goal.monthly_plan_minor, goal.target_currency)}/mo plan`
                          : "—"}
                    </td>

                    <td className="px-4 py-3.5 align-middle text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isArchived ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onArchiveOrRestore(goal)}
                            className="h-8 rounded-[10px] px-2.5 text-[11px] font-semibold"
                          >
                            Restore
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!fundability.canFund}
                            title={fundability.reason ?? undefined}
                            onClick={() => onAddSavings(goal)}
                            className="h-8 rounded-[10px] px-2.5 text-[11px] font-semibold"
                          >
                            Add savings
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`More actions for ${goal.name}`}
                              className="size-8 rounded-[10px] text-muted-foreground hover:bg-hover hover:text-foreground"
                            >
                              <MoreHorizontal className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem onSelect={() => onInspect(goal)}>
                              Inspect details
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => onEdit(goal)}>
                              <Pencil className="mr-2 size-3.5" aria-hidden />
                              Edit goal
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => onArchiveOrRestore(goal)}
                            >
                              {isArchived ? (
                                <>
                                  <ArchiveRestore
                                    className="mr-2 size-3.5"
                                    aria-hidden
                                  />
                                  Restore
                                </>
                              ) : (
                                <>
                                  <Archive className="mr-2 size-3.5" aria-hidden />
                                  Archive
                                </>
                              )}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
