import {
  formatMinorCurrency,
  getCurrencyMinorExponent,
} from "@/features/transactions/utils/presentation"
import type {
  GoalContributionMonthPoint,
  GoalContributionsSummary,
  GoalFundingMix,
  GoalPacePoint,
  GoalPaceSeries,
} from "@/types/goal"

export type FundingMixSlice = {
  key: "allocated" | "transferred" | "unclassified"
  label: string
  description: string
  amountMinor: number
  percent: number
  colorVar: string
}

export type PaceTableRow = {
  monthKey: string
  label: string
  cutoffDate: string
  isCurrentPeriod: boolean
  actualMinor: number
  evenPaceMinor: number | null
}

export const formatGoalCompactAxis = (
  minor: number,
  currencyCode: string,
): string => {
  const normalizedCurrency = (currencyCode || "INR").trim().toUpperCase()
  const minorUnit = getCurrencyMinorExponent(normalizedCurrency)
  const major = minor / 10 ** minorUnit

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: normalizedCurrency,
      notation: "compact",
      maximumFractionDigits: Math.abs(major) >= 1000 ? 1 : minorUnit > 0 ? 1 : 0,
    }).format(major)
  } catch {
    return `${normalizedCurrency} ${Math.round(major)}`
  }
}

export const selectChartXTicks = <T>(
  items: readonly T[],
  maxTicks: number,
  getLabel: (item: T) => string,
): string[] => {
  if (items.length <= maxTicks) {
    return items.map(getLabel)
  }
  if (maxTicks <= 1) {
    return items.length > 0 ? [getLabel(items[items.length - 1])] : []
  }

  const lastIndex = items.length - 1
  const labels = new Set<string>()
  for (let step = 0; step < maxTicks; step += 1) {
    const idx =
      step === maxTicks - 1
        ? lastIndex
        : Math.round((step / (maxTicks - 1)) * lastIndex)
    const item = items[idx]
    if (item !== undefined) {
      labels.add(getLabel(item))
    }
  }
  return Array.from(labels)
}

export const buildFundingMixSlices = (
  mix: GoalFundingMix | null | undefined,
): FundingMixSlice[] => {
  if (!mix) return []
  const total = Math.max(0, mix.total_minor)

  const slices: FundingMixSlice[] = [
    {
      key: "allocated",
      label: "Allocated",
      description: "Tracked inside source accounts",
      amountMinor: Math.max(0, mix.allocated_minor),
      percent: total > 0 ? mix.allocated_percent : 0,
      colorVar: "var(--v3-accent)",
    },
    {
      key: "transferred",
      label: "Transferred",
      description: "Moved via primary savings transfers",
      amountMinor: Math.max(0, mix.transferred_minor),
      percent: total > 0 ? mix.transferred_percent : 0,
      colorVar: "var(--type-savings)",
    },
  ]

  if (mix.unclassified_minor > 0) {
    slices.push({
      key: "unclassified",
      label: "Unclassified",
      description: "Legacy entries lacking savings-mode tag",
      amountMinor: mix.unclassified_minor,
      percent: total > 0 ? mix.unclassified_percent : 0,
      colorVar: "var(--muted-foreground)",
    })
  }

  return slices
}

export const formatMixPercentLabel = (percent: number | null | undefined): string => {
  if (percent == null || !Number.isFinite(percent) || percent <= 0) return "0%"
  if (Number.isInteger(percent)) return `${percent}%`
  return `${percent.toFixed(1)}%`
}

export const buildPaceTableRows = (
  pace: GoalPaceSeries | null | undefined,
): PaceTableRow[] => {
  if (!pace) return []
  return pace.points.map((point: GoalPacePoint) => ({
    monthKey: point.month_key,
    label: point.label,
    cutoffDate: point.cutoff_date,
    isCurrentPeriod: point.is_current_period,
    actualMinor: point.actual_saved_minor,
    evenPaceMinor: point.even_target_pace_minor,
  }))
}

export const buildContributionTableRows = (
  contributions: GoalContributionsSummary | null | undefined,
): GoalContributionMonthPoint[] => {
  if (!contributions) return []
  return contributions.series
}

export const formatReportingScopeCaption = (
  contributions: GoalContributionsSummary | null | undefined,
): string => {
  if (!contributions) return ""
  const { reporting_scope: scope, reporting_currency: currency, included_currencies: list } =
    contributions
  if (scope === "filtered_currency") {
    return `Scoped strictly to ${currency} goals`
  }
  if (scope === "fx_converted") {
    const others = list.filter((c) => c !== currency)
    return others.length > 0
      ? `Converted to ${currency} from ${others.join(", ")} using transaction-date FX`
      : `Converted to ${currency} using historical FX`
  }
  return `All active contributions in ${currency}`
}

export const formatGoalPaceVarianceText = (
  pace: GoalPaceSeries | null | undefined,
): string => {
  if (!pace) return ""
  if (pace.variance_minor === null || pace.even_target_pace_minor === null) {
    return "Open-ended goal without a deadline benchmark"
  }
  if (pace.variance_minor > 0) {
    return `${formatMinorCurrency(pace.variance_minor, pace.target_currency)} ahead of even pace`
  }
  if (pace.variance_minor < 0) {
    return `${formatMinorCurrency(Math.abs(pace.variance_minor), pace.target_currency)} behind even pace`
  }
  return "Right on even target pace"
}
