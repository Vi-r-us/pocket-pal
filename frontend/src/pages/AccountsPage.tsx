import { useCallback, useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { Eye, EyeOff, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  APP_HEADER_PRIMARY_ACTION_EVENT,
  type AppHeaderPrimaryActionDetail,
} from "@/constants/headerActions"
import { usePageHeaderControls } from "@/contexts/PageHeaderControlsContext"
import { useCreateSession } from "@/features/create"
import {
  AccountInspectorSheet,
  AccountsDistributionCard,
  AccountsFiltersSheet,
  AccountStatusConfirmModal,
  AccountsSummaryGrid,
  AccountsWorkspace,
  AccountWizardModal,
  BalanceHistoryCard,
  BillingInsightsStrip,
  CardTransactionModal,
  ConfirmReconcileModal,
  CreditCardCenter,
  MonthlyCardFlowSection,
  PayCardSheet,
  RecordStatementSheet,
  StatementDetailSheet,
  UpcomingDuesRibbon,
  type AccountModalMode,
  type CardTransactionKind,
  type InspectorTab,
  type ReconcileTarget,
} from "@/features/accounts/components"
import {
  fetchBalanceHistoryAnalytics,
  fetchSpendingVsRepaymentAnalytics,
} from "@/features/accounts/api/analytics"
import { fetchPortfolioBillingOverview } from "@/features/accounts/api/billing"
import { fetchCreditCardSummary } from "@/features/accounts/api/creditCard"
import {
  DEFAULT_ACCOUNT_FILTERS,
  type AccountActiveFilterChipKey,
  type AccountFiltersState,
  type AccountSortOption,
  type AccountTypeFilter,
  type AccountViewMode,
} from "@/features/accounts/types"
import {
  buildAccountFilterChips,
  buildAccountsWorkspaceQueryParams,
  deriveAssetDistribution,
  derivePortfolioMetrics,
  filterAndSortAccounts,
  formatAccountMinorCurrency,
  getAccountAppliedFilterCount,
  getAccountMinorExponent,
  groupAccounts,
} from "@/features/accounts/utils/portfolio"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { api } from "@/lib/api"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import { usePrefsStore } from "@/stores/usePrefsStore"
import type {
  AccountBalanceSyncAllResult,
  AccountBalanceSyncResult,
  AccountListItem,
  AccountType,
  ApiSuccess,
  BalanceHistoryRange,
  CreditCardStatement,
} from "@/types/account"

export const AccountsPage = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isMobileViewport = useMediaQuery("(max-width: 767px)")

  const displayCurrency = usePrefsStore((state) => state.displayCurrency)
  const { openCreate, subscribeCreateSuccess } = useCreateSession()
  const hideAccountBalances = usePrefsStore(
    (state) => state.hideAccountBalances,
  )
  const toggleHideAccountBalances = usePrefsStore(
    (state) => state.toggleHideAccountBalances,
  )
  const accountViewMode = usePrefsStore((state) => state.accountViewMode)
  const setAccountViewMode = usePrefsStore((state) => state.setAccountViewMode)

  const [selectedCurrencyCode, setSelectedCurrencyCode] = useState<
    string | null
  >(null)
  const [typeFilter, setTypeFilter] = useState<AccountTypeFilter>("all")
  const [searchInput, setSearchInput] = useState("")
  const [debouncedSearch, setDebouncedSearch] = useState("")
  const [filters, setFilters] = useState<AccountFiltersState>(
    DEFAULT_ACCOUNT_FILTERS,
  )
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [mobileVisibleCount, setMobileVisibleCount] = useState(6)

  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false)
  const [filterDrawerKey, setFilterDrawerKey] = useState(0)

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(
    null,
  )
  const [isInspectorOpen, setIsInspectorOpen] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("overview")
  const [inspectorKey, setInspectorKey] = useState(0)

  const [selectedCreditCardId, setSelectedCreditCardId] = useState<
    number | null
  >(null)
  const [payCardTarget, setPayCardTarget] = useState<AccountListItem | null>(
    null,
  )
  const [payCardTargetStatement, setPayCardTargetStatement] =
    useState<CreditCardStatement | null>(null)
  const [payCardOpen, setPayCardOpen] = useState(false)
  const [payCardKey, setPayCardKey] = useState(0)

  const [recordStatementCard, setRecordStatementCard] =
    useState<AccountListItem | null>(null)
  const [recordStatementMode, setRecordStatementMode] = useState<
    "create" | "edit"
  >("create")
  const [statementToEdit, setStatementToEdit] =
    useState<CreditCardStatement | null>(null)
  const [recordStatementOpen, setRecordStatementOpen] = useState(false)
  const [recordStatementKey, setRecordStatementKey] = useState(0)

  const [detailStatementCard, setDetailStatementCard] =
    useState<AccountListItem | null>(null)
  const [detailStatementId, setDetailStatementId] = useState<number | null>(
    null,
  )
  const [detailStatementOpen, setDetailStatementOpen] = useState(false)

  const [flowMonths, setFlowMonths] = useState<3 | 6 | 12>(6)
  const [flowCardId, setFlowCardId] = useState<number | null>(null)
  const [historyScope, setHistoryScope] = useState<"portfolio" | "account">(
    "portfolio",
  )
  const [historyAccountId, setHistoryAccountId] = useState<number | null>(null)
  const [historyRange, setHistoryRange] = useState<BalanceHistoryRange>("3m")

  const [cardTxTarget, setCardTxTarget] = useState<AccountListItem | null>(null)
  const [cardTxKind, setCardTxKind] = useState<CardTransactionKind>("purchase")
  const [cardTxOpen, setCardTxOpen] = useState(false)
  const [cardTxKey, setCardTxKey] = useState(0)

  const [wizardOpen, setWizardOpen] = useState(false)
  const [wizardMode, setWizardMode] = useState<AccountModalMode>("create")
  const [wizardDefaultType, setWizardDefaultType] =
    useState<AccountType>("bank")
  const [wizardAccount, setWizardAccount] = useState<AccountListItem | null>(
    null,
  )
  const [wizardKey, setWizardKey] = useState(0)

  const [statusTarget, setStatusTarget] = useState<AccountListItem | null>(null)
  const [statusError, setStatusError] = useState("")

  const [reconcileTarget, setReconcileTarget] =
    useState<ReconcileTarget | null>(null)
  const [reconcileError, setReconcileError] = useState("")

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput)
    }, 220)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const portfolioQuery = useQuery({
    queryKey: ["accounts", "portfolio"],
    queryFn: async () => {
      const response = await api.get<ApiSuccess<AccountListItem[]>>("/accounts")
      return Array.isArray(response.data) ? response.data : []
    },
  })

  const workspaceServerParams = useMemo(
    () =>
      buildAccountsWorkspaceQueryParams({
        typeFilter,
        searchQuery: debouncedSearch,
        filters,
      }),
    [debouncedSearch, filters, typeFilter],
  )

  const workspaceQuery = useQuery({
    queryKey: ["accounts", "workspace", workspaceServerParams],
    queryFn: async () => {
      const response = await api.get<ApiSuccess<AccountListItem[]>>(
        "/accounts",
        {
          params: workspaceServerParams,
        },
      )
      return Array.isArray(response.data) ? response.data : []
    },
    placeholderData: keepPreviousData,
  })

  const portfolioAccounts = useMemo(
    () => portfolioQuery.data ?? [],
    [portfolioQuery.data],
  )

  const creditCardAccounts = useMemo(
    () => portfolioAccounts.filter((item) => item.type === "credit_card"),
    [portfolioAccounts],
  )

  const activeCreditCard = useMemo(
    () =>
      (selectedCreditCardId !== null
        ? creditCardAccounts.find(
            (item) => item.account_id === selectedCreditCardId,
          )
        : null) ??
      creditCardAccounts.find((item) => item.is_active) ??
      creditCardAccounts[0] ??
      null,
    [creditCardAccounts, selectedCreditCardId],
  )

  const creditSummaryQuery = useQuery({
    queryKey: ["accounts", "credit-summary", activeCreditCard?.account_id],
    queryFn: () => fetchCreditCardSummary(activeCreditCard!.account_id),
    enabled: Boolean(activeCreditCard?.account_id),
  })

  const workspaceSourceAccounts = useMemo(() => {
    if (workspaceQuery.data) {
      return workspaceQuery.data
    }
    return portfolioAccounts
  }, [portfolioAccounts, workspaceQuery.data])

  const metrics = useMemo(
    () =>
      derivePortfolioMetrics(
        portfolioAccounts,
        selectedCurrencyCode,
        displayCurrency,
      ),
    [displayCurrency, portfolioAccounts, selectedCurrencyCode],
  )

  const billingOverviewQuery = useQuery({
    queryKey: ["accounts", "billing-overview", metrics.scopedCurrencyCode],
    queryFn: () => fetchPortfolioBillingOverview(metrics.scopedCurrencyCode),
    enabled: portfolioAccounts.length > 0,
  })

  const spendingVsRepaymentQuery = useQuery({
    queryKey: [
      "accounts",
      "analytics",
      "spending-vs-repayment",
      metrics.scopedCurrencyCode,
      flowMonths,
      flowCardId,
    ],
    queryFn: () =>
      fetchSpendingVsRepaymentAnalytics({
        currencyCode: metrics.scopedCurrencyCode,
        months: flowMonths,
        accountId: flowCardId,
      }),
    enabled: creditCardAccounts.length > 0,
  })

  const balanceHistoryQuery = useQuery({
    queryKey: [
      "accounts",
      "analytics",
      "balance-history",
      historyScope,
      historyAccountId,
      metrics.scopedCurrencyCode,
      historyRange,
    ],
    queryFn: () =>
      fetchBalanceHistoryAnalytics({
        scope: historyScope,
        accountId: historyAccountId,
        currencyCode: metrics.scopedCurrencyCode,
        range: historyRange,
      }),
    enabled: portfolioAccounts.length > 0,
  })

  const payCardSummaryQuery = useQuery({
    queryKey: ["accounts", "credit-summary", payCardTarget?.account_id],
    queryFn: () => fetchCreditCardSummary(payCardTarget!.account_id),
    enabled: payCardOpen && Boolean(payCardTarget?.account_id),
  })

  const distribution = useMemo(
    () => deriveAssetDistribution(portfolioAccounts, metrics.scopedCurrencyCode),
    [metrics.scopedCurrencyCode, portfolioAccounts],
  )

  const filteredAccounts = useMemo(
    () =>
      filterAndSortAccounts(workspaceSourceAccounts, {
        typeFilter,
        searchQuery: searchInput,
        filters,
      }),
    [filters, searchInput, typeFilter, workspaceSourceAccounts],
  )

  const groupedBuckets = useMemo(
    () => groupAccounts(filteredAccounts, filters.groupBy),
    [filteredAccounts, filters.groupBy],
  )

  const appliedFilterCount = useMemo(
    () => getAccountAppliedFilterCount(filters),
    [filters],
  )

  const activeFilterChips = useMemo(
    () =>
      buildAccountFilterChips({
        typeFilter,
        searchQuery: searchInput,
        filters,
      }),
    [filters, searchInput, typeFilter],
  )

  const inspectedAccount = useMemo(
    () =>
      selectedAccountId !== null
        ? portfolioAccounts.find(
            (account) => account.account_id === selectedAccountId,
          ) ??
          filteredAccounts.find(
            (account) => account.account_id === selectedAccountId,
          ) ??
          null
        : null,
    [filteredAccounts, portfolioAccounts, selectedAccountId],
  )

  const invalidateRelatedCaches = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
      queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      queryClient.invalidateQueries({ queryKey: ["budgets"] }),
    ])
  }, [queryClient])

  const handleOpenCreateWizard = useCallback(
    (presetType: AccountType = "bank") => {
      setIsInspectorOpen(false)
      openCreate("account", {
        source: "page-primary",
        defaultAccountType: presetType,
        preferredCurrencyCode: displayCurrency,
      })
    },
    [displayCurrency, openCreate],
  )

  useEffect(
    () =>
      subscribeCreateSuccess((outcome) => {
        if (outcome.kind === "account" && outcome.accountId) {
          setSelectedAccountId(outcome.accountId)
        }
      }),
    [subscribeCreateSuccess],
  )

  const handleOpenEditWizard = useCallback((account: AccountListItem) => {
    setIsInspectorOpen(false)
    setWizardMode("edit")
    setWizardDefaultType(account.type)
    setWizardAccount(account)
    setWizardKey((current) => current + 1)
    setWizardOpen(true)
  }, [])

  const handleOpenPayCard = useCallback(
    (card: AccountListItem, targetStatement: CreditCardStatement | null = null) => {
      setIsInspectorOpen(false)
      setDetailStatementOpen(false)
      setSelectedCreditCardId(card.account_id)
      setPayCardTarget(card)
      setPayCardTargetStatement(targetStatement ?? null)
      setPayCardKey((current) => current + 1)
      setPayCardOpen(true)
    },
    [],
  )

  const handleOpenRecordStatement = useCallback(
    (card: AccountListItem, statement: CreditCardStatement | null = null) => {
      setDetailStatementOpen(false)
      setSelectedCreditCardId(card.account_id)
      setRecordStatementCard(card)
      setRecordStatementMode(statement ? "edit" : "create")
      setStatementToEdit(statement)
      setRecordStatementKey((current) => current + 1)
      setRecordStatementOpen(true)
    },
    [],
  )

  const handleOpenViewStatement = useCallback(
    (card: AccountListItem, statementIdOrObj: CreditCardStatement | number) => {
      const stmtId =
        typeof statementIdOrObj === "number"
          ? statementIdOrObj
          : statementIdOrObj.statement_id
      setSelectedCreditCardId(card.account_id)
      setDetailStatementCard(card)
      setDetailStatementId(stmtId)
      setDetailStatementOpen(true)
    },
    [],
  )

  const handleExploreMonthInTransactions = useCallback(
    (yyyyMm: number, cardId?: number | null) => {
      const params = new URLSearchParams({ yyyy_mm: String(yyyyMm) })
      if (cardId) {
        params.set("account_id", String(cardId))
      }
      navigate(`/transactions?${params.toString()}`)
    },
    [navigate],
  )

  const handleOpenCardTransaction = useCallback(
    (card: AccountListItem, kind: CardTransactionKind) => {
      setIsInspectorOpen(false)
      setSelectedCreditCardId(card.account_id)
      setCardTxTarget(card)
      setCardTxKind(kind)
      setCardTxKey((current) => current + 1)
      setCardTxOpen(true)
    },
    [],
  )

  useEffect(() => {
    const handleHeaderPrimaryAction = (event: Event) => {
      const customEvent = event as CustomEvent<AppHeaderPrimaryActionDetail>
      if (customEvent.detail?.actionKey === "create-account") {
        handleOpenCreateWizard()
      }
    }

    window.addEventListener(
      APP_HEADER_PRIMARY_ACTION_EVENT,
      handleHeaderPrimaryAction,
    )
    return () => {
      window.removeEventListener(
        APP_HEADER_PRIMARY_ACTION_EVENT,
        handleHeaderPrimaryAction,
      )
    }
  }, [handleOpenCreateWizard])

  const handleOpenReconcileAll = useCallback(() => {
    setReconcileError("")
    const activeAccounts = portfolioAccounts.filter((item) => item.is_active)
    setReconcileTarget({
      scope: "all",
      activeCount: activeAccounts.length,
      includesCreditCards: activeAccounts.some(
        (item) => item.type === "credit_card",
      ),
    })
  }, [portfolioAccounts])

  const handleOpenReconcileSingle = useCallback((account: AccountListItem) => {
    setReconcileError("")
    setReconcileTarget({ scope: "single", account })
  }, [])

  const accountsHeaderControls = useMemo(
    () => ({
      toolbar: (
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
          <span className="truncate">
            {hideAccountBalances ? "Show balances" : "Hide balances"}
          </span>
        </Button>
      ),
      overflowActions: [
        {
          id: "reconcile-balances",
          label: "Reconcile balances",
          icon: RefreshCw,
          onSelect: handleOpenReconcileAll,
        },
      ],
    }),
    [
      handleOpenReconcileAll,
      hideAccountBalances,
      toggleHideAccountBalances,
    ],
  )

  usePageHeaderControls(accountsHeaderControls)

  const reconcileMutation = useMutation({
    mutationFn: async (target: ReconcileTarget) => {
      if (target.scope === "all") {
        const res = await api.post<ApiSuccess<AccountBalanceSyncAllResult>>(
          "/accounts/sync-balances",
        )
        return { kind: "all" as const, data: res.data }
      }
      const res = await api.post<ApiSuccess<AccountBalanceSyncResult>>(
        `/accounts/${target.account.account_id}/sync-balance`,
      )
      return {
        kind: "single" as const,
        account: target.account,
        data: res.data,
      }
    },
    onSuccess: async (outcome) => {
      setReconcileTarget(null)
      setReconcileError("")
      await invalidateRelatedCaches()

      if (outcome.kind === "all") {
        const checked = outcome.data?.accounts_checked ?? 0
        const adjusted = outcome.data?.accounts_adjusted ?? 0
        toast.success(
          adjusted > 0
            ? `Reconciled ${checked} ${
                checked === 1 ? "account" : "accounts"
              } · ${adjusted} updated from recorded transactions`
            : `Reconciled ${checked} ${
                checked === 1 ? "account" : "accounts"
              } · all match recorded transactions`,
        )
        return
      }

      const result = outcome.data
      if (result?.adjusted) {
        const minorUnit = getAccountMinorExponent(
          outcome.account.currency_code,
          outcome.account,
        )
        const updatedText = hideAccountBalances
          ? "updated balance"
          : formatAccountMinorCurrency(
              result.computed_balance_minor,
              outcome.account.currency_code,
              minorUnit,
            )
        toast.success(
          `${outcome.account.name} reconciled to ${updatedText} from recorded movements.`,
        )
      } else {
        toast.success(
          `${outcome.account.name} already matches its opening balance and recorded transactions.`,
        )
      }
    },
    onError: (error) => {
      setReconcileError(
        getInlineErrorMessage(error, "Could not reconcile account balances"),
      )
    },
  })

  const statusMutation = useMutation({
    mutationFn: async (account: AccountListItem) => {
      await api.patch(`/accounts/${account.account_id}`, {
        is_active: !account.is_active,
      })
      return account
    },
    onSuccess: async (updatedAccount) => {
      setStatusTarget(null)
      setStatusError("")
      await invalidateRelatedCaches()
      toast.success(
        updatedAccount.is_active
          ? `${updatedAccount.name} deactivated`
          : `${updatedAccount.name} activated`,
      )
    },
    onError: (error) => {
      setStatusError(
        getInlineErrorMessage(error, "Could not update account status"),
      )
    },
  })

  const handleConfirmReconcile = () => {
    if (!reconcileTarget || reconcileMutation.isPending) return
    reconcileMutation.mutate(reconcileTarget)
  }

  const handleConfirmToggleStatus = () => {
    if (!statusTarget || statusMutation.isPending) return
    statusMutation.mutate(statusTarget)
  }

  const handleDistributionTypeSelect = (type: AccountType) => {
    setTypeFilter(type)
    setFilters((prev) => ({ ...prev, status: "active" }))
    setPage(1)
    setMobileVisibleCount(6)

    const target = document.getElementById("accounts-workspace-section")
    if (target && typeof target.scrollIntoView === "function") {
      const reduceMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      target.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      })
    }
  }

  const handleTypeFilterChange = (next: AccountTypeFilter) => {
    setTypeFilter(next)
    setPage(1)
    setMobileVisibleCount(6)
  }

  const handleSearchChange = (value: string) => {
    setSearchInput(value)
    setPage(1)
    setMobileVisibleCount(6)
  }

  const handleApplyFilters = (nextFilters: AccountFiltersState) => {
    setFilters(nextFilters)
    setPage(1)
    setMobileVisibleCount(6)
  }

  const handleSortChange = (nextSort: AccountSortOption) => {
    setFilters((prev) => ({ ...prev, sort: nextSort }))
    setPage(1)
  }

  const handleRemoveChip = (key: AccountActiveFilterChipKey) => {
    if (key === "type") setTypeFilter("all")
    else if (key === "search") {
      setSearchInput("")
      setDebouncedSearch("")
    } else if (key === "status") {
      setFilters((prev) => ({ ...prev, status: DEFAULT_ACCOUNT_FILTERS.status }))
    } else if (key === "includedInNetWorthOnly") {
      setFilters((prev) => ({
        ...prev,
        includedInNetWorthOnly: DEFAULT_ACCOUNT_FILTERS.includedInNetWorthOnly,
      }))
    } else if (key === "groupBy") {
      setFilters((prev) => ({ ...prev, groupBy: DEFAULT_ACCOUNT_FILTERS.groupBy }))
    } else if (key === "sort") {
      setFilters((prev) => ({ ...prev, sort: DEFAULT_ACCOUNT_FILTERS.sort }))
    }
    setPage(1)
    setMobileVisibleCount(6)
  }

  const handleResetAllFilters = () => {
    setTypeFilter("all")
    setSearchInput("")
    setDebouncedSearch("")
    setFilters(DEFAULT_ACCOUNT_FILTERS)
    setPage(1)
    setMobileVisibleCount(6)
  }

  const handleInspectAccount = (
    account: AccountListItem,
    tab: InspectorTab = "overview",
  ) => {
    setSelectedAccountId(account.account_id)
    setInspectorTab(tab)
    setInspectorKey((current) => current + 1)
    setIsInspectorOpen(true)
  }

  const handleRequestToggleActive = (account: AccountListItem) => {
    setStatusError("")
    setStatusTarget(account)
  }

  const handleViewInTransactions = (account: AccountListItem) => {
    setIsInspectorOpen(false)
    navigate(`/transactions?account_id=${account.account_id}`)
  }

  const handleWizardSaved = async (
    savedAccount: AccountListItem | null,
    mode: AccountModalMode,
  ) => {
    await invalidateRelatedCaches()
    if (savedAccount) {
      setSelectedAccountId(savedAccount.account_id)
    }
    toast.success(mode === "edit" ? "Account updated" : "Account created")
  }

  const workspaceErrorMessage = workspaceQuery.isError
    ? getInlineErrorMessage(
        workspaceQuery.error,
        "Could not fetch accounts",
      )
    : portfolioQuery.isError
      ? getInlineErrorMessage(
          portfolioQuery.error,
          "Could not fetch accounts",
        )
      : ""

  const reconcilingAccountId =
    reconcileMutation.isPending && reconcileTarget?.scope === "single"
      ? reconcileTarget.account.account_id
      : null

  return (
    <div className="col-span-full flex flex-col gap-5 pb-8">
      <div className="order-1">
        <UpcomingDuesRibbon
          overview={billingOverviewQuery.data}
          hideBalances={hideAccountBalances}
          onViewStatement={(statement) => {
            const card = creditCardAccounts.find(
              (c) => c.account_id === statement.account_id,
            )
            if (card) handleOpenViewStatement(card, statement)
          }}
          onPayStatement={(statement) => {
            const card = creditCardAccounts.find(
              (c) => c.account_id === statement.account_id,
            )
            if (card) handleOpenPayCard(card, statement)
          }}
        />
      </div>

      <div className="order-2">
        <AccountsSummaryGrid
          metrics={metrics}
          isLoading={portfolioQuery.isLoading}
          hideBalances={hideAccountBalances}
          onSelectCurrency={setSelectedCurrencyCode}
        />
      </div>

      <div className="order-4 md:order-3">
        <CreditCardCenter
          cards={creditCardAccounts}
          selectedCard={activeCreditCard}
          summaryData={creditSummaryQuery.data ?? null}
          billingOverview={billingOverviewQuery.data ?? null}
          isLoadingSummary={creditSummaryQuery.isLoading}
          hideBalances={hideAccountBalances}
          onSelectCard={(accountId) => setSelectedCreditCardId(accountId)}
          onPayCard={handleOpenPayCard}
          onRecordPurchase={(card) => handleOpenCardTransaction(card, "purchase")}
          onRecordRefund={(card) => handleOpenCardTransaction(card, "refund")}
          onInspectCard={(card, tab = "overview") =>
            handleInspectAccount(card, tab)
          }
          onRecordStatement={(card) => handleOpenRecordStatement(card)}
          onViewStatement={(card, stmt) => handleOpenViewStatement(card, stmt)}
          onAddCreditCard={() => handleOpenCreateWizard("credit_card")}
        />
      </div>

      <div id="accounts-workspace-section" className="order-3 md:order-4">
        <AccountsWorkspace
          filteredAccounts={filteredAccounts}
          groupedBuckets={groupedBuckets}
          totalAccountsCount={metrics.totalAccountsCount}
          activeAccountsCount={metrics.activeAccountsCount}
          isLoading={portfolioQuery.isLoading || workspaceQuery.isLoading}
          errorMessage={workspaceErrorMessage}
          typeFilter={typeFilter}
          searchQuery={searchInput}
          filters={filters}
          viewMode={accountViewMode as AccountViewMode}
          isMobileViewport={isMobileViewport}
          appliedFilterCount={appliedFilterCount}
          activeFilterChips={activeFilterChips}
          isFilterDrawerOpen={isFilterSheetOpen}
          selectedAccountId={selectedAccountId}
          reconcilingAccountId={reconcilingAccountId}
          hideBalances={hideAccountBalances}
          page={page}
          limit={limit}
          mobileVisibleCount={mobileVisibleCount}
          onTypeFilterChange={handleTypeFilterChange}
          onSearchChange={handleSearchChange}
          onViewModeChange={setAccountViewMode}
          onOpenFilters={() => {
            setFilterDrawerKey((current) => current + 1)
            setIsFilterSheetOpen(true)
          }}
          onSortChange={handleSortChange}
          onRemoveChip={handleRemoveChip}
          onResetAllFilters={handleResetAllFilters}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit)
            setPage(1)
          }}
          onShowMoreMobile={() =>
            setMobileVisibleCount((current) => current + 6)
          }
          onInspect={handleInspectAccount}
          onEdit={handleOpenEditWizard}
          onToggleActive={handleRequestToggleActive}
          onReconcileBalance={handleOpenReconcileSingle}
          onCreateAccount={handleOpenCreateWizard}
          onRetry={() => {
            void portfolioQuery.refetch()
            void workspaceQuery.refetch()
          }}
        />
      </div>

      {creditCardAccounts.length > 0 ? (
        <div className="order-5">
          <MonthlyCardFlowSection
            data={spendingVsRepaymentQuery.data}
            isLoading={spendingVsRepaymentQuery.isLoading}
            isError={spendingVsRepaymentQuery.isError}
            months={flowMonths}
            onMonthsChange={setFlowMonths}
            selectedCardId={flowCardId}
            onCardIdChange={setFlowCardId}
            cards={creditCardAccounts}
            hideBalances={hideAccountBalances}
            onExploreMonthInTransactions={handleExploreMonthInTransactions}
          />
        </div>
      ) : null}

      <div className="order-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <BalanceHistoryCard
          data={balanceHistoryQuery.data}
          isLoading={balanceHistoryQuery.isLoading}
          isError={balanceHistoryQuery.isError}
          scope={historyScope}
          accountId={historyAccountId}
          currencyCode={metrics.scopedCurrencyCode}
          range={historyRange}
          accounts={portfolioAccounts}
          hideBalances={hideAccountBalances}
          onScopeSelectionChange={(nextScope, nextId) => {
            setHistoryScope(nextScope)
            setHistoryAccountId(nextId)
          }}
          onRangeChange={setHistoryRange}
          onReconcileBalances={handleOpenReconcileAll}
        />

        <AccountsDistributionCard
          distribution={distribution}
          hasMultiCurrencyPortfolio={metrics.scopeStatus === "multi"}
          hideBalances={hideAccountBalances}
          onSelectAccountType={handleDistributionTypeSelect}
        />
      </div>

      {billingOverviewQuery.data?.insights?.length ? (
        <div className="order-7">
          <BillingInsightsStrip
            insights={billingOverviewQuery.data.insights}
            hideBalances={hideAccountBalances}
            onInspectStatement={(accId, stmtId) => {
              const card = creditCardAccounts.find((c) => c.account_id === accId)
              if (card) handleOpenViewStatement(card, stmtId)
            }}
            onFocusCard={(accId) => {
              const card = creditCardAccounts.find((c) => c.account_id === accId)
              if (card) handleInspectAccount(card, "bills")
            }}
          />
        </div>
      ) : null}

      <AccountsFiltersSheet
        key={filterDrawerKey}
        open={isFilterSheetOpen}
        onOpenChange={setIsFilterSheetOpen}
        appliedFilters={filters}
        onApplyFilters={handleApplyFilters}
      />

      <AccountInspectorSheet
        key={inspectorKey}
        open={isInspectorOpen}
        onOpenChange={setIsInspectorOpen}
        account={inspectedAccount}
        initialTab={inspectorTab}
        isLoadingPortfolio={portfolioQuery.isLoading}
        hideBalances={hideAccountBalances}
        reconcilingAccountId={reconcilingAccountId}
        onEdit={handleOpenEditWizard}
        onToggleActive={handleRequestToggleActive}
        onReconcileBalance={handleOpenReconcileSingle}
        onViewInTransactions={handleViewInTransactions}
        onPayCard={handleOpenPayCard}
        onRecordPurchase={(card) => handleOpenCardTransaction(card, "purchase")}
        onRecordRefund={(card) => handleOpenCardTransaction(card, "refund")}
        onRecordStatement={(card) => handleOpenRecordStatement(card)}
        onViewStatement={(card, stmt) => handleOpenViewStatement(card, stmt)}
        onReversedRepayment={() => {
          void invalidateRelatedCaches()
        }}
      />

      <PayCardSheet
        key={payCardKey}
        open={payCardOpen}
        onOpenChange={setPayCardOpen}
        card={payCardTarget}
        accounts={portfolioAccounts}
        billingSummary={
          payCardSummaryQuery.data?.billing_summary ??
          (payCardTarget?.account_id === activeCreditCard?.account_id
            ? creditSummaryQuery.data?.billing_summary
            : null) ??
          null
        }
        initialTargetStatement={payCardTargetStatement}
        onCompleted={() => {
          void invalidateRelatedCaches()
        }}
        onRefreshAccounts={() => {
          void invalidateRelatedCaches()
        }}
        onViewActivity={(card) => handleInspectAccount(card, "activity")}
      />

      <RecordStatementSheet
        key={recordStatementKey}
        open={recordStatementOpen}
        onOpenChange={setRecordStatementOpen}
        card={recordStatementCard}
        mode={recordStatementMode}
        statementToEdit={statementToEdit}
        onSaved={() => {
          void invalidateRelatedCaches()
        }}
      />

      <StatementDetailSheet
        open={detailStatementOpen}
        onOpenChange={setDetailStatementOpen}
        card={detailStatementCard}
        statementId={detailStatementId}
        hideBalances={hideAccountBalances}
        onPayStatement={(card, stmt) => handleOpenPayCard(card, stmt)}
        onEditStatement={(card, stmt) => handleOpenRecordStatement(card, stmt)}
        onDeletedStatement={() => {
          void invalidateRelatedCaches()
        }}
      />

      <CardTransactionModal
        key={cardTxKey}
        open={cardTxOpen}
        onOpenChange={setCardTxOpen}
        card={cardTxTarget}
        initialKind={cardTxKind}
        onCompleted={() => {
          void invalidateRelatedCaches()
          toast.success(
            cardTxKind === "refund"
              ? "Refund recorded · card debt reduced"
              : "Card purchase recorded · counted as expense",
          )
        }}
      />

      <AccountWizardModal
        key={wizardKey}
        open={wizardOpen}
        onOpenChange={setWizardOpen}
        mode={wizardMode}
        initialAccount={wizardAccount}
        existingAccounts={portfolioAccounts}
        preferredCurrencyCode={displayCurrency}
        defaultAccountType={wizardDefaultType}
        onSaved={handleWizardSaved}
      />

      <ConfirmReconcileModal
        target={reconcileTarget}
        isPending={reconcileMutation.isPending}
        errorMessage={reconcileError}
        onOpenChange={(open) => {
          if (!open) {
            setReconcileTarget(null)
            setReconcileError("")
          }
        }}
        onConfirm={handleConfirmReconcile}
      />

      <AccountStatusConfirmModal
        account={statusTarget}
        isPending={statusMutation.isPending}
        errorMessage={statusError}
        onOpenChange={(open) => {
          if (!open) {
            setStatusTarget(null)
            setStatusError("")
          }
        }}
        onConfirm={handleConfirmToggleStatus}
      />
    </div>
  )
}
