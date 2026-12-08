import type { GoalAnalyticsData, GoalListItem } from "@/types/goal"
import { GoalContributionsCard } from "./GoalContributionsCard"
import { GoalSavingsPaceCard } from "./GoalSavingsPaceCard"

type GoalsMomentumSectionProps = {
  goals: readonly GoalListItem[]
  focusGoalId: string | null
  onFocusGoalChange: (publicId: string) => void
  months: 6 | 12
  onMonthsChange: (months: 6 | 12) => void
  viewMode: "bars" | "mix"
  onViewModeChange: (mode: "bars" | "mix") => void
  reportingCurrency: string
  currencyOnly: boolean
  onCurrencyChange: (currency: string) => void
  onCurrencyOnlyToggle: (nextOnly: boolean) => void
  analytics: GoalAnalyticsData | undefined
  isLoading: boolean
  error: string
  onRetry: () => void
}

export const GoalsMomentumSection = ({
  goals,
  focusGoalId,
  onFocusGoalChange,
  months,
  onMonthsChange,
  viewMode,
  onViewModeChange,
  reportingCurrency,
  currencyOnly,
  onCurrencyChange,
  onCurrencyOnlyToggle,
  analytics,
  isLoading,
  error,
  onRetry,
}: GoalsMomentumSectionProps) => {
  return (
    <section
      id="goals-momentum"
      aria-labelledby="momentum-heading"
      className="space-y-3.5"
    >
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="momentum-heading"
            className="text-[18px] font-bold tracking-[-0.035em] text-foreground md:text-[19px]"
          >
            Understand your momentum
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Progress is easier to steer when historical pace and contribution
            mix stay grounded in posted savings.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GoalSavingsPaceCard
          goals={goals}
          selectedGoalId={focusGoalId ?? analytics?.focus_goal_id ?? null}
          onSelectGoalId={onFocusGoalChange}
          pace={analytics?.pace ?? null}
          isLoading={isLoading}
          error={error}
          onRetry={onRetry}
        />

        <GoalContributionsCard
          months={months}
          onMonthsChange={onMonthsChange}
          viewMode={viewMode}
          onViewModeChange={onViewModeChange}
          availableCurrencies={analytics?.available_currencies ?? []}
          reportingCurrency={reportingCurrency}
          currencyOnly={currencyOnly}
          onCurrencyChange={onCurrencyChange}
          onCurrencyOnlyToggle={onCurrencyOnlyToggle}
          contributions={analytics?.contributions ?? null}
          fundingMix={analytics?.funding_mix ?? null}
          isLoading={isLoading}
          error={error}
          onRetry={onRetry}
        />
      </div>
    </section>
  )
}
