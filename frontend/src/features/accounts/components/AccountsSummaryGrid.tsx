import { CreditCard, Landmark, PiggyBank, Wallet } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { PortfolioMetricsSummary } from "../types"
import { BALANCE_PRIVACY_MASK, formatAccountAmountOrMask } from "../utils/portfolio"

type AccountsSummaryGridProps = {
  metrics: PortfolioMetricsSummary
  isLoading: boolean
  hideBalances: boolean
  onSelectCurrency: (currencyCode: string) => void
}

export const AccountsSummaryLoading = () => (
  <section
    aria-label="Accounts overview loading"
    className="grid grid-cols-2 gap-[10px] md:grid-cols-[1.22fr_1fr_1fr] md:gap-[11px] xl:grid-cols-[1.45fr_repeat(2,minmax(0,0.92fr))] xl:gap-[13px]"
  >
    <div className="v3-stat-card v3-hero-card col-span-2 min-h-[168px] rounded-[19px] p-[17px_18px] md:col-span-1 md:min-h-[146px] md:rounded-[20px] md:p-[17px] xl:min-h-[160px] xl:rounded-[21px] xl:p-[19px_20px]">
      <Skeleton className="h-3.5 w-32" />
      <Skeleton className="mt-4 h-9 w-44" />
      <Skeleton className="mt-4 h-3 w-48" />
    </div>
    {Array.from({ length: 2 }).map((_, index) => (
      <div
        key={index}
        className="v3-stat-card min-h-[112px] rounded-[18px] p-[14px] md:min-h-[146px] md:rounded-[20px] md:p-[17px] xl:min-h-[160px] xl:rounded-[21px] xl:p-[19px_20px]"
      >
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="mt-4 h-7 w-28 md:h-8" />
        <Skeleton className="mt-3 hidden h-3 w-32 md:block" />
      </div>
    ))}
  </section>
)

export const AccountsSummaryGrid = ({
  metrics,
  isLoading,
  hideBalances,
  onSelectCurrency,
}: AccountsSummaryGridProps) => {
  if (isLoading && metrics.totalAccountsCount === 0) {
    return <AccountsSummaryLoading />
  }

  const currencyCode = metrics.scopedCurrencyCode
  const minorUnit = metrics.scopedMinorUnit
  const hasScopedCurrency = currencyCode !== null

  const formatMetricValue = (minor: number) => {
    if (!hasScopedCurrency) {
      return hideBalances ? BALANCE_PRIVACY_MASK : "—"
    }
    return formatAccountAmountOrMask(minor, currencyCode, hideBalances, minorUnit)
  }

  const heroValue = formatMetricValue(metrics.trackedAssetsMinor)
  const savingsValue = formatMetricValue(metrics.savingsMinor)
  const thirdValue = formatMetricValue(
    metrics.scopedCreditCardsCount > 0
      ? metrics.creditOutstandingMinor
      : metrics.bankAndCashMinor,
  )

  const showCreditCardMetric = metrics.scopedCreditCardsCount > 0
  const thirdCardTitle = showCreditCardMetric
    ? "Credit outstanding"
    : metrics.hasActiveCashInScope
      ? "Bank & cash"
      : "Bank accounts"

  const isNegativeAssets =
    !hideBalances && hasScopedCurrency && metrics.trackedAssetsMinor < 0
  const hasCreditDebt =
    !hideBalances &&
    hasScopedCurrency &&
    showCreditCardMetric &&
    metrics.creditOutstandingMinor > 0

  const assetAccountsLabel = `${metrics.scopedAssetAccountsCount} active asset ${
    metrics.scopedAssetAccountsCount === 1 ? "account" : "accounts"
  }`
  const heroCaption = !hasScopedCurrency
    ? metrics.inactiveAccountsCount > 0
      ? "No active accounts · Activate or add an account"
      : "Add an account to track recorded balances"
    : metrics.scopeStatus === "multi"
      ? `${assetAccountsLabel} · Scoped to ${currencyCode} (FX off)`
      : `${assetAccountsLabel} · ${currencyCode} only`

  return (
    <section
      aria-label="Accounts overview"
      className="grid grid-cols-2 items-stretch gap-[10px] md:grid-cols-[1.22fr_1fr_1fr] md:gap-[11px] xl:grid-cols-[1.45fr_repeat(2,minmax(0,0.92fr))] xl:gap-[13px]"
    >
      <article className="v3-stat-card v3-hero-card col-span-2 flex min-h-[164px] min-w-0 flex-col justify-between rounded-[19px] border-[color-mix(in_srgb,var(--v3-accent)_32%,var(--stroke))] p-[17px_18px] md:col-span-1 md:min-h-[146px] md:rounded-[20px] md:p-[16px_17px] xl:min-h-[160px] xl:rounded-[21px] xl:p-[19px_20px]">
        <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-semibold text-soft">
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-v3-accent md:grid">
              <Wallet className="size-3.5" aria-hidden />
            </span>
            <span className="truncate">Total tracked assets</span>
          </div>

          {metrics.scopeStatus === "multi" && currencyCode ? (
            <Select value={currencyCode} onValueChange={onSelectCurrency}>
              <SelectTrigger
                aria-label="Overview currency scope"
                className="h-7 w-fit shrink-0 rounded-[9px] border-stroke-strong bg-background-alt px-2 text-[10px] font-bold text-foreground"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {metrics.availableCurrencies.map((code) => (
                  <SelectItem key={code} value={code} className="text-xs">
                    {code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : currencyCode ? (
            <Badge
              variant="outline"
              className="shrink-0 rounded-full border-stroke-strong bg-background-alt/70 px-2 py-0.5 text-[10px] font-semibold text-soft"
            >
              {currencyCode}
            </Badge>
          ) : null}
        </div>

        <div
          aria-label={
            hideBalances ? "Total tracked assets balance hidden" : undefined
          }
          className={cn(
            "relative z-10 mt-3 truncate font-bold leading-[1.12] tracking-[-0.045em] tabular-nums",
            "text-[clamp(26px,7.8vw,34px)] md:text-[26px] xl:text-[clamp(27px,2.55vw,36px)]",
            isNegativeAssets ? "text-type-expense" : "text-foreground",
          )}
        >
          {heroValue}
        </div>

        <div className="relative z-10 mt-3 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground/85">
            <span
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                hasScopedCurrency
                  ? "bg-v3-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--v3-accent)_16%,transparent)]"
                  : "bg-muted-foreground/60",
              )}
              aria-hidden
            />
            <span className="truncate">{heroCaption}</span>
          </div>
          <p className="truncate text-[10px] text-muted-foreground">
            {metrics.scopeStatus === "multi"
              ? "Cross-currency totals stay separated without FX conversion"
              : metrics.hasOverdrawnAssetInScope
                ? "Includes overdrawn asset balances · Credit liabilities separate"
                : "Bank, savings & cash · Credit liabilities tracked separately"}
          </p>
        </div>
      </article>

      <article className="v3-stat-card flex min-h-[112px] min-w-0 flex-col justify-between rounded-[18px] p-[13px] md:min-h-[146px] md:rounded-[20px] md:p-[16px_17px] xl:min-h-[160px] xl:rounded-[21px] xl:p-[19px_20px]">
        <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] font-semibold text-muted-foreground md:text-[11px]">
          <span className="truncate">Savings</span>
          <span className="hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover text-type-savings md:grid">
            <PiggyBank className="size-3.5" aria-hidden />
          </span>
        </div>

        <div
          aria-label={hideBalances ? "Savings balance hidden" : undefined}
          className="relative z-10 mt-2.5 truncate font-bold leading-[1.15] tracking-[-0.04em] text-foreground tabular-nums text-[clamp(14.5px,4.4vw,21px)] md:text-[19px] xl:text-[clamp(22px,2.1vw,30px)]"
        >
          {savingsValue}
        </div>

        <p className="relative z-10 mt-2 hidden truncate text-[10px] leading-snug text-muted-foreground md:block">
          {hasScopedCurrency
            ? `${metrics.scopedSavingsAccountsCount} active · ${metrics.savingsSharePercent}% of positive assets`
            : "No active savings in scope"}
        </p>
      </article>

      <article className="v3-stat-card flex min-h-[112px] min-w-0 flex-col justify-between rounded-[18px] p-[13px] md:min-h-[146px] md:rounded-[20px] md:p-[16px_17px] xl:min-h-[160px] xl:rounded-[21px] xl:p-[19px_20px]">
        <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] font-semibold text-muted-foreground md:text-[11px]">
          <span className="truncate">{thirdCardTitle}</span>
          <span
            className={cn(
              "hidden size-[29px] shrink-0 place-items-center rounded-[10px] border border-stroke bg-hover md:grid",
              showCreditCardMetric ? "text-type-expense" : "text-v3-accent",
            )}
          >
            {showCreditCardMetric ? (
              <CreditCard className="size-3.5" aria-hidden />
            ) : (
              <Landmark className="size-3.5" aria-hidden />
            )}
          </span>
        </div>

        <div
          aria-label={
            hideBalances ? `${thirdCardTitle} balance hidden` : undefined
          }
          className={cn(
            "relative z-10 mt-2.5 truncate font-bold leading-[1.15] tracking-[-0.04em] tabular-nums text-[clamp(14.5px,4.4vw,21px)] md:text-[19px] xl:text-[clamp(22px,2.1vw,30px)]",
            hasCreditDebt ? "text-type-expense" : "text-foreground",
          )}
        >
          {thirdValue}
        </div>

        <p className="relative z-10 mt-2 hidden truncate text-[10px] leading-snug text-muted-foreground md:block">
          {showCreditCardMetric
            ? metrics.hasCreditOverpaymentInScope &&
              metrics.creditOutstandingMinor === 0
              ? `${metrics.scopedCreditCardsCount} active card · Credit overpayment`
              : "Liability · excludes tracked assets"
            : hasScopedCurrency
              ? `${metrics.scopedBankAndCashAccountsCount} active ${
                  metrics.scopedBankAndCashAccountsCount === 1
                    ? "account"
                    : "accounts"
                }`
              : "No active accounts in scope"}
        </p>
      </article>
    </section>
  )
}
