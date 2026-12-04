import { getCurrencyMinorExponent } from "@/features/transactions/utils/presentation"
import type { AccountListItem, AccountsQueryParams, AccountType } from "@/types/account"
import type {
  AccountActiveFilterChip,
  AccountCurrencyOption,
  AccountFiltersState,
  AccountGroupBucket,
  AccountGroupBy,
  AccountSortOption,
  AccountTypeFilter,
  AssetDistributionSegment,
  AssetDistributionSummary,
  CreditUtilizationSummary,
  PortfolioMetricsSummary,
} from "../types"

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: "Bank",
  savings: "Savings",
  cash: "Cash",
  credit_card: "Credit card",
}

export const ACCOUNT_TYPE_GROUP_LABELS: Record<AccountType, string> = {
  bank: "Bank accounts",
  savings: "Savings",
  cash: "Cash",
  credit_card: "Credit cards",
}

export const ACCOUNT_SORT_LABELS: Record<AccountSortOption, string> = {
  display_order: "Display order",
  name: "Name (A–Z)",
  balance_desc: "Highest balance",
  balance_asc: "Lowest balance",
  updated_desc: "Recently updated",
}

export const ACCOUNT_GROUP_LABELS: Record<AccountGroupBy, string> = {
  none: "No grouping",
  type: "Account type",
  institution: "Institution",
}

export const SUPPORTED_CURRENCY_CATALOG: readonly AccountCurrencyOption[] = [
  { code: "INR", name: "Indian Rupee", symbol: "₹", minor_unit: 2 },
  { code: "USD", name: "US Dollar", symbol: "$", minor_unit: 2 },
  { code: "EUR", name: "Euro", symbol: "€", minor_unit: 2 },
  { code: "GBP", name: "British Pound", symbol: "£", minor_unit: 2 },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", minor_unit: 0 },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", minor_unit: 2 },
  { code: "CAD", name: "Canadian Dollar", symbol: "CA$", minor_unit: 2 },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", minor_unit: 2 },
  { code: "AED", name: "UAE Dirham", symbol: "د.إ", minor_unit: 2 },
]

export const BALANCE_PRIVACY_MASK = "••••••"

const ACCOUNT_TYPE_ORDER: readonly AccountType[] = [
  "bank",
  "savings",
  "cash",
  "credit_card",
]

const ASSET_DISTRIBUTION_META: ReadonlyArray<{
  type: Exclude<AccountType, "credit_card">
  label: string
  colorVar: string
}> = [
  { type: "savings", label: "Savings", colorVar: "var(--chart-5)" },
  { type: "bank", label: "Bank", colorVar: "var(--chart-1)" },
  { type: "cash", label: "Cash", colorVar: "var(--chart-3)" },
]

export const toMinorNumber = (value: number | string | null | undefined): number => {
  if (value === null || value === undefined || value === "") return 0
  if (typeof value === "number") return Number.isFinite(value) ? value : 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export const getAccountMinorExponent = (
  currencyCode: string,
  account?: Pick<AccountListItem, "currency"> | null,
): number => {
  const apiMinor = account?.currency?.minor_unit
  if (typeof apiMinor === "number" && Number.isInteger(apiMinor) && apiMinor >= 0 && apiMinor <= 4) {
    return apiMinor
  }
  return getCurrencyMinorExponent(currencyCode)
}

export const buildAvailableCurrencyOptions = (
  accounts: readonly AccountListItem[],
  preferredCurrencyCode?: string | null,
): AccountCurrencyOption[] => {
  const byCode = new Map<string, AccountCurrencyOption>()

  for (const item of SUPPORTED_CURRENCY_CATALOG) {
    byCode.set(item.code, item)
  }

  for (const account of accounts) {
    const code = account.currency_code?.trim().toUpperCase()
    if (!code) continue
    if (account.currency) {
      byCode.set(code, {
        code,
        name: account.currency.name || code,
        symbol: account.currency.symbol || code,
        minor_unit: getAccountMinorExponent(code, account),
      })
    } else if (!byCode.has(code)) {
      byCode.set(code, {
        code,
        name: code,
        symbol: code,
        minor_unit: getCurrencyMinorExponent(code),
      })
    }
  }

  const normalizedPref = preferredCurrencyCode?.trim().toUpperCase()
  if (normalizedPref && !byCode.has(normalizedPref)) {
    byCode.set(normalizedPref, {
      code: normalizedPref,
      name: normalizedPref,
      symbol: normalizedPref,
      minor_unit: getCurrencyMinorExponent(normalizedPref),
    })
  }

  return Array.from(byCode.values()).sort((a, b) => {
    if (normalizedPref && a.code === normalizedPref) return -1
    if (normalizedPref && b.code === normalizedPref) return 1
    return a.code.localeCompare(b.code)
  })
}

const currencyFormatterCache = new Map<string, Intl.NumberFormat>()

const getAccountCurrencyFormatter = (
  currencyCode: string,
  minorUnit: number,
  compact = false,
): Intl.NumberFormat => {
  const normalized = currencyCode.trim().toUpperCase() || "INR"
  const key = `${normalized}:${minorUnit}:${compact ? "compact" : "full"}`
  const cached = currencyFormatterCache.get(key)
  if (cached) return cached

  try {
    const formatter = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: normalized,
      ...(compact
        ? { notation: "compact", maximumFractionDigits: 1 }
        : { minimumFractionDigits: minorUnit, maximumFractionDigits: minorUnit }),
    })
    currencyFormatterCache.set(key, formatter)
    return formatter
  } catch {
    const fallback = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      ...(compact
        ? { notation: "compact", maximumFractionDigits: 1 }
        : { minimumFractionDigits: minorUnit, maximumFractionDigits: minorUnit }),
    })
    currencyFormatterCache.set(key, fallback)
    return fallback
  }
}

export const formatAccountMinorCurrency = (
  minor: number | string,
  currencyCode: string,
  minorUnit = getCurrencyMinorExponent(currencyCode),
  compact = false,
): string => {
  const numericMinor = toMinorNumber(minor)
  const scale = 10 ** minorUnit
  const majorValue = numericMinor / scale
  const formatted = getAccountCurrencyFormatter(currencyCode, minorUnit, compact).format(
    Math.abs(majorValue),
  )
  return numericMinor < 0 ? `−${formatted}` : formatted
}

export const formatAccountAmountOrMask = (
  minor: number | string,
  currencyCode: string,
  hideBalances: boolean,
  minorUnit = getCurrencyMinorExponent(currencyCode),
  compact = false,
): string => {
  if (hideBalances) {
    return BALANCE_PRIVACY_MASK
  }
  return formatAccountMinorCurrency(minor, currencyCode, minorUnit, compact)
}

export const formatMinorToDecimalInput = (
  minor: number | string | null | undefined,
  minorUnit: number,
): string => {
  if (minor === null || minor === undefined || minor === "") return ""
  const numericMinor = Math.trunc(toMinorNumber(minor))
  if (!Number.isSafeInteger(numericMinor)) return ""
  if (minorUnit <= 0) return String(numericMinor)

  const sign = numericMinor < 0 ? "-" : ""
  const absStr = String(Math.abs(numericMinor)).padStart(minorUnit + 1, "0")
  const whole = absStr.slice(0, absStr.length - minorUnit)
  const fraction = absStr.slice(absStr.length - minorUnit)
  return `${sign}${whole}.${fraction}`
}

export const parseDecimalToAccountMinor = (
  rawValue: string,
  minorUnit: number,
  options?: { allowNegative?: boolean },
): number | null => {
  const trimmed = rawValue.trim()
  if (!trimmed) return null
  const allowNegative = options?.allowNegative ?? false

  const pattern =
    minorUnit <= 0
      ? allowNegative
        ? /^-?\d+$/
        : /^\d+$/
      : allowNegative
        ? new RegExp(`^-?(?:\\d+|\\d+\\.\\d{1,${minorUnit}}|\\.\\d{1,${minorUnit}})$`)
        : new RegExp(`^(?:\\d+|\\d+\\.\\d{1,${minorUnit}}|\\.\\d{1,${minorUnit}})$`)

  if (!pattern.test(trimmed)) {
    return null
  }

  const isNegative = trimmed.startsWith("-")
  const unsigned = isNegative ? trimmed.slice(1) : trimmed
  const [wholeRaw = "0", fracRaw = ""] = unsigned.split(".")
  const wholePart = wholeRaw === "" ? "0" : wholeRaw
  const paddedFraction = fracRaw.padEnd(minorUnit, "0")
  const combinedDigits = `${wholePart}${paddedFraction}`.replace(/^0+(?=\d)/, "") || "0"
  const magnitude = Number(combinedDigits)
  if (!Number.isSafeInteger(magnitude)) {
    return null
  }
  if (!allowNegative && magnitude < 0) {
    return null
  }
  const signed = isNegative && magnitude !== 0 ? -magnitude : magnitude
  return Number.isSafeInteger(signed) ? signed : null
}

export const formatMaskedLast4 = (last4: string | null | undefined): string => {
  const clean = last4?.trim()
  return clean ? `•••• ${clean}` : "—"
}

export const isAssetAccountType = (type: AccountType): boolean => type !== "credit_card"

export const getAccountBalancePresentation = (account: AccountListItem): {
  label: string
  displayMinor: number
  isLiability: boolean
  isNegative: boolean
} => {
  const rawMinor = toMinorNumber(account.balance_minor)
  if (account.type === "credit_card") {
    if (rawMinor < 0) {
      return {
        label: "Outstanding liability",
        displayMinor: Math.abs(rawMinor),
        isLiability: true,
        isNegative: true,
      }
    }
    if (rawMinor > 0) {
      return {
        label: "Credit balance",
        displayMinor: rawMinor,
        isLiability: false,
        isNegative: false,
      }
    }
    return {
      label: "Current balance",
      displayMinor: 0,
      isLiability: false,
      isNegative: false,
    }
  }

  return {
    label: rawMinor < 0 ? "Overdrawn balance" : "Current balance",
    displayMinor: rawMinor,
    isLiability: false,
    isNegative: rawMinor < 0,
  }
}

export const getCreditUtilization = (
  account: AccountListItem,
): CreditUtilizationSummary | null => {
  if (account.type !== "credit_card") return null
  const rawMinor = toMinorNumber(account.balance_minor)
  const usedMinor = rawMinor < 0 ? Math.abs(rawMinor) : 0
  const overpaymentMinor = rawMinor > 0 ? rawMinor : 0
  const rawLimit = account.credit_limit_minor
  const hasLimit =
    rawLimit !== null &&
    rawLimit !== undefined &&
    rawLimit !== "" &&
    toMinorNumber(rawLimit) > 0
  const limitMinor = hasLimit ? toMinorNumber(rawLimit) : null
  const availableMinor =
    limitMinor !== null ? Math.max(0, limitMinor - usedMinor + overpaymentMinor) : null
  const utilizationPercent =
    limitMinor !== null ? Number(((usedMinor / limitMinor) * 100).toFixed(1)) : null

  return {
    usedMinor,
    overpaymentMinor,
    limitMinor,
    availableMinor,
    utilizationPercent,
    isOverLimit: limitMinor !== null && usedMinor > limitMinor,
  }
}

export const derivePortfolioMetrics = (
  accounts: readonly AccountListItem[],
  requestedCurrencyCode?: string | null,
  preferredCurrencyCode?: string | null,
): PortfolioMetricsSummary => {
  const activeAccounts = accounts.filter((account) => account.is_active)
  const currencyCounts = new Map<string, number>()

  for (const account of activeAccounts) {
    const code = account.currency_code?.trim().toUpperCase()
    if (!code) continue
    currencyCounts.set(code, (currencyCounts.get(code) ?? 0) + 1)
  }

  const availableCurrencies = Array.from(currencyCounts.keys()).sort((a, b) => {
    const diff = (currencyCounts.get(b) ?? 0) - (currencyCounts.get(a) ?? 0)
    return diff !== 0 ? diff : a.localeCompare(b)
  })

  const normalizedRequested = requestedCurrencyCode?.trim().toUpperCase()
  const normalizedPreferred = preferredCurrencyCode?.trim().toUpperCase()

  const scopeStatus =
    availableCurrencies.length === 0
      ? "empty"
      : availableCurrencies.length === 1
        ? "single"
        : "multi"

  let scopedCurrencyCode: string | null = null
  if (availableCurrencies.length === 1) {
    scopedCurrencyCode = availableCurrencies[0]
  } else if (availableCurrencies.length > 1) {
    if (normalizedRequested && availableCurrencies.includes(normalizedRequested)) {
      scopedCurrencyCode = normalizedRequested
    } else if (normalizedPreferred && availableCurrencies.includes(normalizedPreferred)) {
      scopedCurrencyCode = normalizedPreferred
    } else {
      scopedCurrencyCode = availableCurrencies[0]
    }
  }

  const scopedAccounts = scopedCurrencyCode
    ? activeAccounts.filter(
        (account) => account.currency_code?.trim().toUpperCase() === scopedCurrencyCode,
      )
    : []

  const firstScoped = scopedAccounts[0] ?? null
  const scopedMinorUnit = scopedCurrencyCode
    ? getAccountMinorExponent(scopedCurrencyCode, firstScoped)
    : 2

  const assetAccounts = scopedAccounts.filter((account) => account.type !== "credit_card")
  const savingsAccounts = assetAccounts.filter((account) => account.type === "savings")
  const bankAndCashAccounts = assetAccounts.filter(
    (account) => account.type === "bank" || account.type === "cash",
  )
  const creditCards = scopedAccounts.filter((account) => account.type === "credit_card")

  const trackedAssetsMinor = assetAccounts.reduce(
    (sum, account) => sum + toMinorNumber(account.balance_minor),
    0,
  )
  const positiveAssetsMinor = assetAccounts.reduce(
    (sum, account) => sum + Math.max(0, toMinorNumber(account.balance_minor)),
    0,
  )
  const savingsMinor = savingsAccounts.reduce(
    (sum, account) => sum + toMinorNumber(account.balance_minor),
    0,
  )
  const bankAndCashMinor = bankAndCashAccounts.reduce(
    (sum, account) => sum + toMinorNumber(account.balance_minor),
    0,
  )
  const creditOutstandingMinor = creditCards.reduce(
    (sum, account) => sum + Math.max(0, -toMinorNumber(account.balance_minor)),
    0,
  )

  const positiveSavingsMinor = Math.max(0, savingsMinor)
  const savingsSharePercent =
    positiveAssetsMinor > 0
      ? Number(((positiveSavingsMinor / positiveAssetsMinor) * 100).toFixed(1))
      : 0

  return {
    scopeStatus,
    scopedCurrencyCode,
    scopedMinorUnit,
    availableCurrencies,
    totalAccountsCount: accounts.length,
    activeAccountsCount: activeAccounts.length,
    inactiveAccountsCount: accounts.length - activeAccounts.length,
    netWorthIncludedActiveCount: activeAccounts.filter(
      (account) => account.include_in_net_worth !== false,
    ).length,
    scopedActiveAccountsCount: scopedAccounts.length,
    scopedAssetAccountsCount: assetAccounts.length,
    scopedSavingsAccountsCount: savingsAccounts.length,
    scopedBankAndCashAccountsCount: bankAndCashAccounts.length,
    scopedCreditCardsCount: creditCards.length,
    hasActiveCashInScope: assetAccounts.some((account) => account.type === "cash"),
    hasOverdrawnAssetInScope: assetAccounts.some(
      (account) => toMinorNumber(account.balance_minor) < 0,
    ),
    hasCreditOverpaymentInScope: creditCards.some(
      (account) => toMinorNumber(account.balance_minor) > 0,
    ),
    trackedAssetsMinor,
    positiveAssetsMinor,
    savingsMinor,
    savingsSharePercent,
    bankAndCashMinor,
    creditOutstandingMinor,
  }
}

export const deriveAssetDistribution = (
  accounts: readonly AccountListItem[],
  scopedCurrencyCode: string | null,
): AssetDistributionSummary => {
  const activeAccounts = accounts.filter((account) => account.is_active)
  const inScope = scopedCurrencyCode
    ? activeAccounts.filter(
        (account) => account.currency_code?.trim().toUpperCase() === scopedCurrencyCode,
      )
    : []

  const minorUnit = scopedCurrencyCode
    ? getAccountMinorExponent(scopedCurrencyCode, inScope[0] ?? null)
    : 2

  const creditCards = inScope.filter((account) => account.type === "credit_card")
  const assetAccounts = inScope.filter((account) => account.type !== "credit_card")
  const positiveAssets = assetAccounts.filter(
    (account) => toMinorNumber(account.balance_minor) > 0,
  )
  const excludedOverdrawnCount = assetAccounts.filter(
    (account) => toMinorNumber(account.balance_minor) < 0,
  ).length

  const totalPositiveAssetsMinor = positiveAssets.reduce(
    (sum, account) => sum + toMinorNumber(account.balance_minor),
    0,
  )

  const segments: AssetDistributionSegment[] = ASSET_DISTRIBUTION_META.map((meta) => {
    const matching = positiveAssets.filter((account) => account.type === meta.type)
    const valueMinor = matching.reduce(
      (sum, account) => sum + toMinorNumber(account.balance_minor),
      0,
    )
    const sharePercent =
      totalPositiveAssetsMinor > 0
        ? Number(((valueMinor / totalPositiveAssetsMinor) * 100).toFixed(1))
        : 0
    return {
      key: meta.type,
      label: meta.label,
      valueMinor,
      sharePercent,
      colorVar: meta.colorVar,
      accountCount: matching.length,
    }
  }).filter((segment) => segment.valueMinor > 0)

  return {
    currencyCode: scopedCurrencyCode,
    minorUnit,
    totalPositiveAssetsMinor,
    positiveAssetCount: positiveAssets.length,
    excludedOverdrawnCount,
    excludedCreditCount: creditCards.length,
    segments,
  }
}

export const filterAndSortAccounts = (
  accounts: readonly AccountListItem[],
  options: {
    typeFilter: AccountTypeFilter
    searchQuery: string
    filters: AccountFiltersState
  },
): AccountListItem[] => {
  const query = options.searchQuery.trim().toLowerCase()

  const filtered = accounts.filter((account) => {
    if (options.typeFilter !== "all" && account.type !== options.typeFilter) {
      return false
    }
    if (options.filters.status === "active" && !account.is_active) {
      return false
    }
    if (options.filters.status === "inactive" && account.is_active) {
      return false
    }
    if (
      options.filters.includedInNetWorthOnly &&
      account.include_in_net_worth === false
    ) {
      return false
    }
    if (query) {
      const searchable = [
        account.name,
        account.institution_name ?? "",
        account.account_number_last4 ?? "",
        ACCOUNT_TYPE_LABELS[account.type],
        account.currency_code,
      ]
        .join(" ")
        .toLowerCase()

      if (!searchable.includes(query)) {
        return false
      }
    }
    return true
  })

  return [...filtered].sort((a, b) => {
    switch (options.filters.sort) {
      case "name":
        return a.name.localeCompare(b.name)
      case "balance_desc": {
        const diff = toMinorNumber(b.balance_minor) - toMinorNumber(a.balance_minor)
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      }
      case "balance_asc": {
        const diff = toMinorNumber(a.balance_minor) - toMinorNumber(b.balance_minor)
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      }
      case "updated_desc": {
        const aTime = a.updated_at ?? a.created_at ?? ""
        const bTime = b.updated_at ?? b.created_at ?? ""
        const diff = bTime.localeCompare(aTime)
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      }
      case "display_order":
      default: {
        const diff = (a.display_order ?? 0) - (b.display_order ?? 0)
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      }
    }
  })
}

export const groupAccounts = (
  accounts: readonly AccountListItem[],
  groupBy: AccountGroupBy,
): AccountGroupBucket[] => {
  if (accounts.length === 0) return []
  if (groupBy === "none") {
    return [{ key: "all", label: "", items: [...accounts] }]
  }

  if (groupBy === "type") {
    const byType = new Map<AccountType, AccountListItem[]>()
    for (const account of accounts) {
      const list = byType.get(account.type) ?? []
      list.push(account)
      byType.set(account.type, list)
    }

    return ACCOUNT_TYPE_ORDER.filter((type) => (byType.get(type)?.length ?? 0) > 0).map(
      (type) => ({
        key: `type-${type}`,
        label: ACCOUNT_TYPE_GROUP_LABELS[type],
        items: byType.get(type) ?? [],
      }),
    )
  }

  const byInstitution = new Map<string, AccountListItem[]>()
  for (const account of accounts) {
    const label = account.institution_name?.trim() || "No institution"
    const list = byInstitution.get(label) ?? []
    list.push(account)
    byInstitution.set(label, list)
  }

  return Array.from(byInstitution.entries())
    .sort(([aLabel], [bLabel]) => {
      if (aLabel === "No institution") return 1
      if (bLabel === "No institution") return -1
      return aLabel.localeCompare(bLabel)
    })
    .map(([label, items]) => ({
      key: `inst-${label.toLowerCase()}`,
      label,
      items,
    }))
}

export const getAccountAppliedFilterCount = (filters: AccountFiltersState): number =>
  (filters.status !== "active" ? 1 : 0) +
  (filters.includedInNetWorthOnly ? 1 : 0) +
  (filters.groupBy !== "none" ? 1 : 0) +
  (filters.sort !== "display_order" ? 1 : 0)

export const buildAccountFilterChips = (options: {
  typeFilter: AccountTypeFilter
  searchQuery: string
  filters: AccountFiltersState
}): AccountActiveFilterChip[] => {
  const chips: AccountActiveFilterChip[] = []
  if (options.typeFilter !== "all") {
    chips.push({
      key: "type",
      label: "Type",
      valueLabel: ACCOUNT_TYPE_LABELS[options.typeFilter],
    })
  }
  if (options.filters.status !== "active") {
    chips.push({
      key: "status",
      label: "Status",
      valueLabel: options.filters.status === "all" ? "All accounts" : "Inactive only",
    })
  }
  if (options.filters.includedInNetWorthOnly) {
    chips.push({
      key: "includedInNetWorthOnly",
      label: "Net worth",
      valueLabel: "Included only",
    })
  }
  if (options.filters.groupBy !== "none") {
    chips.push({
      key: "groupBy",
      label: "Group by",
      valueLabel: ACCOUNT_GROUP_LABELS[options.filters.groupBy],
    })
  }
  if (options.filters.sort !== "display_order") {
    chips.push({
      key: "sort",
      label: "Sort",
      valueLabel: ACCOUNT_SORT_LABELS[options.filters.sort],
    })
  }
  const trimmedSearch = options.searchQuery.trim()
  if (trimmedSearch) {
    chips.push({
      key: "search",
      label: "Search",
      valueLabel: trimmedSearch,
    })
  }
  return chips
}

export const buildAccountsWorkspaceQueryParams = (options: {
  typeFilter: AccountTypeFilter
  searchQuery: string
  filters: AccountFiltersState
}): AccountsQueryParams => {
  const params: AccountsQueryParams = {}
  if (options.typeFilter !== "all") {
    params.type = options.typeFilter
  }
  if (options.filters.status === "active") {
    params.is_active = true
  } else if (options.filters.status === "inactive") {
    params.is_active = false
  }
  if (options.filters.includedInNetWorthOnly) {
    params.include_in_net_worth = true
  }
  const trimmedSearch = options.searchQuery.trim()
  if (trimmedSearch) {
    params.q = trimmedSearch
  }
  return params
}

export const paginateAccountItems = <T>(
  items: readonly T[],
  requestedPage: number,
  requestedLimit: number,
): {
  items: T[]
  page: number
  limit: number
  total: number
  totalPages: number
} => {
  const limit = Math.max(1, Math.trunc(requestedLimit) || 10)
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / limit))
  const page = Math.min(Math.max(1, Math.trunc(requestedPage) || 1), totalPages)
  const start = (page - 1) * limit
  return {
    items: items.slice(start, start + limit),
    page,
    limit,
    total,
    totalPages,
  }
}
