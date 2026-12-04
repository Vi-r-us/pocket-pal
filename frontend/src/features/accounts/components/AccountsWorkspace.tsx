import {
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react"
import { DataTablePagination } from "@/components/data-table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/components/ui/segmented-control"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type { AccountListItem } from "@/types/account"
import type {
  AccountActiveFilterChip,
  AccountActiveFilterChipKey,
  AccountFiltersState,
  AccountGroupBucket,
  AccountSortOption,
  AccountTypeFilter,
  AccountViewMode,
} from "../types"
import { paginateAccountItems } from "../utils/portfolio"
import { AccountsActiveFilterChips } from "./AccountsActiveFilterChips"
import { AccountsCardGrid } from "./AccountsCardGrid"
import { AccountsTable } from "./AccountsTable"

const ACCOUNT_TYPE_OPTIONS: ReadonlyArray<
  SegmentedControlOption<AccountTypeFilter>
> = [
  { value: "all", label: "All", ariaLabel: "All account types" },
  { value: "bank", label: "Bank", ariaLabel: "Bank accounts" },
  { value: "savings", label: "Savings", ariaLabel: "Savings accounts" },
  { value: "cash", label: "Cash", ariaLabel: "Cash accounts" },
  { value: "credit_card", label: "Credit", ariaLabel: "Credit card accounts" },
]

type AccountsWorkspaceProps = {
  filteredAccounts: AccountListItem[]
  groupedBuckets: AccountGroupBucket[]
  totalAccountsCount: number
  activeAccountsCount: number
  isLoading: boolean
  errorMessage: string
  typeFilter: AccountTypeFilter
  searchQuery: string
  filters: AccountFiltersState
  viewMode: AccountViewMode
  isMobileViewport: boolean
  appliedFilterCount: number
  activeFilterChips: AccountActiveFilterChip[]
  isFilterDrawerOpen: boolean
  selectedAccountId: number | null
  reconcilingAccountId: number | null
  hideBalances: boolean
  page: number
  limit: number
  mobileVisibleCount: number
  onTypeFilterChange: (next: AccountTypeFilter) => void
  onSearchChange: (value: string) => void
  onViewModeChange: (next: AccountViewMode) => void
  onOpenFilters: () => void
  onSortChange: (next: AccountSortOption) => void
  onRemoveChip: (key: AccountActiveFilterChipKey) => void
  onResetAllFilters: () => void
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
  onShowMoreMobile: () => void
  onInspect: (account: AccountListItem) => void
  onEdit: (account: AccountListItem) => void
  onToggleActive: (account: AccountListItem) => void
  onReconcileBalance: (account: AccountListItem) => void
  onCreateAccount: () => void
  onRetry: () => void
}

export const AccountsWorkspace = ({
  filteredAccounts,
  groupedBuckets,
  totalAccountsCount,
  activeAccountsCount,
  isLoading,
  errorMessage,
  typeFilter,
  searchQuery,
  filters,
  viewMode,
  isMobileViewport,
  appliedFilterCount,
  activeFilterChips,
  isFilterDrawerOpen,
  selectedAccountId,
  reconcilingAccountId,
  hideBalances,
  page,
  limit,
  mobileVisibleCount,
  onTypeFilterChange,
  onSearchChange,
  onViewModeChange,
  onOpenFilters,
  onSortChange,
  onRemoveChip,
  onResetAllFilters,
  onPageChange,
  onLimitChange,
  onShowMoreMobile,
  onInspect,
  onEdit,
  onToggleActive,
  onReconcileBalance,
  onCreateAccount,
  onRetry,
}: AccountsWorkspaceProps) => {
  const isGrouped = filters.groupBy !== "none"
  const effectiveViewMode: AccountViewMode = isMobileViewport
    ? "cards"
    : viewMode

  const ungroupedPageData = paginateAccountItems(
    filteredAccounts,
    page,
    limit,
  )

  const displayBuckets: AccountGroupBucket[] = isGrouped
    ? groupedBuckets
    : isMobileViewport
      ? [
          {
            key: "mobile-all",
            label: "",
            items: filteredAccounts.slice(0, mobileVisibleCount),
          },
        ]
      : [
          {
            key: "page-all",
            label: "",
            items: ungroupedPageData.items,
          },
        ]

  const remainingMobileCount = Math.max(
    0,
    filteredAccounts.length - mobileVisibleCount,
  )

  return (
    <section
      aria-label="Your accounts"
      className="v3-panel p-4 sm:p-[18px_19px_16px]"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold tracking-[-0.04em] text-foreground">
            Your accounts
          </h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Select any account to inspect details, preferences, or ledger reconciliation.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-[10px] border border-stroke bg-background-alt px-2.5 py-1.5 text-[10.5px] font-semibold text-muted-foreground tabular-nums whitespace-nowrap">
            {activeAccountsCount} active · {totalAccountsCount} total
          </span>

          {!isMobileViewport ? (
            <div
              role="group"
              aria-label="Account display view"
              className="flex items-center gap-0.5 rounded-[12px] border border-stroke-strong bg-background-alt p-[3px]"
            >
              <button
                type="button"
                aria-label="Cards view"
                aria-pressed={viewMode === "cards"}
                onClick={() => onViewModeChange("cards")}
                className={cn(
                  "grid size-[33px] place-items-center rounded-[9px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === "cards"
                    ? "bg-raised text-v3-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGrid className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Table view"
                aria-pressed={viewMode === "table"}
                onClick={() => onViewModeChange("table")}
                className={cn(
                  "grid size-[33px] place-items-center rounded-[9px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  viewMode === "table"
                    ? "bg-raised text-v3-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <List className="size-4" aria-hidden />
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mb-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-full overflow-x-auto pb-0.5 lg:pb-0">
          <SegmentedControl
            value={typeFilter}
            onValueChange={onTypeFilterChange}
            options={ACCOUNT_TYPE_OPTIONS}
            ariaLabel="Filter accounts by type"
            className="w-max min-w-full sm:min-w-0"
            itemClassName="px-2 py-1.5 text-[10.5px] sm:px-3 sm:text-[11px]"
          />
        </div>

        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <div className="relative min-w-0 flex-1 lg:max-w-[280px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search accounts, bank, or last 4..."
              aria-label="Search accounts"
              className="h-[39px] rounded-[12px] border-stroke-strong bg-background-alt pl-8 pr-3 text-xs placeholder:text-muted-foreground"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onOpenFilters}
            aria-expanded={isFilterDrawerOpen}
            aria-label={
              appliedFilterCount > 0
                ? `Refine accounts (${appliedFilterCount} active filters)`
                : "Refine accounts"
            }
            className={cn(
              "relative h-[39px] shrink-0 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-xs font-bold text-soft hover:bg-raised hover:text-foreground",
              appliedFilterCount > 0 && "v4-filter-btn-active",
            )}
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">Refine</span>
            {appliedFilterCount > 0 ? (
              <span className="v4-filter-badge" aria-hidden>
                {appliedFilterCount}
              </span>
            ) : null}
          </Button>
        </div>
      </div>

      <AccountsActiveFilterChips
        chips={activeFilterChips}
        onRemoveChip={onRemoveChip}
        onResetAll={onResetAllFilters}
      />

      {errorMessage ? (
        <div
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-[16px] border border-destructive/35 bg-destructive/10 px-4 py-8 text-center"
        >
          <p className="text-sm font-semibold text-foreground">{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="h-9 rounded-[11px] border-stroke-strong bg-background-alt px-4 text-xs font-bold"
          >
            Retry loading accounts
          </Button>
        </div>
      ) : isLoading && totalAccountsCount === 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="rounded-[19px] border border-stroke bg-background-alt p-4"
            >
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-[39px] rounded-[13px]" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <Skeleton className="h-5 w-14 rounded-[8px]" />
              </div>
              <Skeleton className="mt-5 h-3 w-20" />
              <Skeleton className="mt-2 h-7 w-32" />
            </div>
          ))}
        </div>
      ) : totalAccountsCount === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[18px] border border-dashed border-stroke-strong px-4 py-10 text-center">
          <p className="text-sm font-bold text-foreground">
            No accounts created yet
          </p>
          <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
            Create your first bank, savings, cash, or credit-card account to track
            recorded balances across PocketPal.
          </p>
          <Button
            type="button"
            onClick={onCreateAccount}
            className="v3-cta-primary h-10 gap-1.5 rounded-[12px] px-4 text-xs font-bold"
          >
            <Plus className="size-4" aria-hidden />
            Create first account
          </Button>
        </div>
      ) : filteredAccounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-[18px] border border-dashed border-stroke-strong px-4 py-10 text-center">
          <p className="text-sm font-bold text-foreground">
            No matching accounts
          </p>
          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
            Adjust or clear your active search and filters to see your accounts.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={onResetAllFilters}
            className="mt-1 h-9 rounded-[11px] border-stroke-strong bg-background-alt px-4 text-xs font-bold text-foreground hover:bg-raised"
          >
            Reset all filters
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {effectiveViewMode === "table" ? (
            <AccountsTable
              buckets={displayBuckets}
              selectedAccountId={selectedAccountId}
              sortBy={filters.sort}
              hideBalances={hideBalances}
              reconcilingAccountId={reconcilingAccountId}
              isGrouped={isGrouped}
              emptyMessage="No accounts match the active filters."
              onSortChange={onSortChange}
              onInspect={onInspect}
              onEdit={onEdit}
              onToggleActive={onToggleActive}
              onReconcileBalance={onReconcileBalance}
            />
          ) : (
            <AccountsCardGrid
              buckets={displayBuckets}
              selectedAccountId={selectedAccountId}
              hideBalances={hideBalances}
              reconcilingAccountId={reconcilingAccountId}
              isGrouped={isGrouped}
              onInspect={onInspect}
              onEdit={onEdit}
              onToggleActive={onToggleActive}
              onReconcileBalance={onReconcileBalance}
            />
          )}

          {isGrouped ? (
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Showing all {filteredAccounts.length} matching accounts across{" "}
              {groupedBuckets.length}{" "}
              {groupedBuckets.length === 1 ? "group" : "groups"} (out of{" "}
              {totalAccountsCount} total).
            </p>
          ) : isMobileViewport ? (
            <div className="space-y-2.5">
              {remainingMobileCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onShowMoreMobile}
                  className="h-10 w-full rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold text-soft hover:bg-raised hover:text-foreground"
                >
                  Show {Math.min(5, remainingMobileCount)} more of{" "}
                  {filteredAccounts.length} matching accounts
                </Button>
              ) : null}
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Showing {Math.min(mobileVisibleCount, filteredAccounts.length)}{" "}
                of {filteredAccounts.length} matching accounts (
                {totalAccountsCount} total)
              </p>
            </div>
          ) : (
            <DataTablePagination
              page={ungroupedPageData.page}
              totalPages={ungroupedPageData.totalPages}
              total={ungroupedPageData.total}
              limit={ungroupedPageData.limit}
              limitOptions={effectiveViewMode === "cards" ? [6, 10, 20] : [5, 8, 10, 20]}
              onPageChange={onPageChange}
              onLimitChange={onLimitChange}
            />
          )}
        </div>
      )}
    </section>
  )
}
