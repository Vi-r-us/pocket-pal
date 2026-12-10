import { useId } from "react"
import { Link } from "react-router-dom"
import {
  ArrowUpRight,
  EyeOff,
  Info,
  Minus,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import { formatNetCashFlowCurrency } from "@/features/transactions/utils/presentation"
import { cn } from "@/lib/utils"
import type {
  DashboardBalanceHistorySummary,
  DashboardFinancialPositionSummary,
  DashboardPositionHeroTrend,
  DashboardSectionState,
} from "@/types/dashboard"
import { formatDashboardAmountOrMask } from "../utils/dashboardDerivers"
import {
  buildSeriesSparklinePaths,
  formatIsoCalendarDate,
  formatSignedPercentText,
} from "../utils/dashboardPresentation"
import { DashboardSectionErrorCard } from "./DashboardSectionFeedback"

type FinancialPositionHeroCardProps = {
  position: DashboardSectionState<DashboardFinancialPositionSummary>
  positionHeroTrend: DashboardPositionHeroTrend | null
  balanceHistory: DashboardSectionState<DashboardBalanceHistorySummary>
  privacyMaskActive: boolean
}

const getUnavailableTrendNote = (
  balanceHistory: DashboardSectionState<DashboardBalanceHistorySummary>,
): string => {
  if (balanceHistory.status === "loading") {
    return "Checking verified historical trend…"
  }
  const historyStatus = balanceHistory.data?.historyStatus
  if (historyStatus === "partial_drift") {
    return "Prior month comparison paused until account history reconciles."
  }
  if (historyStatus === "flat_opening_only") {
    return "Trend appears after transaction history spans multiple days."
  }
  return "Point-in-time balance from active included accounts."
}

export function FinancialPositionHeroCard({
  position,
  positionHeroTrend,
  balanceHistory,
  privacyMaskActive,
}: FinancialPositionHeroCardProps) {
  const gradientId = useId().replace(/:/g, "_")

  if (position.status === "loading") {
    return (
      <section
        aria-label="Tracked financial position"
        aria-busy="true"
        className="v3-stat-card v3-hero-card p-5 sm:p-6"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <Skeleton className="h-4 w-44 rounded-md" />
            <Skeleton className="h-10 w-56 rounded-lg" />
            <Skeleton className="h-5 w-48 rounded-full" />
          </div>
          <Skeleton className="h-14 w-40 rounded-xl" />
        </div>
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-stroke pt-4 min-[420px]:grid-cols-3">
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
          <Skeleton className="h-12 rounded-xl" />
        </div>
      </section>
    )
  }

  if (position.status === "error") {
    return (
      <section
        aria-label="Tracked financial position"
        className="v3-stat-card v3-hero-card p-5 sm:p-6"
      >
        <DashboardSectionErrorCard
          title="Could not load tracked financial position"
          message={
            position.error ||
            "Account balances could not be retrieved right now."
          }
          onRetry={position.refetch}
          actionLabel="Open accounts"
          actionTo="/accounts"
          className="border-0 bg-transparent p-0"
        />
      </section>
    )
  }

  const data = position.data

  if (!data || position.status === "empty") {
    const hasHiddenOrInactiveAccounts =
      Boolean(data) &&
      (data!.excludedFromNetWorthCount > 0 || data!.inactiveAccountsCount > 0)

    return (
      <section
        aria-label="Tracked financial position"
        className="v3-stat-card v3-hero-card p-5 sm:p-6"
      >
        <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Tracked Financial Position
            </p>
            <h2 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {hasHiddenOrInactiveAccounts
                ? "No accounts currently included in net worth"
                : "Start tracking your accounts"}
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {hasHiddenOrInactiveAccounts
                ? `You have ${data?.excludedFromNetWorthCount ?? 0} excluded and ${data?.inactiveAccountsCount ?? 0} inactive account(s). Mark active accounts to include them in tracked financial position.`
                : "Add a bank, cash, savings, or credit-card account to see your tracked assets, card debt, and liquid cash."}
            </p>
          </div>
          <Button
            asChild
            type="button"
            className="v3-cta-primary h-10 shrink-0 rounded-xl px-4 text-xs font-bold sm:text-sm"
          >
            <Link to="/accounts">
              {hasHiddenOrInactiveAccounts ? "Manage accounts" : "Add account"}
              <ArrowUpRight className="ml-1.5 size-4" aria-hidden />
            </Link>
          </Button>
        </div>
      </section>
    )
  }

  const sparkline =
    !privacyMaskActive && positionHeroTrend
      ? buildSeriesSparklinePaths(positionHeroTrend.sparklinePoints, 168, 52, 4)
      : null

  const formattedHeadline = formatDashboardAmountOrMask(
    data.trackedNetPositionMinor,
    data.scopedCurrencyCode,
    privacyMaskActive,
  )

  const formattedDelta =
    !privacyMaskActive && positionHeroTrend
      ? formatNetCashFlowCurrency(
          positionHeroTrend.deltaMinor,
          data.scopedCurrencyCode,
        )
      : BALANCE_PRIVACY_MASK

  const formattedPercent = positionHeroTrend
    ? formatSignedPercentText(
        positionHeroTrend.percentChange,
        positionHeroTrend.direction,
        privacyMaskActive,
      )
    : null

  const heroAriaLabel = privacyMaskActive
    ? "Tracked financial position is hidden while balance privacy mode is active."
    : `Tracked financial position ${formattedHeadline} in ${data.scopedCurrencyCode} as of ${formatIsoCalendarDate(data.asOfDate)}`

  return (
    <section
      aria-label={heroAriaLabel}
      className="v3-stat-card v3-hero-card p-5 sm:p-6"
    >
      <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Tracked Financial Position
            </span>

            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="How Tracked Financial Position is calculated"
                  className="inline-flex size-6 items-center justify-center rounded-full border border-stroke bg-glass text-muted-foreground transition-colors hover:bg-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Info className="size-3.5" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                collisionPadding={12}
                className="v3-period-popover w-80 max-w-[calc(100vw-2rem)] space-y-2.5 p-3.5 text-xs leading-relaxed"
              >
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <ShieldCheck className="size-4 text-[var(--v3-accent)]" aria-hidden />
                  <span>About this figure</span>
                </div>
                <p className="text-muted-foreground">
                  Equals tracked active assets minus active credit-card debt
                  across accounts marked{" "}
                  <span className="font-medium text-foreground">
                    Include in net worth
                  </span>{" "}
                  in{" "}
                  <span className="font-medium text-foreground">
                    {data.scopedCurrencyCode}
                  </span>
                  , as of{" "}
                  <span className="font-medium text-foreground">
                    {formatIsoCalendarDate(data.asOfDate)}
                  </span>
                  .
                </p>
                <p className="text-muted-foreground">
                  This reflects tracked PocketPal accounts rather than complete
                  personal net worth (external investments, property, or
                  excluded/inactive accounts are omitted:{" "}
                  {data.excludedFromNetWorthCount} excluded,{" "}
                  {data.inactiveAccountsCount} inactive).
                </p>
                {data.multiCurrencyScopeActive &&
                data.excludedCurrencies.length > 0 ? (
                  <p className="rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-wash)] px-2.5 py-1.5 text-[11px] text-foreground">
                    Currency scope shows {data.scopedCurrencyCode} only. Other
                    tracked currencies ({data.excludedCurrencies.join(", ")})
                    are not mixed in without verified FX.
                  </p>
                ) : null}
                <Link
                  to="/accounts"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--v3-accent)] hover:underline"
                >
                  Review account inclusion
                  <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              </PopoverContent>
            </Popover>

            <span className="inline-flex items-center rounded-full border border-stroke bg-glass px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              As of {formatIsoCalendarDate(data.asOfDate)}
            </span>

            {data.multiCurrencyScopeActive ? (
              <span
                className="inline-flex items-center rounded-full border border-[var(--v3-accent)]/30 bg-[color-mix(in_srgb,var(--v3-accent)_10%,transparent)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--v3-accent)]"
                title={`Scoped to ${data.scopedCurrencyCode}. Additional currencies tracked on Accounts: ${data.excludedCurrencies.join(", ")}`}
              >
                {data.scopedCurrencyCode} scope
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-2">
            <p className="text-[1.85rem] font-extrabold leading-none tracking-tight text-foreground tabular-nums sm:text-[2.25rem]">
              {formattedHeadline}
            </p>

            {privacyMaskActive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-stroke bg-glass px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                <EyeOff className="size-3.5" aria-hidden />
                Trend masked
              </span>
            ) : positionHeroTrend ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums",
                  positionHeroTrend.direction === "up" &&
                    "border-[var(--trend-positive)]/25 bg-[color-mix(in_srgb,var(--trend-positive)_12%,transparent)] text-[var(--trend-positive)]",
                  positionHeroTrend.direction === "down" &&
                    "border-[var(--trend-negative)]/25 bg-[color-mix(in_srgb,var(--trend-negative)_12%,transparent)] text-[var(--trend-negative)]",
                  positionHeroTrend.direction === "flat" &&
                    "border-stroke bg-glass text-muted-foreground",
                )}
              >
                {positionHeroTrend.direction === "up" ? (
                  <TrendingUp className="size-3.5 shrink-0" aria-hidden />
                ) : positionHeroTrend.direction === "down" ? (
                  <TrendingDown className="size-3.5 shrink-0" aria-hidden />
                ) : (
                  <Minus className="size-3.5 shrink-0" aria-hidden />
                )}
                <span>
                  {formattedDelta}
                  {formattedPercent ? ` (${formattedPercent})` : ""} vs{" "}
                  {formatIsoCalendarDate(positionHeroTrend.previousDate, {
                    includeYear: false,
                  })}
                </span>
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                {getUnavailableTrendNote(balanceHistory)}
              </span>
            )}
          </div>
        </div>

        {sparkline ? (
          <div
            className="hidden shrink-0 items-end justify-end sm:flex"
            aria-hidden="true"
          >
            <div className="rounded-2xl border border-stroke/80 bg-glass/60 px-2.5 py-2">
              <svg
                width={168}
                height={52}
                viewBox="0 0 168 52"
                fill="none"
                className="block overflow-visible"
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--v3-accent)"
                      stopOpacity="0.28"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--v3-accent)"
                      stopOpacity="0"
                    />
                  </linearGradient>
                </defs>
                <path d={sparkline.areaPath} fill={`url(#${gradientId})`} />
                <path
                  d={sparkline.linePath}
                  stroke="var(--v3-accent)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          </div>
        ) : null}
      </div>

      <div className="relative z-10 mt-5 grid grid-cols-1 gap-3 border-t border-stroke pt-4 min-[440px]:grid-cols-3">
        <div className="min-w-0 rounded-xl border border-stroke/70 bg-glass/65 px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Tracked assets
          </p>
          <p className="mt-1 truncate text-base font-bold text-foreground tabular-nums">
            {formatDashboardAmountOrMask(
              data.trackedAssetsMinor,
              data.scopedCurrencyCode,
              privacyMaskActive,
            )}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {data.activeIncludedAccountsCount} active{" "}
            {data.activeIncludedAccountsCount === 1 ? "account" : "accounts"}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-stroke/70 bg-glass/65 px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Credit owed
          </p>
          <p
            className={cn(
              "mt-1 truncate text-base font-bold tabular-nums",
              !privacyMaskActive && data.creditOwedMinor > 0
                ? "text-[var(--trend-negative)]"
                : "text-foreground",
            )}
          >
            {formatDashboardAmountOrMask(
              data.creditOwedMinor,
              data.scopedCurrencyCode,
              privacyMaskActive,
            )}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {!privacyMaskActive && data.hasCardOverpayment
              ? `+${formatDashboardAmountOrMask(
                  data.cardOverpaymentMinor,
                  data.scopedCurrencyCode,
                  privacyMaskActive,
                )} overpayment credit`
              : data.creditOwedMinor === 0
                ? "No outstanding card debt"
                : "Active card balances"}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-stroke/70 bg-glass/65 px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">
            Liquid cash
          </p>
          <p className="mt-1 truncate text-base font-bold text-foreground tabular-nums">
            {formatDashboardAmountOrMask(
              data.cashAvailableMinor,
              data.scopedCurrencyCode,
              privacyMaskActive,
            )}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {!privacyMaskActive && data.hasOverdrawnAsset
              ? "Includes overdrawn balance"
              : "Bank, cash & savings"}
          </p>
        </div>
      </div>

      {data.multiCurrencyScopeActive && data.excludedCurrencies.length > 0 ? (
        <p className="relative z-10 mt-3 text-[11px] text-muted-foreground">
          Showing {data.scopedCurrencyCode} accounts only. Separate balances in{" "}
          {data.excludedCurrencies.join(", ")} can be viewed on{" "}
          <Link to="/accounts" className="font-semibold text-[var(--v3-accent)] hover:underline">
            Accounts
          </Link>
          .
        </p>
      ) : null}
    </section>
  )
}
