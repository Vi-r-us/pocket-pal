import { createElement, useMemo, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ToggleLeft,
  ToggleRight,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/components/ui/segmented-control"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import {
  formatShortDateLabel,
  formatSignedMinorCurrency,
  getSavingsTransferBadgeLabel,
} from "@/features/transactions/utils/presentation"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type { AccountListItem, CreditCardStatement } from "@/types/account"
import type { TransactionListItem } from "@/types/transaction"
import {
  fetchAccountActivity,
  reverseRepaymentTransaction,
} from "../api/creditCard"
import { AccountBillsTab } from "./AccountBillsTab"
import {
  classifyCardMovementKind,
  filterCreditCardActivity,
  type CardActivityFilter,
} from "../utils/creditCard"
import { ACCOUNT_TYPE_MARK_CLASS, resolveAccountIcon } from "../utils/icons"
import {
  ACCOUNT_TYPE_LABELS,
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  formatMaskedLast4,
  getAccountBalancePresentation,
  getAccountMinorExponent,
  getCreditUtilization,
  toMinorNumber,
} from "../utils/portfolio"

export type InspectorTab = "overview" | "activity" | "bills" | "settings"

const CARD_INSPECTOR_TABS: ReadonlyArray<SegmentedControlOption<InspectorTab>> = [
  { value: "overview", label: "Overview", ariaLabel: "Account overview" },
  { value: "activity", label: "Activity", ariaLabel: "Account activity" },
  { value: "bills", label: "Bills", ariaLabel: "Credit card bills and statements" },
  {
    value: "settings",
    label: "Settings",
    ariaLabel: "Account details and settings",
  },
]

const NON_CARD_INSPECTOR_TABS: ReadonlyArray<SegmentedControlOption<InspectorTab>> = [
  { value: "overview", label: "Overview", ariaLabel: "Account overview" },
  { value: "activity", label: "Activity", ariaLabel: "Account activity" },
  {
    value: "settings",
    label: "Settings",
    ariaLabel: "Account details and settings",
  },
]

const CARD_ACTIVITY_FILTERS: ReadonlyArray<
  SegmentedControlOption<CardActivityFilter>
> = [
  { value: "all", label: "All", ariaLabel: "All card activity" },
  { value: "purchases", label: "Purchases", ariaLabel: "Card purchases" },
  { value: "refunds", label: "Refunds", ariaLabel: "Card refunds" },
  { value: "repayments", label: "Repayments", ariaLabel: "Card repayments" },
]

type AccountInspectorSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  account: AccountListItem | null
  initialTab?: InspectorTab
  isLoadingPortfolio: boolean
  hideBalances: boolean
  reconcilingAccountId: number | null
  onEdit: (account: AccountListItem) => void
  onToggleActive: (account: AccountListItem) => void
  onReconcileBalance: (account: AccountListItem) => void
  onViewInTransactions: (account: AccountListItem) => void
  onPayCard?: (account: AccountListItem, statement?: CreditCardStatement) => void
  onRecordPurchase?: (account: AccountListItem) => void
  onRecordRefund?: (account: AccountListItem) => void
  onRecordStatement?: (account: AccountListItem) => void
  onViewStatement?: (account: AccountListItem, statement: CreditCardStatement) => void
  onReversedRepayment?: () => void
}

const formatDayMetadata = (day: number | null | undefined): string => {
  if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 31) {
    return "Not set"
  }
  return `Day ${day} of month`
}

const formatFullTimestamp = (isoString?: string): string => {
  if (!isoString) return "Not recorded"
  const timestamp = Date.parse(isoString)
  if (!Number.isFinite(timestamp)) return "Not recorded"
  return new Date(timestamp).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

export const AccountInspectorSheet = ({
  open,
  onOpenChange,
  account,
  initialTab = "overview",
  isLoadingPortfolio,
  hideBalances,
  reconcilingAccountId,
  onEdit,
  onToggleActive,
  onReconcileBalance,
  onViewInTransactions,
  onPayCard,
  onRecordPurchase,
  onRecordRefund,
  onRecordStatement,
  onViewStatement,
  onReversedRepayment,
}: AccountInspectorSheetProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [activeTab, setActiveTab] = useState<InspectorTab>(initialTab)
  const [activityFilter, setActivityFilter] = useState<CardActivityFilter>("all")
  const [confirmReverseTx, setConfirmReverseTx] =
    useState<TransactionListItem | null>(null)
  const [reverseError, setReverseError] = useState<string>("")

  const activityQuery = useQuery({
    queryKey: ["accounts", "activity", account?.account_id],
    queryFn: () => fetchAccountActivity(account!.account_id, 50),
    enabled: open && Boolean(account?.account_id) && activeTab === "activity",
  })

  const filteredActivity = useMemo(
    () =>
      account?.type === "credit_card"
        ? filterCreditCardActivity(activityQuery.data?.items ?? [], activityFilter)
        : (activityQuery.data?.items ?? []),
    [account?.type, activityFilter, activityQuery.data?.items],
  )

  const reverseMutation = useMutation({
    mutationFn: async (transactionId: number) => {
      await reverseRepaymentTransaction(transactionId)
    },
    onSuccess: () => {
      setConfirmReverseTx(null)
      setReverseError("")
      void activityQuery.refetch()
      onReversedRepayment?.()
      toast.success("Linked repayment reversed on both bank and card accounts.")
    },
    onError: (err) => {
      setReverseError(
        getInlineErrorMessage(err, "Could not reverse linked repayment."),
      )
    },
  })

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setActiveTab("overview")
      setActivityFilter("all")
      setConfirmReverseTx(null)
      setReverseError("")
    }
    onOpenChange(nextOpen)
  }

  const renderContent = () => {
    if (!account) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <SheetTitle className="text-base font-bold text-foreground">
            {isLoadingPortfolio ? "Loading account..." : "No account selected"}
          </SheetTitle>
          <SheetDescription className="mt-1.5 text-xs text-muted-foreground">
            {isLoadingPortfolio
              ? "Fetching latest account metadata and balance."
              : "Choose any account card or table row to inspect its recorded details."}
          </SheetDescription>
        </div>
      )
    }

    const Icon = resolveAccountIcon(account)
    const minorUnit = getAccountMinorExponent(account.currency_code, account)
    const balanceMeta = getAccountBalancePresentation(account)
    const creditUtil = getCreditUtilization(account)
    const isReconciling = reconcilingAccountId === account.account_id
    const subtitleParts = [
      account.institution_name?.trim() || ACCOUNT_TYPE_LABELS[account.type],
      account.account_number_last4?.trim()
        ? formatMaskedLast4(account.account_number_last4)
        : null,
    ].filter(Boolean)

    const formattedPrimaryAmount = hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(
          balanceMeta.displayMinor,
          account.currency_code,
          false,
          minorUnit,
        )

    const formattedOpeningBalance = hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(
          toMinorNumber(account.opening_balance_minor),
          account.currency_code,
          false,
          minorUnit,
        )

    const formattedRawBalance = hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(
          toMinorNumber(account.balance_minor),
          account.currency_code,
          false,
          minorUnit,
        )

    const barWidth =
      creditUtil?.utilizationPercent != null
        ? Math.min(100, Math.max(0, creditUtil.utilizationPercent))
        : 0

    return (
      <>
        <div className="flex items-start justify-between gap-3 border-b border-stroke px-6 pb-4 pt-4 md:pt-6">
          <div className="min-w-0">
            <SheetTitle className="text-[19px] font-bold leading-tight tracking-[-0.045em] text-foreground">
              {account.type === "credit_card"
                ? "Credit card details"
                : "Account details"}
            </SheetTitle>
            <SheetDescription className="mt-1 truncate text-xs text-muted-foreground">
              {account.name} · Recorded ledger details
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => handleOpenChange(false)}
            aria-label="Close account details"
            className="size-11 shrink-0 rounded-[11px] border-stroke-strong bg-background-alt text-soft hover:bg-raised hover:text-foreground sm:size-9"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div className="rounded-[18px] border border-stroke-strong bg-gradient-to-br from-chip via-surface to-surface-alt p-5">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  ACCOUNT_TYPE_MARK_CLASS[account.type],
                  "size-10 shrink-0 rounded-[13px]",
                )}
              >
                {createElement(Icon, {
                  className: "size-5",
                  "aria-hidden": true,
                })}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold text-foreground">
                  {account.name}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  {subtitleParts.join(" · ")} · {account.currency_code}
                </p>
              </div>
            </div>

            <div
              aria-label={hideBalances ? "Account balance hidden" : undefined}
              className={cn(
                "mt-5 truncate text-[30px] font-extrabold leading-tight tracking-[-0.05em] tabular-nums",
                !hideBalances && balanceMeta.isNegative
                  ? "text-type-expense"
                  : "text-foreground",
              )}
            >
              {formattedPrimaryAmount}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>{balanceMeta.label}</span>
              <span
                className={cn(
                  "acct-status-pill",
                  !account.is_active && "is-inactive",
                )}
              >
                {account.is_active ? "Active" : "Inactive"}
              </span>
            </div>
          </div>

          <SegmentedControl
            value={
              account.type !== "credit_card" && activeTab === "bills"
                ? "overview"
                : activeTab
            }
            onValueChange={(value) => setActiveTab(value)}
            options={
              account.type === "credit_card"
                ? CARD_INSPECTOR_TABS
                : NON_CARD_INSPECTOR_TABS
            }
            ariaLabel="Account inspector sections"
            className="w-full"
            itemClassName="flex-1 text-[11px]"
          />

          {activeTab === "overview" ? (
            <div className="space-y-4">
              {account.type === "credit_card" ? (
                <div className="grid grid-cols-2 gap-2">
                  {onPayCard ? (
                    <Button
                      type="button"
                      disabled={!account.is_active}
                      onClick={() => onPayCard(account)}
                      className="v3-cta-primary h-10 gap-1.5 rounded-[12px] px-3 text-[11px] font-bold"
                    >
                      <ArrowLeftRight className="size-3.5" aria-hidden />
                      <span>Pay card</span>
                    </Button>
                  ) : null}
                  {onRecordPurchase ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!account.is_active}
                      onClick={() => onRecordPurchase(account)}
                      className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      <span>Add purchase</span>
                    </Button>
                  ) : null}
                  {onRecordRefund ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!account.is_active}
                      onClick={() => onRecordRefund(account)}
                      className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                    >
                      <RefreshCw className="size-3.5" aria-hidden />
                      <span>Record refund</span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onViewInTransactions(account)}
                    className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                  >
                    <span>Transactions</span>
                    <ArrowUpRight className="size-3.5" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isReconciling}
                    onClick={() => onReconcileBalance(account)}
                    className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                  >
                    <RefreshCw
                      className={
                        isReconciling ? "size-3.5 animate-spin" : "size-3.5"
                      }
                      aria-hidden
                    />
                    <span>Reconcile</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onToggleActive(account)}
                    className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                  >
                    {account.is_active ? (
                      <ToggleLeft className="size-3.5" aria-hidden />
                    ) : (
                      <ToggleRight className="size-3.5" aria-hidden />
                    )}
                    <span>{account.is_active ? "Deactivate" : "Activate"}</span>
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    onClick={() => onViewInTransactions(account)}
                    className="v3-cta-primary h-10 gap-1.5 rounded-[12px] px-3 text-[11px] font-bold"
                  >
                    <span>View in Transactions</span>
                    <ArrowUpRight className="size-3.5" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onEdit(account)}
                    className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                  >
                    <Pencil className="size-3.5" aria-hidden />
                    <span>Edit account</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isReconciling}
                    onClick={() => onReconcileBalance(account)}
                    className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                  >
                    <RefreshCw
                      className={
                        isReconciling ? "size-3.5 animate-spin" : "size-3.5"
                      }
                      aria-hidden
                    />
                    <span>Reconcile balance</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onToggleActive(account)}
                    className="h-10 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-[11px] font-bold text-foreground hover:bg-raised"
                  >
                    {account.is_active ? (
                      <ToggleLeft className="size-3.5" aria-hidden />
                    ) : (
                      <ToggleRight className="size-3.5" aria-hidden />
                    )}
                    <span>
                      {account.is_active ? "Deactivate" : "Activate"}
                    </span>
                  </Button>
                </div>
              )}

              {account.type === "credit_card" && creditUtil ? (
                <div className="space-y-2.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.04em] text-soft">
                    Credit card ledger & limit
                  </h3>
                  <dl className="divide-y divide-stroke rounded-[16px] border border-stroke bg-background-alt px-3.5 text-xs">
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted-foreground">Credit limit</dt>
                      <dd className="font-semibold text-foreground tabular-nums">
                        {creditUtil.limitMinor !== null
                          ? hideBalances
                            ? BALANCE_PRIVACY_MASK
                            : formatAccountAmountOrMask(
                                creditUtil.limitMinor,
                                account.currency_code,
                                false,
                                minorUnit,
                              )
                          : "Not configured"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted-foreground">
                        Outstanding liability
                      </dt>
                      <dd className="font-semibold text-foreground tabular-nums">
                        {hideBalances
                          ? BALANCE_PRIVACY_MASK
                          : formatAccountAmountOrMask(
                              creditUtil.usedMinor,
                              account.currency_code,
                              false,
                              minorUnit,
                            )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted-foreground">
                        Available credit
                      </dt>
                      <dd className="font-semibold text-foreground tabular-nums">
                        {creditUtil.availableMinor !== null
                          ? hideBalances
                            ? BALANCE_PRIVACY_MASK
                            : formatAccountAmountOrMask(
                                creditUtil.availableMinor,
                                account.currency_code,
                                false,
                                minorUnit,
                              )
                          : "Not configured"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted-foreground">
                        Statement closing day
                      </dt>
                      <dd className="font-semibold text-foreground">
                        {formatDayMetadata(account.statement_day)}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between py-3">
                      <dt className="text-muted-foreground">
                        Payment due day
                      </dt>
                      <dd className="font-semibold text-foreground">
                        {formatDayMetadata(account.payment_due_day)}
                      </dd>
                    </div>
                  </dl>

                  <div className="space-y-2 rounded-[14px] border border-stroke-strong bg-chip p-3.5 text-[11px] leading-relaxed text-soft">
                    <div className="flex items-start gap-2">
                      <Info
                        className="mt-0.5 size-4 shrink-0 text-v3-accent"
                        aria-hidden
                      />
                      <p>
                        Utilization:{" "}
                        <b className="text-foreground tabular-nums">
                          {hideBalances
                            ? "Hidden"
                            : creditUtil.utilizationPercent !== null
                              ? `${creditUtil.utilizationPercent}%`
                              : "No limit configured"}
                        </b>{" "}
                        · Day settings are account metadata only, not an issued
                        statement bill or payment due amount.
                      </p>
                    </div>
                    {!hideBalances && creditUtil.limitMinor !== null ? (
                      <div
                        className="budget-utilization-track"
                        role="progressbar"
                        aria-label="Credit utilization"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(barWidth)}
                      >
                        <div
                          className={cn(
                            "budget-utilization-fill",
                            (creditUtil.utilizationPercent ?? 0) > 80
                              ? "is-over"
                              : (creditUtil.utilizationPercent ?? 0) >= 60
                                ? "is-near"
                                : "",
                          )}
                          style={{ width: `${barWidth.toFixed(1)}%` }}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2.5">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.04em] text-soft">
                  Account overview
                </h3>
                <dl className="divide-y divide-stroke rounded-[16px] border border-stroke bg-background-alt px-3.5 text-xs">
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">Account type</dt>
                    <dd className="font-semibold text-foreground">
                      {ACCOUNT_TYPE_LABELS[account.type]}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">Institution</dt>
                    <dd className="font-semibold text-foreground">
                      {account.institution_name?.trim() || "Not specified"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">Currency</dt>
                    <dd className="font-semibold text-foreground">
                      {account.currency_code}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">Account number</dt>
                    <dd className="font-mono font-semibold text-foreground tabular-nums">
                      {formatMaskedLast4(account.account_number_last4)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">Net worth</dt>
                    <dd className="font-semibold text-foreground">
                      {account.include_in_net_worth !== false
                        ? "Included"
                        : "Excluded"}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          ) : activeTab === "activity" ? (
            <div className="space-y-3.5">
              {account.type === "credit_card" ? (
                <SegmentedControl
                  value={activityFilter}
                  onValueChange={(value) =>
                    setActivityFilter(value as CardActivityFilter)
                  }
                  options={CARD_ACTIVITY_FILTERS}
                  ariaLabel="Filter credit card activity"
                  className="w-full"
                  itemClassName="flex-1 text-[10.5px]"
                />
              ) : null}

              {confirmReverseTx ? (
                <div className="space-y-2.5 rounded-[14px] border border-destructive/40 bg-destructive/10 p-3.5 text-xs">
                  <p className="font-bold text-foreground">
                    Reverse linked repayment ({confirmReverseTx.description || "Repayment"})?
                  </p>
                  <p className="text-[11px] text-soft">
                    This atomically deletes both paired transfer rows, restores funds to the bank/savings source account, and restores card debt.
                  </p>
                  {reverseError ? (
                    <p className="text-[11px] font-semibold text-type-expense">
                      {reverseError}
                    </p>
                  ) : null}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={reverseMutation.isPending}
                      onClick={() => {
                        setConfirmReverseTx(null)
                        setReverseError("")
                      }}
                      className="flex-1"
                    >
                      Keep
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={reverseMutation.isPending}
                      onClick={() =>
                        reverseMutation.mutate(confirmReverseTx.transaction_id)
                      }
                      className="flex-1 gap-1.5"
                    >
                      {reverseMutation.isPending ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <RotateCcw className="size-3.5" aria-hidden />
                      )}
                      <span>Confirm reversal</span>
                    </Button>
                  </div>
                </div>
              ) : null}

              {activityQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full rounded-[14px]" />
                  <Skeleton className="h-14 w-full rounded-[14px]" />
                  <Skeleton className="h-14 w-full rounded-[14px]" />
                </div>
              ) : activityQuery.isError ? (
                <div className="rounded-[14px] border border-destructive/30 bg-destructive/10 p-4 text-xs text-type-expense">
                  Could not load recorded account activity.
                </div>
              ) : filteredActivity.length === 0 ? (
                <div className="rounded-[14px] border border-stroke bg-background-alt px-4 py-8 text-center text-xs text-muted-foreground">
                  No recorded movements match this view yet.
                </div>
              ) : (
                <div className="divide-y divide-stroke overflow-hidden rounded-[16px] border border-stroke bg-background-alt">
                  {filteredActivity.map((tx) => {
                    const kind = classifyCardMovementKind(tx)
                    const transferBadge = getSavingsTransferBadgeLabel(
                      tx.metadata,
                      tx.type,
                    )
                    const isRepayment = kind === "repayment"
                    return (
                      <div
                        key={tx.transaction_id}
                        className="flex items-center gap-3 px-3.5 py-3 text-xs"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-stroke bg-chip text-soft">
                          {kind === "repayment" ? (
                            <ArrowLeftRight className="size-3.5 text-v3-accent" aria-hidden />
                          ) : kind === "refund" ? (
                            <RefreshCw className="size-3.5 text-type-income" aria-hidden />
                          ) : tx.type === "income" ? (
                            <ArrowDownLeft className="size-3.5 text-type-income" aria-hidden />
                          ) : (
                            <ArrowUpRight className="size-3.5 text-type-expense" aria-hidden />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-foreground">
                            {tx.description ||
                              (isRepayment
                                ? "Card repayment"
                                : kind === "refund"
                                  ? "Merchant refund"
                                  : tx.category?.name || "Movement")}
                          </p>
                          <p className="mt-0.5 truncate text-[10.5px] text-muted-foreground">
                            {formatShortDateLabel(tx.timestamp)}
                            {transferBadge
                              ? ` · ${transferBadge}`
                              : tx.category?.name
                                ? ` · ${tx.category.name}`
                                : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 text-right">
                          <span
                            className={cn(
                              "font-bold tabular-nums",
                              kind === "refund" || tx.type === "income"
                                ? "text-type-income"
                                : kind === "purchase" || tx.type === "expense"
                                  ? "text-type-expense"
                                  : "text-foreground",
                            )}
                          >
                            {hideBalances
                              ? BALANCE_PRIVACY_MASK
                              : formatSignedMinorCurrency(
                                  tx.amount_minor,
                                  tx.currency,
                                  tx.type,
                                  tx.metadata,
                                )}
                          </span>
                          {isRepayment ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Reverse linked repayment"
                              title="Reverse linked repayment"
                              onClick={() => {
                                setConfirmReverseTx(tx)
                                setReverseError("")
                              }}
                              className="size-7 text-muted-foreground hover:text-type-expense"
                            >
                              <RotateCcw className="size-3.5" aria-hidden />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={() => onViewInTransactions(account)}
                className="h-10 w-full gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold"
              >
                <span>Open full ledger in Transactions</span>
                <ArrowUpRight className="size-3.5" aria-hidden />
              </Button>
            </div>
          ) : activeTab === "bills" && account.type === "credit_card" ? (
            <AccountBillsTab
              card={account}
              hideBalances={hideBalances}
              onRecordStatement={(cardItem) => onRecordStatement?.(cardItem)}
              onViewStatement={(cardItem, stmt) => onViewStatement?.(cardItem, stmt)}
              onPayCard={onPayCard}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-[14px] border border-stroke-strong bg-chip px-3.5 py-3 text-[11px] leading-relaxed text-soft">
                <Shield
                  className="mt-0.5 size-4 shrink-0 text-v3-accent"
                  aria-hidden
                />
                <p>
                  Editing an opening balance adjusts the recorded current balance
                  by the difference between the old and new opening amounts.
                  Recorded transactions are preserved.
                </p>
              </div>

              <dl className="divide-y divide-stroke rounded-[16px] border border-stroke bg-background-alt px-3.5 text-xs">
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">Opening balance</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {formattedOpeningBalance}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">
                    Recorded balance (signed)
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {formattedRawBalance}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">Display order</dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {account.display_order ?? 0}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">Last updated</dt>
                  <dd className="font-semibold text-foreground">
                    {formatFullTimestamp(account.updated_at)}
                  </dd>
                </div>
                <div className="flex flex-col gap-1 py-3">
                  <dt className="text-muted-foreground">Notes</dt>
                  <dd className="whitespace-pre-wrap break-words text-xs font-medium text-foreground">
                    {account.notes?.trim() || "No notes recorded."}
                  </dd>
                </div>
              </dl>

              <p className="rounded-[13px] border border-stroke bg-background-alt/60 px-3.5 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                Account deletion is disabled in Phase 1 to safeguard linked
                transaction ledgers. Use Deactivate to hide dormant accounts from
                default views.
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 border-t border-stroke bg-background/70 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            className="h-11 flex-1 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold text-soft hover:bg-raised hover:text-foreground"
          >
            Close
          </Button>
          <Button
            type="button"
            onClick={() => onEdit(account)}
            className="v3-cta-primary h-11 flex-1 gap-1.5 rounded-[12px] text-xs font-bold"
          >
            <Pencil className="size-3.5" aria-hidden />
            <span>Edit account</span>
          </Button>
        </div>
      </>
    )
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground shadow-2xl",
          isCompactViewport
            ? "h-[91dvh] max-h-[91dvh] rounded-b-none rounded-t-[26px] border-x-0 border-b-0"
            : "inset-y-0 h-full w-full sm:max-w-[400px] xl:max-w-[465px]",
        )}
      >
        {isCompactViewport ? (
          <div
            className="mx-auto mt-3 h-[5px] w-[37px] shrink-0 rounded-full bg-stroke-strong"
            aria-hidden
          />
        ) : null}
        {renderContent()}
      </SheetContent>
    </Sheet>
  )
}
