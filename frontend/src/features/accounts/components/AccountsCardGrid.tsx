import { createElement, Fragment } from "react"
import { ArrowUpRight } from "lucide-react"
import { cn } from "@/lib/utils"
import type { AccountListItem } from "@/types/account"
import type { AccountGroupBucket } from "../types"
import { ACCOUNT_TYPE_MARK_CLASS, resolveAccountIcon } from "../utils/icons"
import {
  ACCOUNT_TYPE_LABELS,
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  formatMaskedLast4,
  getAccountBalancePresentation,
  getAccountMinorExponent,
  getCreditUtilization,
} from "../utils/portfolio"
import { AccountRowActions } from "./AccountRowActions"

type AccountsCardGridProps = {
  buckets: AccountGroupBucket[]
  selectedAccountId: number | null
  hideBalances: boolean
  reconcilingAccountId: number | null
  isGrouped: boolean
  onInspect: (account: AccountListItem) => void
  onEdit: (account: AccountListItem) => void
  onToggleActive: (account: AccountListItem) => void
  onReconcileBalance: (account: AccountListItem) => void
}

export const AccountsCardGrid = ({
  buckets,
  selectedAccountId,
  hideBalances,
  reconcilingAccountId,
  isGrouped,
  onInspect,
  onEdit,
  onToggleActive,
  onReconcileBalance,
}: AccountsCardGridProps) => {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {buckets.map((bucket) => (
        <Fragment key={bucket.key}>
          {isGrouped && bucket.label ? (
            <div className="col-span-full mt-1.5 flex items-center justify-between px-0.5 text-[11px] font-bold tracking-[0.015em] text-soft">
              <span>{bucket.label}</span>
              <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
                {bucket.items.length}{" "}
                {bucket.items.length === 1 ? "account" : "accounts"}
              </span>
            </div>
          ) : null}

          {bucket.items.map((account) => {
            const Icon = resolveAccountIcon(account)
            const minorUnit = getAccountMinorExponent(
              account.currency_code,
              account,
            )
            const balanceMeta = getAccountBalancePresentation(account)
            const creditUtil = getCreditUtilization(account)
            const isSelected = selectedAccountId === account.account_id
            const subtitleParts = [
              account.institution_name?.trim() ||
                ACCOUNT_TYPE_LABELS[account.type],
              account.account_number_last4?.trim()
                ? formatMaskedLast4(account.account_number_last4)
                : null,
            ].filter(Boolean)

            const formattedBalance = hideBalances
              ? BALANCE_PRIVACY_MASK
              : formatAccountAmountOrMask(
                  balanceMeta.displayMinor,
                  account.currency_code,
                  false,
                  minorUnit,
                )

            const footerSummary =
              account.type === "credit_card"
                ? hideBalances
                  ? "Credit card · details hidden"
                  : creditUtil?.limitMinor != null
                    ? `Limit ${formatAccountAmountOrMask(
                        creditUtil.limitMinor,
                        account.currency_code,
                        false,
                        minorUnit,
                      )} · ${creditUtil.utilizationPercent ?? 0}% used`
                    : "No credit limit set"
                : account.include_in_net_worth !== false
                  ? "Included in net worth"
                  : "Excluded from net worth"

            return (
              <article
                key={account.account_id}
                className={cn(
                  "acct-card flex min-w-0 flex-col overflow-hidden",
                  isSelected && "is-selected",
                  !account.is_active && "opacity-75",
                )}
              >
                <button
                  type="button"
                  onClick={() => onInspect(account)}
                  aria-label={
                    hideBalances
                      ? `Inspect ${account.name}, balance hidden`
                      : `Inspect ${account.name}, ${balanceMeta.label} ${formattedBalance}`
                  }
                  className="w-full flex-1 px-[17px] pb-[13px] pt-[17px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={cn(
                        ACCOUNT_TYPE_MARK_CLASS[account.type],
                        "size-[39px] shrink-0 rounded-[13px]",
                      )}
                    >
                      {createElement(Icon, {
                        className: "size-[19px]",
                        "aria-hidden": true,
                      })}
                    </span>

                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold leading-snug text-foreground">
                        {account.name}
                      </span>
                      <span className="mt-1 block truncate text-[10.5px] text-muted-foreground">
                        {subtitleParts.join(" · ")} · {account.currency_code}
                      </span>
                    </div>

                    <span
                      className={cn(
                        "acct-status-pill shrink-0",
                        !account.is_active && "is-inactive",
                      )}
                    >
                      {account.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>

                  <span className="mt-[18px] block text-[10px] font-medium text-muted-foreground">
                    {balanceMeta.label}
                  </span>

                  <span
                    className={cn(
                      "mt-1.5 block truncate text-[22px] font-extrabold leading-tight tracking-[-0.045em] tabular-nums sm:text-[24px]",
                      !hideBalances && balanceMeta.isNegative
                        ? "text-type-expense"
                        : "text-foreground",
                    )}
                  >
                    {formattedBalance}
                  </span>
                </button>

                <div className="mx-[17px] flex items-center justify-between gap-2 border-t border-stroke pb-3.5 pt-2.5 text-[10.5px] text-muted-foreground">
                  <span className="min-w-0 truncate">{footerSummary}</span>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onInspect(account)}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-md px-1.5 text-[10.5px] font-bold text-v3-accent transition-colors hover:bg-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>View details</span>
                      <ArrowUpRight className="size-3" aria-hidden />
                    </button>

                    <AccountRowActions
                      isActive={account.is_active}
                      isReconciling={
                        reconcilingAccountId === account.account_id
                      }
                      onInspect={() => onInspect(account)}
                      onEdit={() => onEdit(account)}
                      onToggleActive={() => onToggleActive(account)}
                      onReconcileBalance={() => onReconcileBalance(account)}
                    />
                  </div>
                </div>
              </article>
            )
          })}
        </Fragment>
      ))}
    </div>
  )
}
