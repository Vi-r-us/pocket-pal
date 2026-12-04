import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FilePlus2,
  Info,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import type {
  AccountListItem,
  BillingOverviewData,
  CreditCardStatement,
  CreditCardSummaryData,
} from "@/types/account"
import {
  formatDateOnlyShort,
  formatSignedAccountAmountOrMask,
  formatStatementCountdown,
  formatStatementCycleLabel,
  getStatementStatusBadgeMeta,
} from "../utils/billing"
import { getCardLedgerBalances } from "../utils/creditCard"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  formatMaskedLast4,
  getAccountMinorExponent,
} from "../utils/portfolio"

type CreditCardCenterProps = {
  cards: AccountListItem[]
  selectedCard: AccountListItem | null
  summaryData: CreditCardSummaryData | null
  billingOverview?: BillingOverviewData | null
  isLoadingSummary: boolean
  hideBalances: boolean
  onSelectCard: (accountId: number) => void
  onPayCard: (card: AccountListItem, targetStatement?: CreditCardStatement | null) => void
  onRecordPurchase: (card: AccountListItem) => void
  onRecordRefund: (card: AccountListItem) => void
  onInspectCard: (card: AccountListItem, initialTab?: "overview" | "activity" | "bills") => void
  onRecordStatement: (card: AccountListItem) => void
  onViewStatement: (card: AccountListItem, statement: CreditCardStatement) => void
  onAddCreditCard: () => void
}

export const CreditCardCenter = ({
  cards,
  selectedCard,
  summaryData,
  billingOverview,
  isLoadingSummary,
  hideBalances,
  onSelectCard,
  onPayCard,
  onRecordPurchase,
  onRecordRefund,
  onInspectCard,
  onRecordStatement,
  onViewStatement,
  onAddCreditCard,
}: CreditCardCenterProps) => {
  if (cards.length === 0) {
    return (
      <section aria-labelledby="credit-center-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-v3-accent">
              Credit management · Phase 2
            </span>
            <h2
              id="credit-center-heading"
              className="mt-1 text-[19px] font-bold tracking-[-0.04em] text-foreground"
            >
              Credit card center
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Track card purchases, merchant refunds, utilization, and linked repayments without double-counting expenses.
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start gap-4 rounded-[20px] border border-stroke bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <span className="acct-type-mark is-credit_card size-11 shrink-0 rounded-[14px]">
              <CreditCard className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-xs font-bold text-foreground">
                No credit cards in this portfolio
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Add a credit-card account to track debt, credit utilization, refunds, and linked bank repayments.
              </p>
            </div>
          </div>
          <Button
            type="button"
            onClick={onAddCreditCard}
            className="v3-cta-primary h-11 shrink-0 gap-1.5 rounded-[12px] px-4 text-xs font-bold"
          >
            <Plus className="size-3.5" aria-hidden />
            <span>Add a credit card</span>
          </Button>
        </div>
      </section>
    )
  }

  const card = summaryData?.card ?? selectedCard ?? cards[0]
  const minorUnit = getAccountMinorExponent(card.currency_code, card)
  const metrics = getCardLedgerBalances(card)

  const formatMoney = (minor: number | null) => {
    if (minor === null) return "Not configured"
    return hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(minor, card.currency_code, false, minorUnit)
  }

  const barWidth =
    metrics.utilizationPct != null
      ? Math.min(100, Math.max(0, metrics.utilizationPct))
      : 0

  const subtitle = [
    card.institution_name?.trim() || "Credit card",
    card.account_number_last4?.trim()
      ? formatMaskedLast4(card.account_number_last4)
      : "No card digits",
  ].join(" · ")

  const utilizationToneClass =
    (metrics.utilizationPct ?? 0) > 80
      ? "is-over"
      : (metrics.utilizationPct ?? 0) >= 60
        ? "is-near"
        : ""

  const billingSummary = summaryData?.billing_summary
  const latestStatement = billingSummary?.latest_statement ?? summaryData?.latest_statement ?? null
  const upcomingStatement = billingSummary?.upcoming_due ?? summaryData?.upcoming_due ?? latestStatement
  const statusMeta = latestStatement ? getStatementStatusBadgeMeta(latestStatement.status) : null

  return (
    <section aria-labelledby="credit-center-heading" className="space-y-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-v3-accent">
            Credit management & billing
          </span>
          <h2
            id="credit-center-heading"
            className="mt-1 text-[19px] font-bold tracking-[-0.04em] text-foreground"
          >
            Credit card center
          </h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Purchases count as spending on purchase dates. Statements track issuer due dates while repayments move cash without duplicating expenses.
          </p>
        </div>

        {cards.length > 1 ? (
          <div className="w-full sm:w-auto sm:min-w-[220px]">
            <Select
              surface="v4"
              value={String(card.account_id)}
              onValueChange={(value) => onSelectCard(Number(value))}
            >
              <SelectTrigger
                aria-label="Choose credit card"
                className="min-h-[44px] w-full rounded-[12px] border-stroke-strong bg-background-alt text-xs font-semibold sm:min-h-[40px]"
              >
                <SelectValue placeholder="Choose credit card" />
              </SelectTrigger>
              <SelectContent>
                {cards.map((item) => (
                  <SelectItem key={item.account_id} value={String(item.account_id)}>
                    {item.name} ({item.currency_code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <div className="inline-flex h-10 items-center gap-2 self-start rounded-[11px] border border-stroke-strong bg-background-alt px-3 text-[11px] font-semibold text-soft sm:self-auto">
            <CreditCard className="size-3.5 text-type-expense" aria-hidden />
            <span>
              {card.account_number_last4
                ? formatMaskedLast4(card.account_number_last4)
                : card.name}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 items-stretch gap-3.5 lg:grid-cols-[minmax(0,1.24fr)_minmax(0,0.76fr)]">
        <article className="min-w-0 rounded-[22px] border border-stroke-strong bg-gradient-to-br from-type-expense/[0.06] via-surface to-surface p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="acct-type-mark is-credit_card size-11 shrink-0 rounded-[14px]">
              <CreditCard className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-sm font-bold text-foreground">
                  {card.name}
                </h3>
                {metrics.overpaymentCreditMinor > 0 ? (
                  <span className="rounded-md border border-status-active/30 bg-chip px-2 py-0.5 text-[10px] font-bold text-type-income">
                    Credit balance
                  </span>
                ) : null}
                {!card.is_active ? (
                  <span className="acct-status-pill is-inactive">Inactive</span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {subtitle}
              </p>
            </div>
            <span className="shrink-0 rounded-[9px] bg-chip px-2.5 py-1 text-[10px] font-bold text-soft">
              {card.currency_code}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-[16px] border border-stroke-strong bg-surface-alt/70 p-3.5 sm:grid-cols-3 sm:gap-0 sm:px-2 sm:py-4">
            <div className="col-span-2 min-w-0 border-b border-stroke pb-3 sm:col-span-1 sm:border-b-0 sm:border-r sm:px-3.5 sm:pb-0">
              <span className="block text-[10px] text-muted-foreground">
                {metrics.overpaymentCreditMinor > 0
                  ? "Overpayment credit"
                  : "Current outstanding"}
              </span>
              <strong
                className={cn(
                  "mt-1.5 block truncate text-[22px] font-extrabold tracking-[-0.04em] tabular-nums sm:text-[23px]",
                  metrics.overpaymentCreditMinor > 0
                    ? "text-type-income"
                    : metrics.outstandingDebtMinor > 0
                      ? "text-type-expense"
                      : "text-foreground",
                )}
              >
                {metrics.overpaymentCreditMinor > 0
                  ? formatMoney(metrics.overpaymentCreditMinor)
                  : formatMoney(metrics.outstandingDebtMinor)}
              </strong>
              <span className="mt-1 block text-[10px] text-muted-foreground">
                {metrics.overpaymentCreditMinor > 0
                  ? "Positive card credit balance"
                  : "Ledger debt owed on this card"}
              </span>
            </div>

            <div className="min-w-0 sm:border-r sm:border-stroke sm:px-3.5">
              <span className="block text-[10px] text-muted-foreground">
                Estimated available credit
              </span>
              <strong className="mt-1.5 block truncate text-[17px] font-extrabold tracking-[-0.03em] text-foreground tabular-nums sm:text-[20px]">
                {formatMoney(metrics.availableCreditMinor)}
              </strong>
              <span className="mt-1 block text-[10px] text-muted-foreground">
                {metrics.limitMinor !== null
                  ? metrics.isOverLimit
                    ? "Over configured limit"
                    : "Limit after current debt"
                  : "Add a credit limit"}
              </span>
            </div>

            <div className="min-w-0 sm:px-3.5">
              <span className="block text-[10px] text-muted-foreground">
                Credit limit
              </span>
              <strong className="mt-1.5 block truncate text-[17px] font-extrabold tracking-[-0.03em] text-foreground tabular-nums sm:text-[20px]">
                {formatMoney(metrics.limitMinor)}
              </strong>
              <span className="mt-1 block text-[10px] text-muted-foreground">
                {metrics.utilizationPct !== null && !hideBalances
                  ? `${metrics.utilizationPct}% utilized`
                  : metrics.limitMinor === null
                    ? "Limit not entered"
                    : "Balance hidden"}
              </span>
            </div>
          </div>

          <div className="my-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-soft">
              <span>
                Credit used{" "}
                <strong className="font-bold text-foreground tabular-nums">
                  {hideBalances
                    ? BALANCE_PRIVACY_MASK
                    : metrics.utilizationPct !== null
                      ? `${metrics.utilizationPct}%`
                      : "—"}
                </strong>
              </span>
              <span>
                Available{" "}
                <strong className="font-semibold text-foreground tabular-nums">
                  {formatMoney(metrics.availableCreditMinor)}
                </strong>
              </span>
            </div>

            <div
              className="budget-utilization-track h-2"
              role="progressbar"
              aria-label="Credit utilization"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={hideBalances ? 0 : Math.round(barWidth)}
            >
              <div
                className={cn("budget-utilization-fill", utilizationToneClass)}
                style={{ width: `${hideBalances ? 0 : barWidth.toFixed(1)}%` }}
              />
            </div>

            <p className="text-[10px] text-muted-foreground">
              Credit limit {formatMoney(metrics.limitMinor)} · Liability debt only, not counted again when repaid.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => onPayCard(card)}
              disabled={!card.is_active}
              className="v3-cta-primary min-h-[44px] w-full gap-1.5 rounded-[12px] px-4 text-xs font-bold sm:min-h-[40px] sm:w-auto"
            >
              <ArrowLeftRight className="size-3.5" aria-hidden />
              <span>Pay card</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => onRecordPurchase(card)}
              disabled={!card.is_active}
              className="min-h-[44px] flex-1 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-xs font-bold text-foreground hover:bg-raised sm:min-h-[40px] sm:flex-initial"
            >
              <Plus className="size-3.5" aria-hidden />
              <span>Add purchase</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => onRecordRefund(card)}
              disabled={!card.is_active}
              className="min-h-[44px] flex-1 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt px-3 text-xs font-bold text-foreground hover:bg-raised sm:min-h-[40px] sm:flex-initial"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              <span>Record refund</span>
            </Button>
          </div>
        </article>

        <article className="flex min-w-0 flex-col rounded-[22px] border border-stroke-strong bg-gradient-to-b from-surface-alt to-surface p-4 shadow-sm sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="block text-[9px] font-bold uppercase tracking-[0.09em] text-muted-foreground">
                STATEMENT & DUE
              </span>
              <h4 className="mt-1 text-[13px] font-bold tracking-[-0.02em] text-foreground">
                {latestStatement
                  ? formatStatementCycleLabel(
                      latestStatement.period_start,
                      latestStatement.period_end,
                    )
                  : "Recorded billing summary"}
              </h4>
            </div>
            {latestStatement && statusMeta ? (
              <button
                type="button"
                onClick={() => onViewStatement(card, latestStatement)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[9px] border px-2.5 py-1 text-[10px] font-bold transition-colors hover:opacity-90",
                  statusMeta.tone === "settled"
                    ? "border-status-active/30 bg-chip text-type-income"
                    : statusMeta.tone === "past-due"
                      ? "border-destructive/30 bg-destructive/15 text-type-expense"
                      : "border-warning/30 bg-warning-wash text-warning",
                )}
              >
                <span>{statusMeta.label}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-[9px] border border-stroke-strong bg-chip px-2.5 py-1 text-[10px] font-bold text-v3-accent">
                <ShieldCheck className="size-3.5" aria-hidden />
                <span>Unbilled only</span>
              </span>
            )}
          </div>

          {isLoadingSummary && !summaryData ? (
            <div className="mt-4 space-y-3">
              <Skeleton className="h-8 w-36" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <div className="mt-3 flex-1 space-y-2.5">
              {latestStatement ? (
                <>
                  <div className="pb-1">
                    <span className="block text-[10px] text-muted-foreground">
                      {latestStatement.is_paid
                        ? "Latest statement billed (settled)"
                        : "Remaining on latest statement"}
                    </span>
                    <strong className="mt-1 block text-[26px] font-extrabold leading-tight tracking-[-0.045em] text-foreground tabular-nums">
                      {formatMoney(
                        latestStatement.is_paid
                          ? latestStatement.billed_amount_minor
                          : latestStatement.remaining_amount_minor,
                      )}
                    </strong>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      {formatStatementCountdown(latestStatement)} · Issued{" "}
                      {formatDateOnlyShort(latestStatement.statement_date)}
                    </span>
                  </div>

                  <div className="divide-y divide-stroke border-y border-stroke text-[11px]">
                    <div className="flex items-center justify-between gap-2 py-2">
                      <span className="text-muted-foreground">Issued · Paid</span>
                      <strong className="font-semibold text-foreground tabular-nums">
                        {formatMoney(latestStatement.billed_amount_minor)} ·{" "}
                        {formatMoney(latestStatement.paid_amount_minor)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <span className="text-muted-foreground">Minimum due left</span>
                      <strong
                        className={cn(
                          "font-semibold tabular-nums",
                          latestStatement.minimum_satisfied
                            ? "text-type-income"
                            : "text-warning",
                        )}
                      >
                        {latestStatement.minimum_due_minor != null
                          ? latestStatement.minimum_satisfied
                            ? "Satisfied"
                            : formatMoney(latestStatement.minimum_due_remaining_minor)
                          : "Not set"}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <span className="text-muted-foreground">Actual due date</span>
                      <strong className="font-semibold text-foreground">
                        {formatDateOnlyShort(latestStatement.due_date)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2">
                      <span className="text-muted-foreground">Unbilled activity</span>
                      <strong className="font-semibold text-foreground tabular-nums">
                        {formatMoney(billingSummary?.unbilled_activity_minor ?? 0)}
                      </strong>
                    </div>
                  </div>

                  {latestStatement.reconciliation_status === "mismatch" ? (
                    <button
                      type="button"
                      onClick={() => onViewStatement(card, latestStatement)}
                      className="flex w-full items-start gap-2 rounded-[12px] border border-warning/35 bg-warning-wash/60 p-2.5 text-left text-[10px] leading-relaxed text-soft hover:bg-warning-wash"
                    >
                      <AlertTriangle
                        className="mt-0.5 size-3.5 shrink-0 text-warning"
                        aria-hidden
                      />
                      <span>
                        Cycle ledger differs by{" "}
                        <strong className="font-bold text-warning tabular-nums">
                          {latestStatement.discrepancy_minor > 0 ? "+" : "−"}
                          {formatMoney(Math.abs(latestStatement.discrepancy_minor))}
                        </strong>
                        . Inspect statement breakdown.
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-[12px] border border-stroke bg-chip p-2.5 text-[10px] text-soft">
                      <CheckCircle2
                        className="size-3.5 shrink-0 text-type-income"
                        aria-hidden
                      />
                      <span>
                        Statement matches PocketPal cycle charges. Ledger balances remain independent.
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="divide-y divide-stroke border-y border-stroke text-[11px]">
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <span className="text-muted-foreground">Unbilled net activity</span>
                      <strong className="font-semibold text-type-expense tabular-nums">
                        {formatMoney(billingSummary?.unbilled_activity_minor ?? metrics.outstandingDebtMinor)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <span className="text-muted-foreground">
                        Purchases ({summaryData?.summary?.purchases_count ?? 0})
                      </span>
                      <strong className="font-semibold text-foreground tabular-nums">
                        {formatMoney(summaryData?.summary?.purchases_minor ?? 0)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <span className="text-muted-foreground">
                        Repayments ({summaryData?.summary?.repayments_count ?? 0})
                      </span>
                      <strong className="font-semibold text-type-income tabular-nums">
                        {formatMoney(summaryData?.summary?.repayments_minor ?? 0)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 py-2.5">
                      <span className="text-muted-foreground">Funding sources</span>
                      <strong className="font-semibold text-foreground tabular-nums">
                        {summaryData?.funding_accounts?.length ?? 0} active {card.currency_code}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-[12px] border border-stroke bg-chip p-2.5 text-[10px] leading-relaxed text-soft">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-v3-accent" aria-hidden />
                    <p>
                      No issuer statements recorded yet. Record a manual statement to track due dates and minimum payments without changing card debt.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onInspectCard(card, "bills")}
              className="min-h-[40px] flex-1 rounded-[11px] border-stroke-strong bg-background-alt text-[11px] font-bold text-soft hover:bg-raised hover:text-foreground"
            >
              Statement history
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => onRecordStatement(card)}
              className="min-h-[40px] flex-1 gap-1.5 rounded-[11px] border-stroke-strong bg-chip text-[11px] font-bold text-v3-accent hover:bg-raised"
            >
              <FilePlus2 className="size-3.5" aria-hidden />
              <span>Record statement</span>
            </Button>
          </div>
        </article>
      </div>

      {billingOverview && billingOverview.open_statements_count > 0 ? (
        <div className="flex flex-col gap-3 rounded-[16px] border border-stroke bg-surface-alt/75 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:items-center">
            <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-chip text-v3-accent">
              <CalendarClock className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <strong className="block text-xs font-bold text-foreground">
                Planned payment commitments ({billingOverview.currency_code})
              </strong>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                Informational cash coverage check only — bank balances are never locked or deducted until you confirm Pay card.
              </p>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-3 gap-4 border-t border-stroke pt-2.5 text-xs sm:border-t-0 sm:pt-0">
            <div>
              <span className="block text-[9.5px] text-muted-foreground">Open dues</span>
              <strong className="font-bold text-type-expense tabular-nums">
                {hideBalances
                  ? BALANCE_PRIVACY_MASK
                  : formatAccountAmountOrMask(
                      billingOverview.total_unpaid_billed_minor,
                      billingOverview.currency_code ?? card.currency_code,
                      false,
                      minorUnit,
                    )}
              </strong>
            </div>
            <div>
              <span className="block text-[9.5px] text-muted-foreground">Bank & savings</span>
              <strong className="font-bold text-foreground tabular-nums">
                {hideBalances
                  ? BALANCE_PRIVACY_MASK
                  : formatAccountAmountOrMask(
                      billingOverview.liquid_funding_balance_minor,
                      billingOverview.currency_code ?? card.currency_code,
                      false,
                      minorUnit,
                    )}
              </strong>
            </div>
            <div>
              <span className="block text-[9.5px] text-muted-foreground">After full due</span>
              <strong
                className={cn(
                  "font-bold tabular-nums",
                  billingOverview.coverage_delta_minor >= 0
                    ? "text-type-income"
                    : "text-type-expense",
                )}
              >
                {formatSignedAccountAmountOrMask(
                  billingOverview.coverage_delta_minor,
                  billingOverview.currency_code ?? card.currency_code,
                  hideBalances,
                  true,
                  minorUnit,
                )}
              </strong>
            </div>
          </div>
        </div>
      ) : null}

      {upcomingStatement && !upcomingStatement.is_paid && upcomingStatement.account_id === card.account_id ? (
        <div className="sr-only" aria-live="polite">
          Next statement due {upcomingStatement.due_date}
        </div>
      ) : null}
    </section>
  )
}
