import { type ChangeEvent, createElement, type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation } from "react-router-dom"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, Search, SlidersHorizontal, StickyNote } from "lucide-react"
import { toast } from "sonner"
import { type ColumnDef, functionalUpdate, type OnChangeFn, type SortingState } from "@tanstack/react-table"
import {
  BulkCategoryDialog,
  BulkDeleteDialog,
  CreateTransactionModal,
  TransactionDetailSheet,
  TransactionInspectorPanel,
  type TransactionModalMode,
  TransactionRowActions,
  TransactionsActiveFilterChips,
  TransactionsActivityFeed,
  TransactionsBulkBar,
  TransactionsFiltersSheet,
  TransactionsPeriodControl,
  TransactionsSummaryGrid,
} from "@/features/transactions/components"
import { DataTableBase, DataTablePagination, DataTableToolbar } from "@/components/data-table"
import { GridItem } from "@/components/layout/GridItem"
import { usePageHeaderControls } from "@/contexts/PageHeaderControlsContext"
import { useCreateSession } from "@/features/create"
import {
  activateAllMatchingScope,
  buildBulkApiScope,
  EMPTY_SELECTION_SCOPE,
  getEffectiveSelectedCount,
  getVisiblePageCheckState,
  isAllMatchingActive,
  isRowSelectedInScope,
  removeIdsFromSelectionScope,
  summarizeCachedRowsForBulk,
  toBulkFilterPayload,
  togglePageInScope,
  toggleTransactionInScope,
  triggerCsvBlobDownload,
} from "@/features/transactions/utils/bulkSelection"
import {
  formatShortDateLabel,
  formatSignedMinorCurrency,
  formatSourceLabel,
  formatTimeLabel,
  getAmortizationBadgeLabel,
  getSavingsTransferBadgeLabel,
  toMinorNumber,
  type TransactionTableRow,
} from "@/features/transactions/utils/presentation"
import {
  buildActiveFilterChips,
  getAdvancedFilterCount,
  resolveAmountCurrencyScope,
  type ActiveFilterChipKey,
} from "@/features/transactions/utils/periodAndFilters"
import { hasNonEmptyNotes } from "@/features/transactions/utils/noteMarkdown"
import { parseTransactionsUrlFilters } from "@/features/budgets/utils"
import { buildTransactionQueryParams } from "@/features/transactions/utils/queryParams"
import {
  getTransactionEditConstraints,
  hasLinkedDeletionEffects,
} from "@/features/transactions/utils/transactionForm"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control"
import { api } from "@/lib/api"
import { APP_HEADER_PRIMARY_ACTION_EVENT, type AppHeaderPrimaryActionDetail } from "@/constants/headerActions"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { resolveCategoryIcon } from "@/lib/categoryIcons"
import { cn } from "@/lib/utils"
import { useUIStore } from "@/stores/useUIStore"
import { DEFAULT_ADVANCED_FILTERS, DEFAULT_PERIOD_FILTER } from "@/types/transaction"
import type {
  AccountFilterOption,
  AdvancedFilterState,
  ApiSuccess,
  BulkCategoryUpdateData,
  BulkDeleteData,
  BulkPreviewData,
  CategoryFilterOption,
  TransactionListItem,
  TransactionPeriodFilter,
  TransactionSelectionScope,
  TransactionSummaryData,
  TransactionsListData,
  TransactionType,
  TransactionTypeFilter,
} from "@/types/transaction"

const TYPE_LABELS: Record<TransactionType, string> = {
  income: "Income",
  expense: "Expense",
  savings: "Savings",
  transfer: "Repayment",
  refund: "Refund",
}

const TYPE_FILTER_OPTIONS: ReadonlyArray<SegmentedControlOption<TransactionTypeFilter>> = [
  { value: "all", label: "All", ariaLabel: "All transactions" },
  { value: "income", label: "Income", ariaLabel: "Income transactions" },
  { value: "expense", label: "Expense", ariaLabel: "Expense transactions" },
  { value: "savings", label: "Savings", ariaLabel: "Savings transactions" },
  { value: "refund", label: "Refund", ariaLabel: "Refund transactions" },
  { value: "transfer", label: "Repay", ariaLabel: "Card repayment transfers" },
]

const TYPE_PILL_CLASSES: Record<TransactionType, string> = {
  income: "v3-pill-income rounded-[7px]",
  expense: "v3-pill-expense rounded-[7px]",
  savings: "v3-pill-savings rounded-[7px]",
  transfer: "border-stroke-strong bg-chip text-foreground rounded-[7px]",
  refund: "v3-pill-income rounded-[7px]",
}

const TYPE_AMOUNT_TEXT_CLASSES: Record<TransactionType, string> = {
  income: "text-type-income",
  expense: "text-type-expense",
  savings: "text-type-savings",
  transfer: "text-foreground",
  refund: "text-type-income",
}

const mapTransactionRow = (transaction: TransactionListItem): TransactionTableRow => {
  return {
    transaction_id: transaction.transaction_id,
    timestamp: transaction.timestamp,
    description: transaction.description?.trim() || "No description",
    notes: transaction.notes ?? null,
    amount_minor: toMinorNumber(transaction.amount_minor),
    currency: transaction.currency,
    type: transaction.type,
    source: transaction.source,
    account_name: transaction.account?.name || "Unassigned account",
    account_currency_code: transaction.account?.currency_code || null,
    category_name:
      transaction.type === "transfer"
        ? "Credit card repayment"
        : transaction.category?.name || "Uncategorized",
    category_icon_key: transaction.category?.icon_key || null,
    category_group_icon_key: transaction.category?.group?.icon_key || null,
    account_id: transaction.account?.account_id ?? null,
    category_id: transaction.category?.category_id ?? null,
    raw_transaction: transaction,
  }
}

export const TransactionsPage = () => {
  const location = useLocation()
  const initialUrlState = useMemo(
    () => parseTransactionsUrlFilters(location.search),
    // Initialize URL filters once from navigation entry params
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const pendingUrlTransactionIdRef = useRef<number | null>(
    initialUrlState.initialTransactionId,
  )
  const queryClient = useQueryClient()
  const { openCreate, activeSession, isLauncherOpen, subscribeCreateSuccess } =
    useCreateSession()
  const isSidebarOpen = useUIStore((state) => state.isSidebarOpen)
  const setMobileTransactionSelectionActive = useUIStore(
    (state) => state.setMobileTransactionSelectionActive,
  )

  const [transactionModalKey, setTransactionModalKey] = useState(0)
  const [transactionModalMode, setTransactionModalMode] = useState<TransactionModalMode>("create")
  const [transactionToEditOrClone, setTransactionToEditOrClone] = useState<TransactionListItem | null>(null)
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false)
  const [selectionScope, setSelectionScope] = useState<TransactionSelectionScope>(EMPTY_SELECTION_SCOPE)
  const [isSelectionMode, setIsSelectionMode] = useState(false)
  const [selectedRowCache, setSelectedRowCache] = useState<Record<number, TransactionTableRow>>({})
  const [selectedDetailId, setSelectedDetailId] = useState<number | null>(null)
  const [isDetailSheetOpen, setIsDetailSheetOpen] = useState(false)

  const [isBulkCategoryOpen, setIsBulkCategoryOpen] = useState(false)
  const [bulkCategoryPreview, setBulkCategoryPreview] = useState<BulkPreviewData | null>(null)
  const [isLoadingCategoryPreview, setIsLoadingCategoryPreview] = useState(false)
  const [categoryPreviewError, setCategoryPreviewError] = useState("")
  const [bulkCategoryId, setBulkCategoryId] = useState("")
  const [bulkCategorySubmitError, setBulkCategorySubmitError] = useState("")
  const [isUpdatingBulkCategory, setIsUpdatingBulkCategory] = useState(false)

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [deleteTargetScope, setDeleteTargetScope] = useState<TransactionSelectionScope | null>(null)
  const [deleteIsBulkToolbarTarget, setDeleteIsBulkToolbarTarget] = useState(false)
  const [bulkDeletePreview, setBulkDeletePreview] = useState<BulkPreviewData | null>(null)
  const [isLoadingDeletePreview, setIsLoadingDeletePreview] = useState(false)
  const [deletePreviewError, setDeletePreviewError] = useState("")
  const [deleteSubmitError, setDeleteSubmitError] = useState("")
  const [isDeletingTransactions, setIsDeletingTransactions] = useState(false)

  const [isExportingCsv, setIsExportingCsv] = useState(false)
  const [sorting, setSorting] = useState<SortingState>([{ id: "timestamp", desc: true }])
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [searchInput, setSearchInput] = useState("")
  const [searchQuery, setSearchQuery] = useState("")
  const [appliedFilters, setAppliedFilters] = useState<AdvancedFilterState>(
    () => initialUrlState.initialFilters,
  )
  const [filterDrawerKey, setFilterDrawerKey] = useState(0)
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false)
  const [filterOptionsError, setFilterOptionsError] = useState("")
  const [isLoadingFilterOptions, setIsLoadingFilterOptions] = useState(true)
  const [accountOptions, setAccountOptions] = useState<AccountFilterOption[]>([])
  const [categoryOptions, setCategoryOptions] = useState<CategoryFilterOption[]>([])
  const [rows, setRows] = useState<TransactionTableRow[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [summary, setSummary] = useState<TransactionSummaryData | null>(null)
  const [summaryError, setSummaryError] = useState("")
  const [errorMessage, setErrorMessage] = useState("")
  const [refreshKey, setRefreshKey] = useState(0)
  const [period, setPeriod] = useState<TransactionPeriodFilter>(
    () => initialUrlState.initialPeriod,
  )

  useEffect(() => {
    setMobileTransactionSelectionActive(
      isSelectionMode || getEffectiveSelectedCount(selectionScope) > 0,
    )
    return () => {
      setMobileTransactionSelectionActive(false)
    }
  }, [isSelectionMode, selectionScope, setMobileTransactionSelectionActive])

  const sortBy = useMemo<"timestamp" | "amount_minor">(() => {
    const activeSort = sorting[0]
    if (!activeSort) return "timestamp"
    return activeSort.id === "amount_minor" ? "amount_minor" : "timestamp"
  }, [sorting])

  const sortOrder = useMemo<"asc" | "desc">(() => {
    const activeSort = sorting[0]
    if (!activeSort) return "desc"
    return activeSort.desc ? "desc" : "asc"
  }, [sorting])

  const clearSelection = useCallback(() => {
    setSelectionScope(EMPTY_SELECTION_SCOPE)
    setIsSelectionMode(false)
  }, [])

  useEffect(
    () =>
      subscribeCreateSuccess((outcome) => {
        if (outcome.kind !== "transaction") return
        setPage(1)
        clearSelection()
        setSelectedRowCache({})
        setRefreshKey((value) => value + 1)
      }),
    [clearSelection, subscribeCreateSuccess],
  )

  const transactionsHeaderControls = useMemo(
    () => ({
      toolbar: (
        <TransactionsPeriodControl
          period={period}
          onPeriodChange={(nextPeriod) => {
            setPeriod(nextPeriod)
            setPage(1)
            setSelectionScope(EMPTY_SELECTION_SCOPE)
            setIsSelectionMode(false)
            setSelectedRowCache({})
            setIsDetailSheetOpen(false)
          }}
        />
      ),
    }),
    [period],
  )

  usePageHeaderControls(transactionsHeaderControls)

  useEffect(() => {
    const handleHeaderPrimaryAction = (event: Event) => {
      const customEvent = event as CustomEvent<AppHeaderPrimaryActionDetail>
      if (customEvent.detail?.actionKey !== "create-transaction") {
        return
      }
      openCreate("transaction", { source: "page-primary" })
    }

    window.addEventListener(APP_HEADER_PRIMARY_ACTION_EVENT, handleHeaderPrimaryAction)
    return () => {
      window.removeEventListener(APP_HEADER_PRIMARY_ACTION_EVENT, handleHeaderPrimaryAction)
    }
  }, [openCreate])

  useEffect(() => {
    let isCurrent = true

    const fetchFilterOptions = async () => {
      setIsLoadingFilterOptions(true)
      try {
        const [accountsResponse, categoriesResponse] = await Promise.all([
          api.get<ApiSuccess<AccountFilterOption[]>>("/accounts"),
          api.get<ApiSuccess<CategoryFilterOption[]>>("/categories"),
        ])

        if (!isCurrent) return

        const nextAccounts = [...accountsResponse.data]
          .filter((account) => account.is_active ?? true)
          .sort((left, right) => left.name.localeCompare(right.name))

        const nextCategories = [...categoriesResponse.data]
          .filter((category) => category.is_active ?? true)
          .sort((left, right) => left.name.localeCompare(right.name))

        setAccountOptions(nextAccounts)
        setCategoryOptions(nextCategories)
        setFilterOptionsError("")
      } catch (error) {
        if (!isCurrent) return
        setFilterOptionsError(getInlineErrorMessage(error, "Could not load filter options"))
      } finally {
        if (isCurrent) {
          setIsLoadingFilterOptions(false)
        }
      }
    }

    fetchFilterOptions()

    return () => {
      isCurrent = false
    }
  }, [])

  useEffect(() => {
    let isCurrent = true

    const fetchTransactionsSummary = async () => {
      const params = buildTransactionQueryParams({
        appliedFilters,
        searchQuery,
        period,
      })

      try {
        const response = await api.get<ApiSuccess<TransactionSummaryData>>("/transactions/summary", { params })
        if (!isCurrent) return
        setSummary(response.data)
        setSummaryError("")
      } catch (error) {
        if (!isCurrent) return
        setSummary(null)
        setSummaryError(getInlineErrorMessage(error, "Could not load financial summary"))
      }
    }

    fetchTransactionsSummary()

    return () => {
      isCurrent = false
    }
  }, [appliedFilters, period, refreshKey, searchQuery])

  useEffect(() => {
    let isCurrent = true

    const fetchTransactions = async () => {
      setIsLoading(true)

      const params = buildTransactionQueryParams({
        appliedFilters,
        searchQuery,
        period,
        pagination: {
          page,
          limit,
          sort_by: sortBy,
          sort_order: sortOrder,
        },
      })

      try {
        const response = await api.get<ApiSuccess<TransactionsListData>>("/transactions", { params })
        if (!isCurrent) return

        const payload = response.data
        const nextRows = payload.items.map(mapTransactionRow)
        setRows(nextRows)
        setSelectedRowCache((previous) => {
          const next = { ...previous }
          nextRows.forEach((row) => {
            next[row.transaction_id] = row
          })
          return next
        })
        setTotal(payload.total)
        const computedTotalPages = Math.max(payload.totalPages, 1)
        setTotalPages(computedTotalPages)
        setErrorMessage("")

        if (pendingUrlTransactionIdRef.current !== null) {
          const targetId = pendingUrlTransactionIdRef.current
          pendingUrlTransactionIdRef.current = null
          if (nextRows.some((item) => item.transaction_id === targetId)) {
            setSelectedDetailId(targetId)
            setIsDetailSheetOpen(true)
          }
        }

        if (payload.total > 0 && page > computedTotalPages) {
          setPage(computedTotalPages)
        } else if (payload.page !== page && payload.total > 0) {
          setPage(payload.page)
        }
      } catch (error) {
        if (!isCurrent) return
        const message = getInlineErrorMessage(error, "Could not fetch transactions")
        setRows([])
        setTotal(0)
        setTotalPages(1)
        setErrorMessage(message)
      } finally {
        if (isCurrent) {
          setIsLoading(false)
        }
      }
    }

    fetchTransactions()

    return () => {
      isCurrent = false
    }
  }, [appliedFilters, limit, page, period, refreshKey, searchQuery, sortBy, sortOrder])

  const resetPaginationAndSelection = () => {
    setPage(1)
    setSelectionScope(EMPTY_SELECTION_SCOPE)
    setIsSelectionMode(false)
    setSelectedRowCache({})
    setIsDetailSheetOpen(false)
  }

  const handleTypeFilterChange = (value: string) => {
    const nextType = (value || "all") as TransactionTypeFilter
    setAppliedFilters((previous) => ({ ...previous, type: nextType }))
    resetPaginationAndSelection()
  }

  const handleSearchChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value
    setSearchInput(nextValue)
    if (nextValue === "" && searchQuery !== "") {
      setSearchQuery("")
      resetPaginationAndSelection()
    }
  }

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return
    event.preventDefault()
    setSearchQuery(searchInput.trim())
    resetPaginationAndSelection()
  }

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    setSorting((previous) => functionalUpdate(updater, previous))
    resetPaginationAndSelection()
  }

  const handleRetry = () => {
    setRefreshKey((value) => value + 1)
  }

  const handleFilterSheetOpen = () => {
    setFilterDrawerKey((value) => value + 1)
    setIsFilterSheetOpen(true)
  }

  const handleApplyFilters = (nextFilters: AdvancedFilterState) => {
    setAppliedFilters(nextFilters)
    resetPaginationAndSelection()
  }

  const handleRemoveFilterChip = (chipKey: ActiveFilterChipKey) => {
    switch (chipKey) {
      case "period":
        setPeriod(DEFAULT_PERIOD_FILTER)
        break
      case "type":
        setAppliedFilters((previous) => ({ ...previous, type: "all" }))
        break
      case "account_id": {
        const nextScope = resolveAmountCurrencyScope(
          accountOptions,
          "",
          isLoadingFilterOptions,
          summary?.totals?.currency_code,
        )
        setAppliedFilters((previous) => ({
          ...previous,
          account_id: "",
          ...(nextScope.status !== "single" ? { amount_min: "", amount_max: "" } : {}),
        }))
        break
      }
      case "category_id":
        setAppliedFilters((previous) => ({ ...previous, category_id: "" }))
        break
      case "source":
        setAppliedFilters((previous) => ({ ...previous, source: "all" }))
        break
      case "amount_min":
        setAppliedFilters((previous) => ({ ...previous, amount_min: "" }))
        break
      case "amount_max":
        setAppliedFilters((previous) => ({ ...previous, amount_max: "" }))
        break
      case "search":
        setSearchInput("")
        setSearchQuery("")
        break
    }
    resetPaginationAndSelection()
  }

  const handleResetAllFilters = () => {
    setPeriod(DEFAULT_PERIOD_FILTER)
    setAppliedFilters(DEFAULT_ADVANCED_FILTERS)
    setSearchInput("")
    setSearchQuery("")
    resetPaginationAndSelection()
  }

  const openTransactionModal = useCallback(
    (mode: TransactionModalMode, transaction: TransactionListItem | null = null) => {
      if (mode === "create") {
        openCreate("transaction", { source: "page-primary" })
        return
      }
      if (mode === "edit" && transaction && getTransactionEditConstraints(transaction).isMirrorLeg) {
        return
      }
      setTransactionModalMode(mode)
      setTransactionToEditOrClone(transaction)
      setTransactionModalKey((value) => value + 1)
      setIsTransactionModalOpen(true)
    },
    [openCreate],
  )

  const visibleIds = useMemo(() => rows.map((row) => row.transaction_id), [rows])
  const selectedCount = useMemo(() => getEffectiveSelectedCount(selectionScope), [selectionScope])
  const pageCheckState = useMemo(
    () => getVisiblePageCheckState(selectionScope, visibleIds),
    [selectionScope, visibleIds],
  )

  const activeFilterPayload = useMemo(
    () =>
      toBulkFilterPayload(
        buildTransactionQueryParams({
          appliedFilters,
          searchQuery,
          period,
        }),
      ),
    [appliedFilters, period, searchQuery],
  )

  const handleToggleSelectionMode = () => {
    if (isSelectionMode) {
      clearSelection()
      return
    }
    setIsDetailSheetOpen(false)
    setIsSelectionMode(true)
  }

  const handleToggleSelectTransaction = useCallback((transactionId: number) => {
    setSelectionScope((previous) => toggleTransactionInScope(previous, transactionId))
  }, [])

  const handleToggleSelectAllVisible = useCallback(() => {
    setSelectionScope((previous) => togglePageInScope(previous, visibleIds))
  }, [visibleIds])

  const handleSelectAllMatching = () => {
    if (total <= 0) return
    setSelectionScope(activateAllMatchingScope(total))
  }

  const runBulkPreview = useCallback(
    async (targetScope: TransactionSelectionScope): Promise<BulkPreviewData> => {
      const apiScope = buildBulkApiScope(targetScope, activeFilterPayload, false)
      const response = await api.post<ApiSuccess<BulkPreviewData>>("/transactions/bulk/preview", {
        scope: apiScope,
      })
      return response.data
    },
    [activeFilterPayload],
  )

  const loadCategoryPreview = async (targetScope: TransactionSelectionScope) => {
    setIsLoadingCategoryPreview(true)
    setCategoryPreviewError("")
    try {
      const preview = await runBulkPreview(targetScope)
      setBulkCategoryPreview(preview)
      if (preview.can_bulk_recategorize && preview.common_category_id != null) {
        const effectiveType = preview.distinct_types[0]
        const matchingOption = categoryOptions.find(
          (cat) =>
            cat.category_id === preview.common_category_id &&
            (cat.is_active ?? true) &&
            cat.type === effectiveType,
        )
        if (matchingOption) {
          setBulkCategoryId(String(matchingOption.category_id))
        }
      }
    } catch (error) {
      setCategoryPreviewError(getInlineErrorMessage(error, "Could not inspect selected transactions"))
    } finally {
      setIsLoadingCategoryPreview(false)
    }
  }

  const handleOpenBulkCategoryDialog = () => {
    if (selectedCount === 0) return
    setBulkCategorySubmitError("")
    setCategoryPreviewError("")
    setBulkCategoryId("")

    if (selectionScope.kind === "ids") {
      const cachedRows = selectionScope.ids
        .map((id) => selectedRowCache[id] ?? rows.find((row) => row.transaction_id === id))
        .filter((row): row is TransactionTableRow => Boolean(row))

      if (cachedRows.length === selectionScope.ids.length) {
        const localSummary = summarizeCachedRowsForBulk(cachedRows)
        if (localSummary && !localSummary.can_bulk_recategorize) {
          setBulkCategoryPreview(localSummary)
          setIsLoadingCategoryPreview(false)
          setIsBulkCategoryOpen(true)
          return
        }
      }
    }

    setBulkCategoryPreview(null)
    setIsBulkCategoryOpen(true)
    void loadCategoryPreview(selectionScope)
  }

  const handleConfirmBulkCategory = async () => {
    if (!bulkCategoryId || selectedCount === 0) return
    setIsUpdatingBulkCategory(true)
    setBulkCategorySubmitError("")

    try {
      const apiScope = buildBulkApiScope(selectionScope, activeFilterPayload, true)
      const response = await api.patch<ApiSuccess<BulkCategoryUpdateData>>(
        "/transactions/bulk/category",
        {
          scope: apiScope,
          category_id: Number(bulkCategoryId),
        },
      )
      setIsBulkCategoryOpen(false)
      clearSelection()
      setSelectedRowCache({})
      setRefreshKey((value) => value + 1)
      void queryClient.invalidateQueries()
      const updatedCount = response.data.updated_count
      toast.success(
        `Updated category on ${updatedCount} transaction${updatedCount === 1 ? "" : "s"}`,
      )
    } catch (error) {
      setBulkCategorySubmitError(
        getInlineErrorMessage(error, "Could not update categories for selected transactions"),
      )
    } finally {
      setIsUpdatingBulkCategory(false)
    }
  }

  const loadDeletePreview = useCallback(
    async (targetScope: TransactionSelectionScope) => {
      setIsLoadingDeletePreview(true)
      setDeletePreviewError("")
      try {
        const preview = await runBulkPreview(targetScope)
        setBulkDeletePreview(preview)
      } catch (error) {
        setDeletePreviewError(getInlineErrorMessage(error, "Could not verify selected transactions"))
      } finally {
        setIsLoadingDeletePreview(false)
      }
    },
    [runBulkPreview],
  )

  const openSingleDeleteDialog = useCallback(
    (transactionId: number) => {
      const scope: TransactionSelectionScope = { kind: "ids", ids: [transactionId] }
      setDeleteTargetScope(scope)
      setDeleteIsBulkToolbarTarget(false)
      setDeleteSubmitError("")
      setDeletePreviewError("")
      setBulkDeletePreview(null)
      setIsDeleteDialogOpen(true)
      void loadDeletePreview(scope)
    },
    [loadDeletePreview],
  )

  const handleOpenBulkDeleteDialog = () => {
    if (selectedCount === 0) return
    setDeleteTargetScope(selectionScope)
    setDeleteIsBulkToolbarTarget(true)
    setDeleteSubmitError("")
    setDeletePreviewError("")
    setBulkDeletePreview(null)
    setIsDeleteDialogOpen(true)
    void loadDeletePreview(selectionScope)
  }

  const handleConfirmBulkDelete = async () => {
    if (!deleteTargetScope) return
    setIsDeletingTransactions(true)
    setDeleteSubmitError("")

    try {
      const apiScope = buildBulkApiScope(deleteTargetScope, activeFilterPayload, true)
      const response = await api.post<ApiSuccess<BulkDeleteData>>("/transactions/bulk/delete", {
        scope: apiScope,
      })

      if (deleteIsBulkToolbarTarget) {
        clearSelection()
      } else if (deleteTargetScope.kind === "ids") {
        setSelectionScope((previous) =>
          removeIdsFromSelectionScope(previous, deleteTargetScope.ids),
        )
      }

      if (
        selectedDetailId != null &&
        (deleteTargetScope.kind === "all_matching" ||
          deleteTargetScope.ids.includes(selectedDetailId))
      ) {
        setIsDetailSheetOpen(false)
        setSelectedDetailId(null)
      }

      setSelectedRowCache({})
      setIsDeleteDialogOpen(false)
      setDeleteTargetScope(null)
      setRefreshKey((value) => value + 1)
      void queryClient.invalidateQueries()

      const deletedCount = response.data.deleted_count
      toast.success(
        `Deleted ${deletedCount} transaction${deletedCount === 1 ? "" : "s"}`,
      )
    } catch (error) {
      setDeleteSubmitError(
        getInlineErrorMessage(error, "Could not delete selected transactions"),
      )
    } finally {
      setIsDeletingTransactions(false)
    }
  }

  const handleExportCsv = async () => {
    if (selectedCount === 0 || isExportingCsv) return
    setIsExportingCsv(true)
    setErrorMessage("")

    try {
      const apiScope = buildBulkApiScope(selectionScope, activeFilterPayload, false)
      const csvText = await api.post<string>(
        "/transactions/export",
        {
          scope: apiScope,
          sort_by: sortBy,
          sort_order: sortOrder,
        },
        { responseType: "text" },
      )
      const dateStamp = new Date().toISOString().slice(0, 10)
      triggerCsvBlobDownload(csvText, `pocketpal-transactions-${dateStamp}.csv`)
      toast.success(
        `Exported ${selectedCount} transaction${selectedCount === 1 ? "" : "s"} to CSV`,
      )
    } catch (error) {
      let message = getInlineErrorMessage(error, "Could not export selected transactions")
      if (error && typeof error === "object" && "data" in error && typeof error.data === "string") {
        try {
          const parsed = JSON.parse(error.data) as { message?: string }
          if (parsed?.message) message = parsed.message
        } catch {
          // Keep normalized message
        }
      }
      setErrorMessage(message)
      toast.error(message)
    } finally {
      setIsExportingCsv(false)
    }
  }

  useEffect(() => {
    if (selectedCount === 0 && !isSelectionMode) return
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (
        isBulkCategoryOpen ||
        isDeleteDialogOpen ||
        isTransactionModalOpen ||
        activeSession !== null ||
        isLauncherOpen ||
        isFilterSheetOpen ||
        isDetailSheetOpen
      ) {
        return
      }
      clearSelection()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [
    activeSession,
    clearSelection,
    isBulkCategoryOpen,
    isDeleteDialogOpen,
    isDetailSheetOpen,
    isFilterSheetOpen,
    isLauncherOpen,
    isSelectionMode,
    isTransactionModalOpen,
    selectedCount,
  ])

  const activeInspectorRow = useMemo(
    () => rows.find((row) => row.transaction_id === selectedDetailId) ?? rows[0] ?? null,
    [rows, selectedDetailId],
  )

  const handleSelectFeedRow = (row: TransactionTableRow) => {
    setSelectedDetailId(row.transaction_id)
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) {
      setIsDetailSheetOpen(true)
    }
  }

  const handleSelectTableRow = useCallback((row: TransactionTableRow) => {
    setSelectedDetailId(row.transaction_id)
    setIsDetailSheetOpen(true)
  }, [])

  const getTableRowAriaLabel = useCallback(
    (row: TransactionTableRow) => `Inspect ${row.description} transaction`,
    [],
  )

  const getTableRowClassName = useCallback(
    (row: TransactionTableRow) => {
      const isChecked = isRowSelectedInScope(selectionScope, row.transaction_id)
      const isInspected = isDetailSheetOpen && activeInspectorRow?.transaction_id === row.transaction_id
      if (isChecked && isInspected) {
        return "bg-chip ring-1 ring-inset ring-v3-accent/55"
      }
      if (isChecked) return "bg-chip"
      if (isInspected) return "bg-chip/55 ring-1 ring-inset ring-v3-accent/45"
      return undefined
    },
    [activeInspectorRow?.transaction_id, isDetailSheetOpen, selectionScope],
  )

  const isInitialLoading = isLoading && rows.length === 0
  const activeFilterCount = useMemo(
    () => getAdvancedFilterCount(appliedFilters),
    [appliedFilters],
  )
  const amountCurrencyScope = useMemo(
    () =>
      resolveAmountCurrencyScope(
        accountOptions,
        appliedFilters.account_id,
        isLoadingFilterOptions,
        summary?.totals?.currency_code,
      ),
    [accountOptions, appliedFilters.account_id, isLoadingFilterOptions, summary?.totals?.currency_code],
  )
  const amountCurrencyCode =
    amountCurrencyScope.status === "single" ? amountCurrencyScope.currencyCode : null
  const activeFilterChips = useMemo(
    () =>
      buildActiveFilterChips({
        period,
        appliedFilters,
        searchQuery,
        accountOptions,
        categoryOptions,
        amountCurrencyCode,
      }),
    [period, appliedFilters, searchQuery, accountOptions, categoryOptions, amountCurrencyCode],
  )
  const deleteRequestedCount = useMemo(() => {
    if (!deleteTargetScope) return 0
    return getEffectiveSelectedCount(deleteTargetScope)
  }, [deleteTargetScope])

  const deleteHasLinkedHint = useMemo(() => {
    if (!deleteTargetScope || deleteTargetScope.kind !== "ids") return false
    return deleteTargetScope.ids.some((id) => {
      const match = selectedRowCache[id] ?? rows.find((row) => row.transaction_id === id)
      return hasLinkedDeletionEffects(match?.raw_transaction)
    })
  }, [deleteTargetScope, rows, selectedRowCache])

  const transactionColumns = useMemo<ColumnDef<TransactionTableRow>[]>(
    () => [
      {
        id: "select",
        header: () => (
          <Checkbox
            checked={
              pageCheckState === "all"
                ? true
                : pageCheckState === "some"
                  ? "indeterminate"
                  : false
            }
            onCheckedChange={() => handleToggleSelectAllVisible()}
            aria-label="Select all transactions on this page"
          />
        ),
        enableSorting: false,
        cell: ({ row }) => (
          <Checkbox
            checked={isRowSelectedInScope(selectionScope, row.original.transaction_id)}
            onCheckedChange={() => handleToggleSelectTransaction(row.original.transaction_id)}
            aria-label={`Select transaction ${row.original.description}`}
          />
        ),
      },
      {
        accessorKey: "timestamp",
        header: "Date",
        enableSorting: true,
        cell: ({ row }) => {
          const timeLabel = formatTimeLabel(row.original.timestamp)
          return (
            <div className="whitespace-nowrap">
              <div className="text-xs font-semibold text-foreground">
                {formatShortDateLabel(row.original.timestamp)}
              </div>
              {timeLabel ? (
                <div className="mt-0.5 text-[10px] text-muted-foreground">{timeLabel}</div>
              ) : null}
            </div>
          )
        },
      },
      {
        accessorKey: "description",
        header: "Description",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="min-w-[180px] max-w-[320px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <p className="truncate text-xs font-semibold text-foreground">{row.original.description}</p>
              {hasNonEmptyNotes(row.original.notes) ? (
                <StickyNote
                  className="size-3.5 shrink-0 text-muted-foreground"
                  aria-label="Has purchase notes"
                />
              ) : null}
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{row.original.account_name}</p>
          </div>
        ),
      },
      {
        accessorKey: "category_name",
        header: "Category",
        enableSorting: false,
        cell: ({ row }) => (
          <div className="flex min-w-[130px] items-center gap-2.5">
            <span className="grid size-[29px] shrink-0 place-items-center rounded-[9px] bg-chip text-soft">
              {createElement(
                resolveCategoryIcon(
                  row.original.category_icon_key,
                  row.original.category_group_icon_key,
                ),
                { className: "size-3.5", "aria-hidden": true },
              )}
            </span>
            <span className="truncate text-xs text-foreground">{row.original.category_name}</span>
          </div>
        ),
      },
      {
        accessorKey: "type",
        header: "Type / Source",
        enableSorting: false,
        cell: ({ row }) => {
          const transferBadge = getSavingsTransferBadgeLabel(
            row.original.raw_transaction.metadata,
            row.original.type,
          )
          const amortizationBadge = getAmortizationBadgeLabel(row.original.raw_transaction.metadata)
          return (
            <div className="flex min-w-[130px] flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className={cn("h-6 px-2 py-0.5 text-[10px] font-semibold", TYPE_PILL_CLASSES[row.original.type])}
              >
                {TYPE_LABELS[row.original.type]}
              </Badge>
              {transferBadge ? (
                <Badge variant="secondary" className="h-5 rounded-full px-1.5 text-[10px]">
                  {transferBadge}
                </Badge>
              ) : null}
              {amortizationBadge ? (
                <Badge variant="secondary" className="h-5 rounded-full px-1.5 text-[10px]">
                  Spread {amortizationBadge}
                </Badge>
              ) : null}
              <span className="text-[10px] text-muted-foreground">
                {formatSourceLabel(row.original.source)}
              </span>
            </div>
          )
        },
      },
      {
        accessorKey: "amount_minor",
        header: "Amount",
        enableSorting: true,
        meta: { align: "right" },
        cell: ({ row }) => (
          <span
            className={cn(
              "whitespace-nowrap text-xs font-bold tabular-nums",
              TYPE_AMOUNT_TEXT_CLASSES[row.original.type],
            )}
          >
            {formatSignedMinorCurrency(
              row.original.amount_minor,
              row.original.currency,
              row.original.type,
              row.original.raw_transaction.metadata,
            )}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        enableSorting: false,
        cell: ({ row }) => {
          const constraints = getTransactionEditConstraints(row.original.raw_transaction)
          return (
            <TransactionRowActions
              isEditDisabled={constraints.isMirrorLeg}
              onEdit={() => openTransactionModal("edit", row.original.raw_transaction)}
              onClone={() => openTransactionModal("clone", row.original.raw_transaction)}
              onDelete={() => openSingleDeleteDialog(row.original.transaction_id)}
            />
          )
        },
      },
    ],
    [
      handleToggleSelectAllVisible,
      handleToggleSelectTransaction,
      openSingleDeleteDialog,
      openTransactionModal,
      pageCheckState,
      selectionScope,
    ],
  )

  return (
    <>
      <GridItem span={12} fill>
        {summaryError ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
            <span>{summaryError}</span>
            <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
              Retry
            </Button>
          </div>
        ) : null}
        <TransactionsSummaryGrid
          summary={summary}
          totalCount={total}
          rows={rows}
          isLoading={isInitialLoading}
        />
      </GridItem>

      <GridItem span={12} fill>
        <div className="grid grid-cols-1 items-start gap-[15px] md:grid-cols-[minmax(0,1.34fr)_minmax(238px,0.78fr)] md:gap-[13px] xl:grid-cols-1">
          <section
            aria-label="Transaction history"
            className="v3-panel-md min-w-0 md:px-4 md:pb-[15px] md:pt-[17px] xl:px-[21px] xl:pb-[15px] xl:pt-5"
          >
            <div className="mb-[15px] flex items-center justify-between gap-3 md:mb-[17px]">
              <div className="min-w-0">
                <h2 className="text-[19px] font-bold tracking-[-0.035em] text-foreground md:text-[17px]">
                  Recent activity
                </h2>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Your money, all in one place
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="whitespace-nowrap text-[11px] text-muted-foreground tabular-nums">
                  {total} {total === 1 ? "transaction" : "transactions"}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleToggleSelectionMode}
                  aria-pressed={isSelectionMode}
                  className="h-auto rounded-[10px] border-stroke-strong bg-chip px-3 py-1.5 text-[11px] font-bold text-v3-accent hover:bg-chip/80 hover:text-v3-accent xl:hidden"
                >
                  {isSelectionMode ? "Cancel" : "Select"}
                </Button>
              </div>
            </div>

            <DataTableToolbar
              stackUntilXl
              className="mb-3.5"
              leftSlot={
                <SegmentedControl
                  value={appliedFilters.type}
                  onValueChange={handleTypeFilterChange}
                  options={TYPE_FILTER_OPTIONS}
                  ariaLabel="Filter transactions by type"
                  className="grid w-full grid-cols-4 md:inline-flex md:w-max"
                  itemClassName="flex-1 px-1 min-[375px]:px-2.5 md:flex-none md:px-[13px]"
                />
              }
              rightSlot={
                <div className="flex w-full items-center gap-2 xl:w-auto">
                  <label htmlFor="transactions-search" className="sr-only">
                    Search transactions
                  </label>
                  <div className="relative min-w-0 flex-1 xl:w-[250px] xl:flex-none">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      id="transactions-search"
                      type="search"
                      placeholder="Search transactions..."
                      value={searchInput}
                      onChange={handleSearchChange}
                      onKeyDown={handleSearchKeyDown}
                      className="h-[39px] w-full rounded-[12px] border-stroke-strong bg-background-alt pl-8 text-xs placeholder:text-muted-foreground/85 focus-visible:border-v3-accent"
                      aria-label="Search transactions by title, purchase notes, category, or account"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleFilterSheetOpen}
                    aria-expanded={isFilterSheetOpen}
                    aria-controls="tx-filters-sheet"
                    aria-label={
                      activeFilterCount > 0
                        ? `Advanced filters, ${activeFilterCount} active`
                        : "Open advanced filters"
                    }
                    className={cn(
                      "relative h-[39px] w-[40px] min-w-[40px] shrink-0 justify-center gap-1.5 overflow-visible rounded-[12px] border-stroke-strong bg-background-alt p-0 text-[11px] font-bold text-soft transition-[background-color,border-color,box-shadow,color] hover:bg-raised hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-0 md:w-auto md:px-3",
                      activeFilterCount > 0 && "v4-filter-btn-active",
                    )}
                  >
                    <SlidersHorizontal className="size-3.5 shrink-0" aria-hidden />
                    <span className="hidden md:inline">Filters</span>
                    {activeFilterCount > 0 ? (
                      <span className="v4-filter-badge" aria-hidden>
                        {activeFilterCount}
                      </span>
                    ) : null}
                  </Button>
                </div>
              }
            />

            {isSelectionMode || selectedCount > 0 ? (
              <div
                aria-label="Selection scope"
                className="mb-3 flex min-h-[40px] items-center justify-between gap-2 rounded-[13px] border border-stroke-strong bg-chip px-[11px] py-[9px] text-[11px] text-soft xl:hidden"
              >
                <strong className="font-bold text-foreground tabular-nums">
                  {selectedCount > 0 ? `${selectedCount} selected` : "Tap transactions to select"}
                </strong>
                <span>
                  {isAllMatchingActive(selectionScope) || (selectedCount === total && total > 0) ? (
                    <span className="font-medium text-soft">All matching selected</span>
                  ) : total > selectedCount ? (
                    <button
                      type="button"
                      onClick={handleSelectAllMatching}
                      aria-label={`Select all ${total} matching transactions`}
                      className="cursor-pointer p-1 text-[11px] font-extrabold text-v3-accent underline underline-offset-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Select all {total} matching
                    </button>
                  ) : null}
                </span>
              </div>
            ) : null}

            <TransactionsActiveFilterChips
              chips={activeFilterChips}
              onRemoveChip={handleRemoveFilterChip}
              onResetAll={handleResetAllFilters}
            />

            <TransactionsFiltersSheet
              key={filterDrawerKey}
              open={isFilterSheetOpen}
              onOpenChange={setIsFilterSheetOpen}
              appliedFilters={appliedFilters}
              onApplyFilters={handleApplyFilters}
              filterOptionsError={filterOptionsError}
              isLoadingFilterOptions={isLoadingFilterOptions}
              accountOptions={accountOptions}
              categoryOptions={categoryOptions}
              summaryCurrencyCode={summary?.totals?.currency_code ?? null}
            />

            <CreateTransactionModal
              key={transactionModalKey}
              open={isTransactionModalOpen}
              onOpenChange={setIsTransactionModalOpen}
              mode={transactionModalMode}
              initialTransaction={transactionToEditOrClone}
              accountOptions={accountOptions}
              categoryOptions={categoryOptions}
              isLoadingOptions={isLoadingFilterOptions}
              onCompleted={() => {
                setPage(1)
                clearSelection()
                setSelectedRowCache({})
                setRefreshKey((value) => value + 1)
                void queryClient.invalidateQueries()
              }}
            />

            {errorMessage ? (
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                <span>{errorMessage}</span>
                <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                  Retry
                </Button>
              </div>
            ) : null}

            <div className="xl:hidden">
              <TransactionsActivityFeed
                rows={rows}
                selectedRowId={activeInspectorRow?.transaction_id ?? null}
                isSelectionMode={isSelectionMode}
                selectionScope={selectionScope}
                isLoading={isInitialLoading}
                emptyMessage={
                  activeFilterChips.length > 0
                    ? "No transactions match the selected period and filters."
                    : "No transactions recorded yet."
                }
                onSelectRow={handleSelectFeedRow}
                onToggleSelectTransaction={handleToggleSelectTransaction}
              />
            </div>

            <div className="hidden xl:block">
              <DataTableBase
                columns={transactionColumns}
                data={rows}
                sorting={sorting}
                onSortingChange={handleSortingChange}
                isLoading={isInitialLoading}
                emptyMessage={
                  activeFilterChips.length > 0
                    ? "No transactions match the selected period and filters."
                    : "No transactions recorded yet."
                }
                onRowActivate={handleSelectTableRow}
                getRowAriaLabel={getTableRowAriaLabel}
                rowClassName={getTableRowClassName}
              />
            </div>

            <DataTablePagination
              compact
              className="mt-3"
              page={page}
              limit={limit}
              total={total}
              totalPages={totalPages}
              onPageChange={setPage}
              onLimitChange={(nextLimit) => {
                setLimit(nextLimit)
                setPage(1)
              }}
            />

            {isLoading && !isInitialLoading ? (
              <p className="mt-2 inline-flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                Refreshing transactions...
              </p>
            ) : null}

            <BulkCategoryDialog
              open={isBulkCategoryOpen}
              onOpenChange={setIsBulkCategoryOpen}
              selectedCount={selectedCount}
              preview={bulkCategoryPreview}
              isLoadingPreview={isLoadingCategoryPreview}
              previewError={categoryPreviewError}
              categoryOptions={categoryOptions}
              selectedCategoryId={bulkCategoryId}
              onSelectedCategoryIdChange={setBulkCategoryId}
              submitError={bulkCategorySubmitError}
              isSubmitting={isUpdatingBulkCategory}
              onRetryPreview={() => void loadCategoryPreview(selectionScope)}
              onConfirm={() => void handleConfirmBulkCategory()}
            />

            <BulkDeleteDialog
              open={isDeleteDialogOpen}
              onOpenChange={(nextOpen) => {
                setIsDeleteDialogOpen(nextOpen)
                if (!nextOpen) {
                  setDeleteTargetScope(null)
                }
              }}
              requestedCount={deleteRequestedCount}
              preview={bulkDeletePreview}
              isLoadingPreview={isLoadingDeletePreview}
              previewError={deletePreviewError}
              submitError={deleteSubmitError}
              isDeleting={isDeletingTransactions}
              hasClientLinkedHint={deleteHasLinkedHint}
              onRetryPreview={() => {
                if (deleteTargetScope) void loadDeletePreview(deleteTargetScope)
              }}
              onConfirm={() => void handleConfirmBulkDelete()}
            />
          </section>

          <div className="hidden md:block xl:hidden">
            <TransactionInspectorPanel
              transaction={activeInspectorRow}
              accountOptions={accountOptions}
              onEdit={(transaction) => openTransactionModal("edit", transaction)}
              onClone={(transaction) => openTransactionModal("clone", transaction)}
              onDelete={(transactionId) => openSingleDeleteDialog(transactionId)}
            />
          </div>
        </div>

        <TransactionsBulkBar
          selectionScope={selectionScope}
          totalMatching={total}
          isSidebarOpen={isSidebarOpen}
          isExporting={isExportingCsv}
          isBusy={isExportingCsv || isUpdatingBulkCategory || isDeletingTransactions}
          onSelectAllMatching={handleSelectAllMatching}
          onOpenCategoryDialog={handleOpenBulkCategoryDialog}
          onExportCsv={() => void handleExportCsv()}
          onOpenDeleteDialog={handleOpenBulkDeleteDialog}
          onClearSelection={clearSelection}
        />

        <TransactionDetailSheet
          transaction={activeInspectorRow}
          accountOptions={accountOptions}
          open={isDetailSheetOpen}
          onOpenChange={setIsDetailSheetOpen}
          onEdit={(transaction) => openTransactionModal("edit", transaction)}
          onClone={(transaction) => openTransactionModal("clone", transaction)}
          onDelete={(transactionId) => openSingleDeleteDialog(transactionId)}
        />
      </GridItem>
    </>
  )
}
