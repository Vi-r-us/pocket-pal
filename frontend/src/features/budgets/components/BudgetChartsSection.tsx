import { CategoryBreakdownChartCard, type CategoryBreakdownDatum } from "@/components/charts"
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control"
import type {
  BudgetAnalyticsData,
  BudgetCategoryType,
  BudgetChartSortOption,
  BudgetInsightItem,
  BudgetPaceMode,
  BudgetVsActualDataPoint,
} from "../types"
import { formatProgressLabel, toCompactCurrency } from "../utils"
import { BudgetInsightsCard } from "./BudgetInsightsCard"
import { BudgetSpendingPaceCard } from "./BudgetSpendingPaceCard"
import { BudgetVsActualCard } from "./BudgetVsActualCard"

const ANALYTICS_TYPE_OPTIONS: ReadonlyArray<
  SegmentedControlOption<BudgetCategoryType>
> = [
  { value: "expense", label: "Expense", ariaLabel: "Expense budget analytics" },
  { value: "income", label: "Income", ariaLabel: "Income budget analytics" },
  { value: "savings", label: "Savings", ariaLabel: "Savings budget analytics" },
]

const ALLOCATION_HEADINGS: Record<BudgetCategoryType, { title: string; center: string }> = {
  expense: { title: "Budget allocation", center: "Expense plan" },
  income: { title: "Income target allocation", center: "Income plan" },
  savings: { title: "Savings target allocation", center: "Savings plan" },
}

type BudgetChartsSectionProps = {
  monthLabel: string
  currencyCode: string | null
  analyticsType: BudgetCategoryType
  onAnalyticsTypeChange: (value: BudgetCategoryType) => void
  paceMode: BudgetPaceMode
  onPaceModeChange: (value: BudgetPaceMode) => void
  chartSort: BudgetChartSortOption
  onChartSortChange: (value: BudgetChartSortOption) => void
  budgetVsActualRows: BudgetVsActualDataPoint[]
  budgetBreakdownData: CategoryBreakdownDatum[]
  budgetBreakdownPalette: string[]
  hasBudgetBreakdownRows: boolean
  analytics: BudgetAnalyticsData | undefined
  isAnalyticsLoading: boolean
  analyticsError: string
  onRetryAnalytics: () => void
  onSelectCategoryDetail: (categoryId: number) => void
  onFilterOthersCategories: () => void
  onSelectInsight: (insight: BudgetInsightItem) => void
}

export const BudgetChartsSection = ({
  monthLabel,
  currencyCode,
  analyticsType,
  onAnalyticsTypeChange,
  paceMode,
  onPaceModeChange,
  chartSort,
  onChartSortChange,
  budgetVsActualRows,
  budgetBreakdownData,
  budgetBreakdownPalette,
  hasBudgetBreakdownRows,
  analytics,
  isAnalyticsLoading,
  analyticsError,
  onRetryAnalytics,
  onSelectCategoryDetail,
  onFilterOthersCategories,
  onSelectInsight,
}: BudgetChartsSectionProps) => {
  const formatChartAmount = (value: string | number) =>
    currencyCode ? toCompactCurrency(value, currencyCode) : "—"

  const allocationCopy = ALLOCATION_HEADINGS[analyticsType]
  const breakdownFooterNote = hasBudgetBreakdownRows
    ? `Top five ${analyticsType} targets plus smaller categories · ${monthLabel}`
    : `No ${analyticsType} allocations set for ${monthLabel}`

  const handleBreakdownItemClick = (datum: CategoryBreakdownDatum) => {
    const othersKey = `${analyticsType}-others`
    if (datum.key === othersKey) {
      onFilterOthersCategories()
      return
    }
    const prefix = `${analyticsType}-`
    if (datum.key.startsWith(prefix)) {
      const id = Number(datum.key.slice(prefix.length))
      if (Number.isInteger(id) && id > 0) {
        onSelectCategoryDetail(id)
      }
    }
  }

  return (
    <section aria-label="Budget analytics" className="space-y-3.5">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold tracking-[-0.04em] text-foreground">
            Understand your plan
          </h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Budget use, pacing and category allocation.
          </p>
        </div>

        <SegmentedControl
          value={analyticsType}
          onValueChange={onAnalyticsTypeChange}
          options={ANALYTICS_TYPE_OPTIONS}
          ariaLabel="Analytics category type"
          className="grid w-full grid-cols-3 md:inline-flex md:w-max md:min-w-[230px]"
          itemClassName="flex-1 px-2 md:flex-none md:px-3.5"
        />
      </div>

      <div className="grid grid-cols-1 items-stretch gap-3.5 md:grid-cols-2 xl:grid-cols-[1.04fr_0.96fr]">
        <BudgetVsActualCard
          analyticsType={analyticsType}
          currencyCode={currencyCode}
          chartSort={chartSort}
          onChartSortChange={onChartSortChange}
          rows={budgetVsActualRows}
          onSelectCategory={onSelectCategoryDetail}
        />

        <BudgetSpendingPaceCard
          monthLabel={monthLabel}
          currencyCode={analytics?.currency_code ?? currencyCode}
          analyticsType={analyticsType}
          paceMode={paceMode}
          onPaceModeChange={onPaceModeChange}
          paceSeries={analytics?.pace?.[analyticsType] ?? null}
          monthStatus={analytics?.month_status ?? "current"}
          isLoading={isAnalyticsLoading}
          error={analyticsError}
          onRetry={onRetryAnalytics}
        />
      </div>

      <div className="grid grid-cols-1 items-stretch gap-3.5 md:grid-cols-2 xl:grid-cols-[0.96fr_1.04fr]">
        <CategoryBreakdownChartCard
          title={allocationCopy.title}
          description="Where your planned money is distributed"
          data={budgetBreakdownData}
          centerLabel={allocationCopy.center}
          palette={budgetBreakdownPalette}
          innerRadius={64}
          outerRadius={88}
          valueFormatter={(value) => formatChartAmount(value)}
          percentFormatter={(fraction) => formatProgressLabel(fraction * 100)}
          onCategoryClick={handleBreakdownItemClick}
          footerNote={
            currencyCode
              ? breakdownFooterNote
              : "Set a base currency or add budgets to see allocations."
          }
          emptyMessage={`No ${analyticsType} allocations yet for ${monthLabel}.`}
          className="v3-panel rounded-[20px] border-stroke shadow-none"
        />

        <BudgetInsightsCard
          monthLabel={monthLabel}
          currencyCode={analytics?.currency_code ?? currencyCode}
          insights={analytics?.insights ?? []}
          comparison={analytics?.comparison ?? null}
          isLoading={isAnalyticsLoading}
          error={analyticsError}
          onRetry={onRetryAnalytics}
          onSelectInsight={onSelectInsight}
        />
      </div>
    </section>
  )
}
