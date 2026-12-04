import { Info } from "lucide-react"
import { useMemo } from "react"
import {
  CategoryBreakdownChartCard,
  type CategoryBreakdownDatum,
} from "@/components/charts"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { AccountType } from "@/types/account"
import type { AssetDistributionSummary } from "../types"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountMinorCurrency,
} from "../utils/portfolio"

type AccountsDistributionCardProps = {
  distribution: AssetDistributionSummary
  hasMultiCurrencyPortfolio: boolean
  hideBalances: boolean
  onSelectAccountType: (type: AccountType) => void
}

export const AccountsDistributionCard = ({
  distribution,
  hasMultiCurrencyPortfolio,
  hideBalances,
  onSelectAccountType,
}: AccountsDistributionCardProps) => {
  const chartData = useMemo<CategoryBreakdownDatum[]>(
    () =>
      distribution.segments.map((segment) => ({
        key: segment.key,
        label: segment.label,
        value: segment.valueMinor,
        colorVar: segment.colorVar,
      })),
    [distribution.segments],
  )

  const currencyCode = distribution.currencyCode

  const formatDistributionValue = (minorValue: number) => {
    if (hideBalances) return BALANCE_PRIVACY_MASK
    if (!currencyCode) return "—"
    return formatAccountMinorCurrency(
      minorValue,
      currencyCode,
      distribution.minorUnit,
    )
  }

  const headerInfo = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="About asset distribution"
          className="h-8 gap-1.5 rounded-[10px] border-stroke-strong bg-background-alt px-2.5 text-[11px] font-semibold text-soft hover:bg-raised hover:text-foreground"
        >
          <Info className="size-3.5" aria-hidden />
          <span>About</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="v4-control-panel w-[290px] max-w-[calc(100vw-24px)] space-y-2 border-stroke-strong bg-transparent p-3.5 text-xs text-foreground"
      >
        <p className="font-semibold text-foreground">
          How asset distribution works
        </p>
        <p className="leading-relaxed text-muted-foreground">
          Shows positive balances from active Bank, Savings, and Cash accounts.
          Credit-card liabilities and overdrawn accounts are excluded from the
          chart denominator.
        </p>
        {hasMultiCurrencyPortfolio && currencyCode ? (
          <p className="leading-relaxed text-muted-foreground">
            Scoped strictly to <strong>{currencyCode}</strong> accounts because
            FX conversion is not enabled for portfolio totals.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )

  const footerParts: string[] = []
  if (currencyCode) {
    footerParts.push(
      hasMultiCurrencyPortfolio
        ? `Scoped to ${currencyCode} accounts`
        : `${currencyCode} active positive assets`,
    )
  }
  if (distribution.excludedCreditCount > 0) {
    footerParts.push("Credit liabilities excluded")
  }
  if (distribution.excludedOverdrawnCount > 0) {
    footerParts.push(
      `${distribution.excludedOverdrawnCount} overdrawn asset ${
        distribution.excludedOverdrawnCount === 1 ? "account" : "accounts"
      } omitted`,
    )
  }
  footerParts.push("Click a category to filter Your accounts")

  const emptyMessage =
    distribution.excludedCreditCount > 0 && distribution.positiveAssetCount === 0
      ? "Only credit-card liabilities are active in this currency scope. Add a positive Bank, Savings, or Cash balance to see asset distribution."
      : "No positive active asset balances in this scope yet."

  return (
    <CategoryBreakdownChartCard
      title="Where your money sits"
      description={
        hasMultiCurrencyPortfolio && currencyCode
          ? `Positive active asset balances in ${currencyCode}`
          : "Distribution of positive active asset balances"
      }
      data={chartData}
      headerAction={headerInfo}
      centerLabel={hideBalances ? "Hidden" : "Assets"}
      valueFormatter={formatDistributionValue}
      percentFormatter={(fraction) => `${(fraction * 100).toFixed(1)}%`}
      innerRadius={56}
      outerRadius={78}
      onCategoryClick={(datum) => {
        if (
          datum.key === "bank" ||
          datum.key === "savings" ||
          datum.key === "cash"
        ) {
          onSelectAccountType(datum.key)
        }
      }}
      emptyMessage={emptyMessage}
      footerNote={footerParts.join(" · ")}
      className="v3-panel rounded-[22px] border-stroke bg-transparent shadow-none"
    />
  )
}
