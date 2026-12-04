import type { AccountListItem, AccountType } from "@/types/account"

export type AccountTypeFilter = "all" | AccountType
export type AccountStatusFilter = "active" | "inactive" | "all"
export type AccountSortOption =
  | "display_order"
  | "name"
  | "balance_desc"
  | "balance_asc"
  | "updated_desc"
export type AccountGroupBy = "none" | "type" | "institution"
export type AccountViewMode = "cards" | "table"

export type AccountFiltersState = {
  status: AccountStatusFilter
  sort: AccountSortOption
  groupBy: AccountGroupBy
  includedInNetWorthOnly: boolean
}

export const DEFAULT_ACCOUNT_FILTERS: AccountFiltersState = {
  status: "active",
  sort: "display_order",
  groupBy: "none",
  includedInNetWorthOnly: false,
}

export type AccountActiveFilterChipKey =
  | "type"
  | "status"
  | "includedInNetWorthOnly"
  | "groupBy"
  | "sort"
  | "search"

export type AccountActiveFilterChip = {
  key: AccountActiveFilterChipKey
  label: string
  valueLabel: string
}

export type PortfolioCurrencyScopeStatus = "empty" | "single" | "multi"

export type AssetDistributionSegment = {
  key: Exclude<AccountType, "credit_card">
  label: string
  valueMinor: number
  sharePercent: number
  colorVar: string
  accountCount: number
}

export type PortfolioMetricsSummary = {
  scopeStatus: PortfolioCurrencyScopeStatus
  scopedCurrencyCode: string | null
  scopedMinorUnit: number
  availableCurrencies: string[]
  totalAccountsCount: number
  activeAccountsCount: number
  inactiveAccountsCount: number
  netWorthIncludedActiveCount: number
  scopedActiveAccountsCount: number
  scopedAssetAccountsCount: number
  scopedSavingsAccountsCount: number
  scopedBankAndCashAccountsCount: number
  scopedCreditCardsCount: number
  hasActiveCashInScope: boolean
  hasOverdrawnAssetInScope: boolean
  hasCreditOverpaymentInScope: boolean
  trackedAssetsMinor: number
  positiveAssetsMinor: number
  savingsMinor: number
  savingsSharePercent: number
  bankAndCashMinor: number
  creditOutstandingMinor: number
}

export type AssetDistributionSummary = {
  currencyCode: string | null
  minorUnit: number
  totalPositiveAssetsMinor: number
  positiveAssetCount: number
  excludedOverdrawnCount: number
  excludedCreditCount: number
  segments: AssetDistributionSegment[]
}

export type AccountGroupBucket = {
  key: string
  label: string
  items: AccountListItem[]
}

export type CreditUtilizationSummary = {
  usedMinor: number
  overpaymentMinor: number
  limitMinor: number | null
  availableMinor: number | null
  utilizationPercent: number | null
  isOverLimit: boolean
}

export type AccountCurrencyOption = {
  code: string
  name: string
  symbol: string
  minor_unit: number
}
