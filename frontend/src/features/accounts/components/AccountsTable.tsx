import { createElement, useMemo } from "react"
import {
  type ColumnDef,
  type OnChangeFn,
  type SortingState,
  functionalUpdate,
} from "@tanstack/react-table"
import { DataTableBase } from "@/components/data-table"
import { cn } from "@/lib/utils"
import type { AccountListItem } from "@/types/account"
import type { AccountGroupBucket, AccountSortOption } from "../types"
import { ACCOUNT_TYPE_MARK_CLASS, resolveAccountIcon } from "../utils/icons"
import {
  ACCOUNT_TYPE_LABELS,
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  formatMaskedLast4,
  getAccountBalancePresentation,
  getAccountMinorExponent,
} from "../utils/portfolio"
import { AccountRowActions } from "./AccountRowActions"

type AccountsTableProps = {
  buckets: AccountGroupBucket[]
  selectedAccountId: number | null
  sortBy: AccountSortOption
  hideBalances: boolean
  reconcilingAccountId: number | null
  isGrouped: boolean
  emptyMessage: string
  onSortChange: (nextSort: AccountSortOption) => void
  onInspect: (account: AccountListItem) => void
  onEdit: (account: AccountListItem) => void
  onToggleActive: (account: AccountListItem) => void
  onReconcileBalance: (account: AccountListItem) => void
}

const formatShortUpdatedDate = (isoString?: string): string => {
  if (!isoString) return "—"
  const timestamp = Date.parse(isoString)
  if (!Number.isFinite(timestamp)) return "—"
  return new Date(timestamp).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export const AccountsTable = ({
  buckets,
  selectedAccountId,
  sortBy,
  hideBalances,
  reconcilingAccountId,
  isGrouped,
  emptyMessage,
  onSortChange,
  onInspect,
  onEdit,
  onToggleActive,
  onReconcileBalance,
}: AccountsTableProps) => {
  const sorting = useMemo<SortingState>(() => {
    if (sortBy === "name") return [{ id: "name", desc: false }]
    if (sortBy === "balance_desc") return [{ id: "balance_minor", desc: true }]
    if (sortBy === "balance_asc") return [{ id: "balance_minor", desc: false }]
    if (sortBy === "updated_desc") return [{ id: "updated_at", desc: true }]
    return []
  }, [sortBy])

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    const nextSorting = functionalUpdate(updater, sorting)
    const first = nextSorting[0]
    if (!first) {
      onSortChange("display_order")
      return
    }
    if (first.id === "name") {
      onSortChange("name")
      return
    }
    if (first.id === "balance_minor") {
      onSortChange(first.desc ? "balance_desc" : "balance_asc")
      return
    }
    if (first.id === "updated_at") {
      onSortChange("updated_desc")
    }
  }

  const columns = useMemo<ColumnDef<AccountListItem>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Account",
        enableSorting: true,
        cell: ({ row }) => {
          const account = row.original
          const Icon = resolveAccountIcon(account)
          return (
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={cn(
                  ACCOUNT_TYPE_MARK_CLASS[account.type],
                  "size-8 shrink-0 rounded-[10px]",
                )}
              >
                {createElement(Icon, {
                  className: "size-4",
                  "aria-hidden": true,
                })}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-foreground">
                  {account.name}
                </p>
                <p className="truncate text-[10.5px] text-muted-foreground">
                  {account.institution_name?.trim() || "No institution"}
                </p>
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: "type",
        header: "Type",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="text-xs font-medium text-soft">
            {ACCOUNT_TYPE_LABELS[row.original.type]}
          </span>
        ),
      },
      {
        accessorKey: "account_number_last4",
        header: "Account no.",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {formatMaskedLast4(row.original.account_number_last4)}
          </span>
        ),
      },
      {
        accessorKey: "updated_at",
        header: "Updated",
        enableSorting: true,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {formatShortUpdatedDate(row.original.updated_at)}
          </span>
        ),
      },
      {
        accessorKey: "balance_minor",
        header: "Balance",
        enableSorting: true,
        meta: { align: "right" },
        cell: ({ row }) => {
          const account = row.original
          const minorUnit = getAccountMinorExponent(
            account.currency_code,
            account,
          )
          const balanceMeta = getAccountBalancePresentation(account)
          const amountText = hideBalances
            ? BALANCE_PRIVACY_MASK
            : formatAccountAmountOrMask(
                balanceMeta.displayMinor,
                account.currency_code,
                false,
                minorUnit,
              )

          return (
            <div className="text-right tabular-nums">
              <p
                aria-label={
                  hideBalances ? "Account balance hidden" : undefined
                }
                className={cn(
                  "text-xs font-bold",
                  !hideBalances && balanceMeta.isNegative
                    ? "text-type-expense"
                    : "text-foreground",
                )}
              >
                {amountText}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {balanceMeta.isLiability
                  ? `Liability · ${account.currency_code}`
                  : account.currency_code}
              </p>
            </div>
          )
        },
      },
      {
        accessorKey: "is_active",
        header: "Status",
        enableSorting: false,
        cell: ({ row }) => (
          <span
            className={cn(
              "acct-status-pill",
              !row.original.is_active && "is-inactive",
            )}
          >
            {row.original.is_active ? "Active" : "Inactive"}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="sr-only">Actions</span>,
        enableSorting: false,
        meta: { align: "right" },
        cell: ({ row }) => {
          const account = row.original
          return (
            <AccountRowActions
              isActive={account.is_active}
              isReconciling={reconcilingAccountId === account.account_id}
              onInspect={() => onInspect(account)}
              onEdit={() => onEdit(account)}
              onToggleActive={() => onToggleActive(account)}
              onReconcileBalance={() => onReconcileBalance(account)}
            />
          )
        },
      },
    ],
    [
      hideBalances,
      onEdit,
      onInspect,
      onReconcileBalance,
      onToggleActive,
      reconcilingAccountId,
    ],
  )

  if (buckets.length === 0) {
    return (
      <DataTableBase
        columns={columns}
        data={[]}
        sorting={sorting}
        onSortingChange={handleSortingChange}
        emptyMessage={emptyMessage}
      />
    )
  }

  return (
    <div className="space-y-4">
      {buckets.map((bucket) => (
        <div key={bucket.key} className="space-y-2">
          {isGrouped && bucket.label ? (
            <div className="flex items-center justify-between px-1 text-[11px] font-bold tracking-[0.015em] text-soft">
              <span>{bucket.label}</span>
              <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                {bucket.items.length}{" "}
                {bucket.items.length === 1 ? "account" : "accounts"}
              </span>
            </div>
          ) : null}

          <DataTableBase
            columns={columns}
            data={bucket.items}
            sorting={sorting}
            onSortingChange={handleSortingChange}
            emptyMessage={emptyMessage}
            rowClassName={(account) =>
              cn(
                selectedAccountId === account.account_id && "bg-hover",
                !account.is_active && "opacity-75",
              )
            }
            onRowActivate={onInspect}
            getRowAriaLabel={(account) =>
              `Inspect ${account.name} account details`
            }
          />
        </div>
      ))}
    </div>
  )
}
