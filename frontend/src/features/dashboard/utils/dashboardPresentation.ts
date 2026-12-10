import { BALANCE_PRIVACY_MASK } from "@/features/accounts/utils/portfolio"
import type { SparklinePaths } from "@/features/transactions/utils/presentation"
import { getCurrencyMinorExponent } from "@/features/transactions/utils/presentation"

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

const compactTickFormatterCache = new Map<string, Intl.NumberFormat>()

/**
 * Formats an ISO YYYY-MM-DD calendar date in UTC to avoid day-shift across
 * client time zones.
 */
export const formatIsoCalendarDate = (
  isoDate?: string | null,
  options: { includeYear?: boolean } = {},
): string => {
  if (!isoDate) return "Unknown date"
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim())
  if (!match) return isoDate
  const year = Number(match[1])
  const monthIdx = Number(match[2]) - 1
  const day = Number(match[3])
  const monthLabel = SHORT_MONTHS[monthIdx]
  if (!monthLabel || day < 1 || day > 31) return isoDate
  return options.includeYear === false
    ? `${monthLabel} ${day}`
    : `${monthLabel} ${day}, ${year}`
}

/**
 * Formats a currency tick cleanly for compact chart Y-axes.
 */
export const formatCompactCurrencyTick = (
  majorValue: number,
  currencyCode: string,
): string => {
  const normalized = currencyCode.trim().toUpperCase() || "INR"
  let formatter = compactTickFormatterCache.get(normalized)
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: normalized,
        notation: "compact",
        maximumFractionDigits: 1,
      })
    } catch {
      formatter = new Intl.NumberFormat("en-IN", {
        notation: "compact",
        maximumFractionDigits: 1,
      })
    }
    compactTickFormatterCache.set(normalized, formatter)
  }
  return formatter.format(majorValue)
}

export const minorToMajorUnit = (
  amountMinor: number,
  currencyCode: string,
): number => {
  const exponent = getCurrencyMinorExponent(currencyCode)
  return amountMinor / 10 ** exponent
}

/**
 * Builds deterministic SVG line + area paths for a verified trend series.
 * Returns null if fewer than two data points exist.
 */
export const buildSeriesSparklinePaths = (
  points: readonly number[],
  width = 164,
  height = 52,
  pad = 4,
): SparklinePaths | null => {
  if (points.length < 2) return null

  const minVal = Math.min(...points)
  const maxVal = Math.max(...points)
  const isFlat = maxVal === minVal
  const innerWidth = Math.max(1, width - pad * 2)
  const innerHeight = Math.max(1, height - pad * 2)

  const coords = points.map((value, index) => {
    const x = pad + (index / (points.length - 1)) * innerWidth
    const y = isFlat
      ? pad + innerHeight / 2
      : height - pad - ((value - minVal) / (maxVal - minVal)) * innerHeight
    return [Number(x.toFixed(1)), Number(y.toFixed(1))] as const
  })

  const linePath = coords
    .map(([x, y], index) => `${index === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ")
  const lastX = coords[coords.length - 1][0]
  const firstX = coords[0][0]
  const bottomY = Number((height - pad).toFixed(1))
  const areaPath = `${linePath} L${lastX} ${bottomY} L${firstX} ${bottomY} Z`

  return { linePath, areaPath }
}

/**
 * Formats signed percentage deltas safely without floating artifacts.
 */
export const formatSignedPercentText = (
  percentChange: number | null,
  direction: "up" | "down" | "flat" | null,
  privacyMaskActive: boolean,
): string | null => {
  if (privacyMaskActive) {
    return BALANCE_PRIVACY_MASK
  }
  if (percentChange == null || !Number.isFinite(percentChange)) {
    return null
  }
  const abs = Math.abs(percentChange)
  const formatted = Number.isInteger(abs) ? `${abs}%` : `${abs.toFixed(1)}%`
  if (direction === "down" || percentChange < 0) {
    return `\u2212${formatted}`
  }
  if (direction === "up" || percentChange > 0) {
    return `+${formatted}`
  }
  return "0%"
}

export const stepChartCursorIndex = (
  current: number | null,
  length: number,
  direction: "prev" | "next" | "first" | "last",
): number | null => {
  if (length <= 0) return null
  if (direction === "first") return 0
  if (direction === "last") return length - 1
  if (current == null) {
    return direction === "prev" ? length - 1 : 0
  }
  if (direction === "prev") return Math.max(0, current - 1)
  return Math.min(length - 1, current + 1)
}

