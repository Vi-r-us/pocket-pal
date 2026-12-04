import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { AccountListItem } from "@/types/account"
import { DEFAULT_ACCOUNT_FILTERS } from "@/features/accounts/types"
import {
  BALANCE_PRIVACY_MASK,
  buildAccountFilterChips,
  buildAccountsWorkspaceQueryParams,
  buildAvailableCurrencyOptions,
  deriveAssetDistribution,
  derivePortfolioMetrics,
  filterAndSortAccounts,
  formatAccountAmountOrMask,
  formatAccountMinorCurrency,
  formatMinorToDecimalInput,
  getAccountAppliedFilterCount,
  getAccountBalancePresentation,
  getCreditUtilization,
  groupAccounts,
  paginateAccountItems,
  parseDecimalToAccountMinor,
} from "@/features/accounts/utils/portfolio"
import {
  buildAccountUpsertPayload,
  buildInitialAccountWizardState,
  computeOpeningBalanceShiftPreview,
  isAccountWizardDirty,
  validateAccountWizardStep,
} from "@/features/accounts/utils/wizard"

function makeAccount(overrides: Partial<AccountListItem> = {}): AccountListItem {
  return {
    account_id: overrides.account_id ?? 1,
    name: overrides.name ?? "Everyday Checking",
    type: overrides.type ?? "bank",
    currency_code: overrides.currency_code ?? "INR",
    balance_minor: overrides.balance_minor ?? 100000,
    opening_balance_minor: overrides.opening_balance_minor ?? 100000,
    institution_name:
      overrides.institution_name !== undefined
        ? overrides.institution_name
        : "Axis Bank",
    account_number_last4: overrides.account_number_last4 ?? "4920",
    notes: overrides.notes ?? null,
    include_in_net_worth: overrides.include_in_net_worth ?? true,
    display_order: overrides.display_order ?? 0,
    icon_key: overrides.icon_key ?? null,
    credit_limit_minor: overrides.credit_limit_minor ?? null,
    statement_day: overrides.statement_day ?? null,
    payment_due_day: overrides.payment_due_day ?? null,
    is_active: overrides.is_active ?? true,
    created_at: overrides.created_at ?? "2026-11-01T10:00:00.000Z",
    updated_at: overrides.updated_at ?? "2026-12-01T10:00:00.000Z",
    currency: overrides.currency ?? {
      code: overrides.currency_code ?? "INR",
      name: "Indian Rupee",
      symbol: "₹",
      minor_unit: 2,
    },
  }
}

describe("accounts v2 Phase 1 portfolio aggregation, filtering, privacy, and minor-unit math", () => {
  it("separates active tracked assets from credit-card liabilities and inactive accounts", () => {
    const accounts: AccountListItem[] = [
      makeAccount({ account_id: 1, type: "bank", balance_minor: 5560000 }),
      makeAccount({ account_id: 2, type: "savings", balance_minor: 4200000 }),
      makeAccount({ account_id: 3, type: "cash", balance_minor: 226000 }),
      makeAccount({
        account_id: 4,
        name: "HDFC Credit Card",
        type: "credit_card",
        balance_minor: -1800000,
        credit_limit_minor: 5000000,
      }),
      makeAccount({
        account_id: 5,
        name: "Closed Bank",
        type: "bank",
        balance_minor: 9999900,
        is_active: false,
      }),
    ]

    const summary = derivePortfolioMetrics(accounts)
    assert.equal(summary.scopeStatus, "single")
    assert.equal(summary.scopedCurrencyCode, "INR")
    assert.equal(summary.trackedAssetsMinor, 9986000)
    assert.equal(summary.savingsMinor, 4200000)
    assert.equal(summary.bankAndCashMinor, 5786000)
    assert.equal(summary.creditOutstandingMinor, 1800000)
    assert.equal(summary.activeAccountsCount, 4)
    assert.equal(summary.inactiveAccountsCount, 1)
    assert.equal(summary.scopedCreditCardsCount, 1)
    assert.equal(summary.hasActiveCashInScope, true)
    assert.equal(summary.savingsSharePercent, 42.1)

    const dist = deriveAssetDistribution(accounts, summary.scopedCurrencyCode)
    assert.equal(dist.totalPositiveAssetsMinor, 9986000)
    assert.equal(dist.excludedCreditCount, 1)
    assert.deepEqual(
      dist.segments.map((s) => [s.key, s.valueMinor]),
      [
        ["savings", 4200000],
        ["bank", 5560000],
        ["cash", 226000],
      ],
    )
  })

  it("prevents silent cross-currency summing and excludes overdrawn assets from distribution slices", () => {
    const accounts: AccountListItem[] = [
      makeAccount({ account_id: 1, type: "bank", currency_code: "INR", balance_minor: 500000 }),
      makeAccount({ account_id: 2, type: "bank", currency_code: "INR", balance_minor: -20000 }),
      makeAccount({
        account_id: 3,
        type: "savings",
        currency_code: "USD",
        balance_minor: 250000,
        currency: { code: "USD", name: "US Dollar", symbol: "$", minor_unit: 2 },
      }),
    ]

    const inrSummary = derivePortfolioMetrics(accounts, "INR")
    assert.equal(inrSummary.scopeStatus, "multi")
    assert.equal(inrSummary.scopedCurrencyCode, "INR")
    assert.deepEqual(inrSummary.availableCurrencies, ["INR", "USD"])
    assert.equal(inrSummary.trackedAssetsMinor, 480000)
    assert.equal(inrSummary.positiveAssetsMinor, 500000)
    assert.equal(inrSummary.hasOverdrawnAssetInScope, true)

    const dist = deriveAssetDistribution(accounts, "INR")
    assert.equal(dist.excludedOverdrawnCount, 1)
    assert.equal(dist.totalPositiveAssetsMinor, 500000)
    assert.equal(dist.segments.length, 1)
    assert.equal(dist.segments[0]?.sharePercent, 100)

    const usdSummary = derivePortfolioMetrics(accounts, "USD")
    assert.equal(usdSummary.scopedCurrencyCode, "USD")
    assert.equal(usdSummary.trackedAssetsMinor, 250000)
    assert.equal(usdSummary.savingsMinor, 250000)
  })

  it("supports zero-decimal currencies, signed negative opening balances, and lossless minor parsing", () => {
    assert.equal(parseDecimalToAccountMinor("1500", 0), 1500)
    assert.equal(parseDecimalToAccountMinor("1500.5", 0), null)
    assert.equal(parseDecimalToAccountMinor("-18000.50", 2, { allowNegative: true }), -1800050)
    assert.equal(parseDecimalToAccountMinor("-100", 2, { allowNegative: false }), null)
    assert.equal(parseDecimalToAccountMinor("19.99", 2), 1999)
    assert.equal(formatMinorToDecimalInput(-1800050, 2), "-18000.50")
    assert.equal(formatMinorToDecimalInput(1500, 0), "1500")
    assert.equal(formatAccountMinorCurrency(-50000, "INR", 2).startsWith("−"), true)
    assert.equal(
      buildAvailableCurrencyOptions([], "EUR")[0]?.code,
      "EUR",
    )
  })

  it("filters, searches, sorts, groups across the full portfolio, and builds synchronized filter chips", () => {
    const accounts: AccountListItem[] = [
      makeAccount({
        account_id: 1,
        name: "B Savings",
        type: "savings",
        institution_name: "ICICI",
        balance_minor: 50000,
        include_in_net_worth: true,
        display_order: 2,
      }),
      makeAccount({
        account_id: 2,
        name: "A Checking",
        type: "bank",
        institution_name: "HDFC",
        account_number_last4: "9012",
        balance_minor: 150000,
        include_in_net_worth: false,
        display_order: 1,
      }),
      makeAccount({
        account_id: 3,
        name: "Dormant Wallet",
        type: "cash",
        institution_name: null,
        balance_minor: 20000,
        is_active: false,
        display_order: 0,
      }),
    ]

    const defaultActive = filterAndSortAccounts(accounts, {
      typeFilter: "all",
      searchQuery: "",
      filters: DEFAULT_ACCOUNT_FILTERS,
    })
    assert.deepEqual(
      defaultActive.map((a) => a.account_id),
      [2, 1],
    )

    const netWorthGrouped = filterAndSortAccounts(accounts, {
      typeFilter: "all",
      searchQuery: "",
      filters: {
        status: "all",
        sort: "balance_asc",
        groupBy: "institution",
        includedInNetWorthOnly: true,
      },
    })
    assert.deepEqual(
      netWorthGrouped.map((a) => a.account_id),
      [3, 1],
    )

    const buckets = groupAccounts(netWorthGrouped, "institution")
    assert.deepEqual(
      buckets.map((b) => [b.label, b.items.length]),
      [
        ["ICICI", 1],
        ["No institution", 1],
      ],
    )

    const searchByLast4 = filterAndSortAccounts(accounts, {
      typeFilter: "all",
      searchQuery: "9012",
      filters: DEFAULT_ACCOUNT_FILTERS,
    })
    assert.deepEqual(
      searchByLast4.map((a) => a.account_id),
      [2],
    )

    const activeFilters = {
      status: "all" as const,
      sort: "name" as const,
      groupBy: "type" as const,
      includedInNetWorthOnly: true,
    }
    assert.equal(getAccountAppliedFilterCount(activeFilters), 4)
    const chips = buildAccountFilterChips({
      typeFilter: "bank",
      searchQuery: "Checking",
      filters: activeFilters,
    })
    assert.equal(chips.length, 6)
  })

  it("presents credit-card liability metrics and privacy masking accurately", () => {
    const card = makeAccount({
      account_id: 9,
      type: "credit_card",
      balance_minor: -1800000,
      credit_limit_minor: 5000000,
    })

    const presentation = getAccountBalancePresentation(card)
    assert.equal(presentation.label, "Outstanding liability")
    assert.equal(presentation.displayMinor, 1800000)
    assert.equal(presentation.isLiability, true)
    assert.equal(presentation.isNegative, true)

    const util = getCreditUtilization(card)
    assert.ok(util)
    assert.equal(util.usedMinor, 1800000)
    assert.equal(util.availableMinor, 3200000)
    assert.equal(util.utilizationPercent, 36)
    assert.equal(util.isOverLimit, false)

    assert.equal(
      formatAccountAmountOrMask(1800000, "INR", true),
      BALANCE_PRIVACY_MASK,
    )
    assert.equal(
      formatAccountAmountOrMask(1800000, "INR", false).includes("18,000.00"),
      true,
    )
  })

  it("builds server workspace query params, sorts by balance_desc/updated_desc, groups by type, and paginates accurately", () => {
    const queryParams = buildAccountsWorkspaceQueryParams({
      typeFilter: "savings",
      searchQuery: "  ICICI ",
      filters: {
        status: "inactive",
        sort: "updated_desc",
        groupBy: "type",
        includedInNetWorthOnly: true,
      },
    })
    assert.deepEqual(queryParams, {
      type: "savings",
      is_active: false,
      include_in_net_worth: true,
      q: "ICICI",
    })

    const accounts: AccountListItem[] = [
      makeAccount({
        account_id: 1,
        name: "Older Bank",
        type: "bank",
        balance_minor: 50000,
        updated_at: "2026-11-10T10:00:00.000Z",
      }),
      makeAccount({
        account_id: 2,
        name: "Newer Card",
        type: "credit_card",
        balance_minor: -12000,
        updated_at: "2026-12-03T10:00:00.000Z",
      }),
      makeAccount({
        account_id: 3,
        name: "Savings Plus",
        type: "savings",
        balance_minor: 200000,
        updated_at: "2026-11-25T10:00:00.000Z",
      }),
    ]

    const byBalanceDesc = filterAndSortAccounts(accounts, {
      typeFilter: "all",
      searchQuery: "",
      filters: { ...DEFAULT_ACCOUNT_FILTERS, sort: "balance_desc" },
    })
    assert.deepEqual(
      byBalanceDesc.map((a) => a.account_id),
      [3, 1, 2],
    )

    const byUpdatedDesc = filterAndSortAccounts(accounts, {
      typeFilter: "all",
      searchQuery: "",
      filters: { ...DEFAULT_ACCOUNT_FILTERS, sort: "updated_desc" },
    })
    assert.deepEqual(
      byUpdatedDesc.map((a) => a.account_id),
      [2, 3, 1],
    )

    const typeGroups = groupAccounts(byBalanceDesc, "type")
    assert.deepEqual(
      typeGroups.map((g) => g.label),
      ["Bank accounts", "Savings", "Credit cards"],
    )

    const paged = paginateAccountItems(byBalanceDesc, 2, 2)
    assert.equal(paged.page, 2)
    assert.equal(paged.total, 3)
    assert.equal(paged.totalPages, 2)
    assert.deepEqual(
      paged.items.map((a) => a.account_id),
      [2],
    )
  })

  it("validates 3-step account wizard inputs, opening-balance delta previews, dirty state, and credit payloads", () => {
    const initial = buildInitialAccountWizardState("create", null, "JPY", 3)
    assert.equal(initial.currencyCode, "JPY")
    assert.equal(initial.openingBalanceMajor, "0")
    assert.equal(initial.displayOrder, "3")
    assert.equal(isAccountWizardDirty(initial, initial), false)

    const emptyNameErr = validateAccountWizardStep("details", initial, 0)
    assert.equal(emptyNameErr, "Account name is required.")

    const invalidLast4Err = validateAccountWizardStep(
      "details",
      { ...initial, name: "Travel Yen", accountNumberLast4: "12" },
      0,
    )
    assert.equal(
      invalidLast4Err,
      "Account number last 4 must be exactly 4 digits.",
    )

    const zeroDecimalBadOpening = validateAccountWizardStep(
      "financial",
      { ...initial, name: "Travel Yen", openingBalanceMajor: "12.5" },
      0,
    )
    assert.match(zeroDecimalBadOpening ?? "", /zero-decimal/)

    const existingCard = makeAccount({
      account_id: 14,
      name: "HDFC Regalia",
      type: "credit_card",
      currency_code: "INR",
      opening_balance_minor: -500000,
      balance_minor: -820000,
      credit_limit_minor: 5000000,
      statement_day: 12,
      payment_due_day: 28,
    })

    const editInit = buildInitialAccountWizardState("edit", existingCard)
    assert.equal(editInit.openingBalanceMajor, "-5000.00")
    assert.equal(editInit.creditLimitMajor, "50000.00")

    const modifiedEdit = {
      ...editInit,
      openingBalanceMajor: "-6500.00",
      paymentDueDay: "30",
    }
    assert.equal(isAccountWizardDirty(modifiedEdit, editInit), true)

    const shiftPreview = computeOpeningBalanceShiftPreview(
      "edit",
      existingCard,
      modifiedEdit,
      2,
    )
    assert.ok(shiftPreview)
    assert.equal(shiftPreview.hasShift, true)
    assert.equal(shiftPreview.openingDeltaMinor, -150000)
    assert.equal(shiftPreview.projectedBalanceMinor, -970000)

    const payload = buildAccountUpsertPayload("edit", modifiedEdit, 2)
    assert.equal(payload.opening_balance_minor, -650000)
    assert.equal(payload.credit_limit_minor, 5000000)
    assert.equal(payload.statement_day, 12)
    assert.equal(payload.payment_due_day, 30)
  })

  it("handles empty portfolio, single bank account without credit cards, and credit-card overpayment safely", () => {
    const empty = derivePortfolioMetrics([])
    assert.equal(empty.scopeStatus, "empty")
    assert.equal(empty.scopedCurrencyCode, null)
    assert.equal(empty.trackedAssetsMinor, 0)
    assert.equal(empty.creditOutstandingMinor, 0)

    const singleBank = derivePortfolioMetrics([
      makeAccount({ account_id: 21, type: "bank", balance_minor: 75000 }),
    ])
    assert.equal(singleBank.scopeStatus, "single")
    assert.equal(singleBank.hasActiveCashInScope, false)
    assert.equal(singleBank.scopedCreditCardsCount, 0)
    assert.equal(singleBank.bankAndCashMinor, 75000)

    const overpaidCard = makeAccount({
      account_id: 22,
      type: "credit_card",
      balance_minor: 15000,
      credit_limit_minor: 500000,
    })
    const overpaidSummary = derivePortfolioMetrics([overpaidCard])
    assert.equal(overpaidSummary.creditOutstandingMinor, 0)
    assert.equal(overpaidSummary.hasCreditOverpaymentInScope, true)
    assert.equal(overpaidSummary.trackedAssetsMinor, 0)

    const overpaidPres = getAccountBalancePresentation(overpaidCard)
    assert.equal(overpaidPres.label, "Credit balance")
    assert.equal(overpaidPres.isLiability, false)

    const overpaidUtil = getCreditUtilization(overpaidCard)
    assert.ok(overpaidUtil)
    assert.equal(overpaidUtil.usedMinor, 0)
    assert.equal(overpaidUtil.availableMinor, 515000)
  })
})
