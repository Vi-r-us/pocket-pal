import { useCallback, useMemo, useState } from "react"
import { Calendar, Eye, EyeOff, RefreshCw } from "lucide-react"
import { MonthPickerField } from "@/components/MonthPickerField"
import { GridItem } from "@/components/layout/GridItem"
import { Button } from "@/components/ui/button"
import { usePageHeaderControls } from "@/contexts/PageHeaderControlsContext"
import { useCreateContextDefaults } from "@/features/create"
import {
  AttentionPanelCard,
  BudgetHealthCard,
  CreditCardReminderBanner,
  DashboardKpiGrid,
  DashboardPrimaryChartCard,
  FinancialPositionHeroCard,
  FutureFeatureStrip,
  GoalsOverviewCard,
  RecentActivityCard,
  SpendingBreakdownCard,
  useDashboardData,
} from "@/features/dashboard"
import {
  getCurrentYyyyMm,
  inputValueToYyyyMm,
  yyyyMmToInputValue,
} from "@/lib/month"
import { cn } from "@/lib/utils"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type { DashboardCashFlowRange } from "@/types/dashboard"

export const DashboardPage = () => {
  const [selectedYyyyMm, setSelectedYyyyMm] = useState<number>(() =>
    getCurrentYyyyMm(),
  )
  const [cashFlowMonths, setCashFlowMonths] =
    useState<DashboardCashFlowRange>(6)

  const hideAccountBalances = usePrefsStore(
    (state) => state.hideAccountBalances,
  )
  const toggleHideAccountBalances = usePrefsStore(
    (state) => state.toggleHideAccountBalances,
  )

  const dashboard = useDashboardData({
    selectedYyyyMm,
    cashFlowMonths,
    recentLimit: 5,
  })

  useCreateContextDefaults({
    initialBudgetYyyyMm: selectedYyyyMm,
    preferredCurrencyCode: dashboard.currencyScope.scopedCurrencyCode,
  })

  const selectedMonthInput = useMemo(
    () => yyyyMmToInputValue(selectedYyyyMm),
    [selectedYyyyMm],
  )

  const handleMonthChange = useCallback((nextValue: string) => {
    const parsed = inputValueToYyyyMm(nextValue)
    if (parsed !== null) {
      setSelectedYyyyMm(parsed)
    }
  }, [])

  const { refetchAll } = dashboard
  const handleRefreshAll = useCallback(() => {
    void refetchAll()
  }, [refetchAll])

  const headerControls = useMemo(
    () => ({
      toolbar: (
        <div className="flex flex-wrap items-center gap-2">
          <MonthPickerField
            id="dashboard-month-picker"
            value={selectedMonthInput}
            onChange={handleMonthChange}
            leadingIcon={
              <Calendar
                className="size-3.5 shrink-0 text-muted-foreground"
                aria-hidden
              />
            }
            className="w-auto min-w-[144px]"
            triggerClassName="h-9 rounded-[12px] md:h-[39px] md:rounded-[13px]"
            aria-label="Select reporting month"
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={hideAccountBalances}
            aria-label={
              hideAccountBalances
                ? "Show account balances"
                : "Hide account balances"
            }
            title={
              hideAccountBalances
                ? "Show account balances"
                : "Hide account balances"
            }
            onClick={toggleHideAccountBalances}
            className={cn(
              "h-9 gap-1.5 rounded-[12px] border-stroke-strong bg-glass px-3 text-xs font-semibold text-soft hover:bg-raised hover:text-foreground md:h-[39px] md:rounded-[13px]",
              hideAccountBalances && "v4-filter-btn-active",
            )}
          >
            {hideAccountBalances ? (
              <EyeOff className="size-4 shrink-0" aria-hidden />
            ) : (
              <Eye className="size-4 shrink-0" aria-hidden />
            )}
            <span className="hidden min-[380px]:inline">
              {hideAccountBalances ? "Show balances" : "Hide balances"}
            </span>
          </Button>
        </div>
      ),
      overflowActions: [
        {
          id: "refresh-dashboard",
          label: "Refresh overview",
          icon: RefreshCw,
          onSelect: handleRefreshAll,
        },
      ],
    }),
    [
      handleMonthChange,
      handleRefreshAll,
      hideAccountBalances,
      selectedMonthInput,
      toggleHideAccountBalances,
    ],
  )

  usePageHeaderControls(headerControls)

  const isAttentionLoading =
    dashboard.position.status === "loading" ||
    dashboard.activity.status === "loading" ||
    dashboard.budgetHealth.status === "loading" ||
    dashboard.creditObligations.status === "loading" ||
    dashboard.goalsOverview.status === "loading"

  const shouldRenderCreditReminder =
    dashboard.creditObligations.status !== "empty"

  return (
    <>
      <GridItem span={12}>
        <FinancialPositionHeroCard
          position={dashboard.position}
          positionHeroTrend={dashboard.positionHeroTrend}
          balanceHistory={dashboard.balanceHistory}
          privacyMaskActive={dashboard.privacyMaskActive}
        />
      </GridItem>

      <GridItem span={12}>
        <DashboardKpiGrid
          activity={dashboard.activity}
          privacyMaskActive={dashboard.privacyMaskActive}
        />
      </GridItem>

      {shouldRenderCreditReminder ? (
        <GridItem span={12}>
          <CreditCardReminderBanner
            creditObligations={dashboard.creditObligations}
            privacyMaskActive={dashboard.privacyMaskActive}
          />
        </GridItem>
      ) : null}

      <GridItem span={12}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <DashboardPrimaryChartCard
            className="lg:col-span-8"
            cashFlow={dashboard.cashFlow}
            balanceHistory={dashboard.balanceHistory}
            range={cashFlowMonths}
            onChangeRange={setCashFlowMonths}
            privacyMaskActive={dashboard.privacyMaskActive}
            onRevealBalances={toggleHideAccountBalances}
          />

          <AttentionPanelCard
            className="order-first lg:order-none lg:col-span-4"
            signals={dashboard.attentionSignals}
            isLoading={isAttentionLoading}
          />
        </div>
      </GridItem>

      <GridItem span={12}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <SpendingBreakdownCard
            expenseBreakdown={dashboard.expenseBreakdown}
            selectedYyyyMm={selectedYyyyMm}
            privacyMaskActive={dashboard.privacyMaskActive}
          />

          <BudgetHealthCard
            budgetHealth={dashboard.budgetHealth}
            selectedYyyyMm={selectedYyyyMm}
            privacyMaskActive={dashboard.privacyMaskActive}
          />
        </div>
      </GridItem>

      <GridItem span={12}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <RecentActivityCard
            className="lg:col-span-7"
            recentActivity={dashboard.recentActivity}
            selectedYyyyMm={selectedYyyyMm}
            privacyMaskActive={dashboard.privacyMaskActive}
          />

          <GoalsOverviewCard
            className="lg:col-span-5"
            goalsOverview={dashboard.goalsOverview}
            privacyMaskActive={dashboard.privacyMaskActive}
          />
        </div>
      </GridItem>

      <GridItem span={12}>
        <FutureFeatureStrip />
      </GridItem>
    </>
  )
}
