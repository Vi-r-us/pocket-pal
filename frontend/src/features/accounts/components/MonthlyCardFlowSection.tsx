import { useState } from "react"
import { ArrowUpRight, Info } from "lucide-react"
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
  SpendingVsRepaymentAnalyticsData,
} from "@/types/account"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  getAccountMinorExponent,
} from "../utils/portfolio"

type MonthlyCardFlowSectionProps = {
  data: SpendingVsRepaymentAnalyticsData | undefined
  isLoading: boolean
  isError: boolean
  months: 3 | 6 | 12
  onMonthsChange: (months: 3 | 6 | 12) => void
  selectedCardId: number | null
  onCardIdChange: (accountId: number | null) => void
  cards: readonly AccountListItem[]
  hideBalances: boolean
  onExploreMonthInTransactions: (yyyyMm: number, cardId?: number | null) => void
}

const MONTH_WINDOW_OPTIONS: readonly (3 | 6 | 12)[] = [3, 6, 12]

export const MonthlyCardFlowSection = ({
  data,
  isLoading,
  isError,
  months,
  onMonthsChange,
  selectedCardId,
  onCardIdChange,
  cards,
  hideBalances,
  onExploreMonthInTransactions,
}: MonthlyCardFlowSectionProps) => {
  const items = data?.items ?? []
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null)

  const resolvedMonth =
    (selectedMonthKey && items.find((i) => i.month === selectedMonthKey)) ??
    items.at(-1) ??
    null

  const currencyCode = data?.currency_code ?? cards[0]?.currency_code ?? "INR"
  const minorUnit = getAccountMinorExponent(currencyCode)
  const formatMoney = (minor: number) =>
    hideBalances
      ? BALANCE_PRIVACY_MASK
      : formatAccountAmountOrMask(minor, currencyCode, false, minorUnit)

  const maxTrackValue = items.reduce((max, row) => {
    const cand = Math.max(
      Math.abs(row.net_card_spending_minor),
      row.repayments_minor,
    )
    return cand > max ? cand : max
  }, 1)

  const activeYyyyMm = resolvedMonth
    ? Number(resolvedMonth.month.replace("-", ""))
    : null

  return (
    <section
      id="monthly-flow"
      aria-labelledby="monthly-flow-heading"
      className="space-y-3.5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-v3-accent">
            Spending ≠ repayment
          </span>
          <h2
            id="monthly-flow-heading"
            className="mt-1 text-[19px] font-bold tracking-[-0.04em] text-foreground"
          >
            Card spending vs repayments & cash flow
          </h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Purchases stay in the month you bought them. Bank cash only moves when you repay the card — never counted twice as expenses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cards.length > 1 ? (
            <Select
              surface="v4"
              value={selectedCardId ? String(selectedCardId) : "all"}
              onValueChange={(value) =>
                onCardIdChange(value === "all" ? null : Number(value))
              }
            >
              <SelectTrigger
                aria-label="Filter analytics by credit card"
                className="min-h-[38px] w-[170px] rounded-[11px] border-stroke-strong bg-background-alt text-xs font-semibold"
              >
                <SelectValue placeholder="All cards" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  All {currencyCode} cards
                </SelectItem>
                {cards
                  .filter(
                    (c) =>
                      c.currency_code.toUpperCase() ===
                      currencyCode.toUpperCase(),
                  )
                  .map((card) => (
                    <SelectItem
                      key={card.account_id}
                      value={String(card.account_id)}
                    >
                      {card.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          ) : null}

          <div
            role="group"
            aria-label="Monthly flow comparison window"
            className="inline-flex gap-0.5 rounded-[12px] border border-stroke bg-background-alt p-1"
          >
            {MONTH_WINDOW_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                aria-pressed={months === opt}
                onClick={() => onMonthsChange(opt)}
                className={cn(
                  "rounded-[9px] px-3 py-1.5 text-[11px] font-bold transition-colors",
                  months === opt
                    ? "bg-raised text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt}M
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <article className="min-w-0 rounded-[20px] border border-stroke bg-surface p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center gap-4 text-[10.5px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <i
                className="inline-block size-2 rounded-full bg-type-expense"
                aria-hidden
              />
              <span>Net card spending (purchase date)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i
                className="inline-block size-2 rounded-full bg-v3-accent"
                aria-hidden
              />
              <span>Cash repayments (repayment date)</span>
            </span>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full rounded-[10px]" />
              <Skeleton className="h-10 w-full rounded-[10px]" />
              <Skeleton className="h-10 w-full rounded-[10px]" />
            </div>
          ) : isError ? (
            <div className="rounded-[12px] border border-destructive/35 bg-destructive/10 p-3.5 text-xs text-type-expense">
              Could not load monthly spending versus repayment comparison.
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-stroke bg-background-alt p-5 text-center text-xs text-muted-foreground">
              No monthly activity yet for {currencyCode}.
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((row) => {
                const isSelected = resolvedMonth?.month === row.month
                const spendWidth =
                  row.net_card_spending_minor > 0
                    ? Math.max(
                        3,
                        Math.min(
                          100,
                          (row.net_card_spending_minor / maxTrackValue) * 100,
                        ),
                      )
                    : 0
                const payWidth =
                  row.repayments_minor > 0
                    ? Math.max(
                        3,
                        Math.min(
                          100,
                          (row.repayments_minor / maxTrackValue) * 100,
                        ),
                      )
                    : 0

                return (
                  <button
                    key={row.month}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedMonthKey(row.month)}
                    className={cn(
                      "grid w-full grid-cols-[68px_minmax(0,1fr)_96px] items-center gap-3 rounded-[12px] border p-2.5 text-left transition-colors sm:grid-cols-[76px_minmax(0,1fr)_110px]",
                      isSelected
                        ? "border-stroke-strong bg-background-alt"
                        : "border-transparent hover:bg-hover",
                    )}
                  >
                    <span className="text-[11px] font-bold text-foreground">
                      {row.label}
                    </span>

                    <div className="min-w-0 space-y-1.5">
                      <span className="block h-2.5 w-full overflow-hidden rounded-full border border-stroke bg-background-alt">
                        <i
                          className="block h-full rounded-full bg-type-expense transition-[width]"
                          style={{
                            width: hideBalances ? "0%" : `${spendWidth.toFixed(1)}%`,
                          }}
                        />
                      </span>
                      <span className="block h-2.5 w-full overflow-hidden rounded-full border border-stroke bg-background-alt">
                        <i
                          className="block h-full rounded-full bg-v3-accent transition-[width]"
                          style={{
                            width: hideBalances ? "0%" : `${payWidth.toFixed(1)}%`,
                          }}
                        />
                      </span>
                    </div>

                    <div className="text-right font-semibold tabular-nums">
                      <span className="block text-[11px] text-type-expense">
                        {formatMoney(row.net_card_spending_minor)}
                      </span>
                      <small className="block text-[10px] text-v3-accent">
                        {formatMoney(row.repayments_minor)}
                      </small>
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          <p className="mt-4 border-t border-stroke pt-3 text-[10.5px] leading-relaxed text-muted-foreground">
            Credit-card purchases count toward spending and budgets when bought. Repayments transfer bank or savings cash to reduce debt with no additional expense.
          </p>
        </article>

        <article className="flex min-w-0 flex-col justify-between rounded-[20px] border border-stroke bg-gradient-to-br from-chip via-surface to-surface p-4 sm:p-5">
          {resolvedMonth ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-v3-accent">
                  {resolvedMonth.label} breakdown
                </span>
                <span className="rounded-md border border-stroke bg-background-alt px-2 py-0.5 text-[10px] font-semibold text-soft">
                  {currencyCode}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0 rounded-[12px] border border-stroke bg-background-alt/80 p-3">
                  <small className="block text-[9.5px] text-muted-foreground">
                    Purchase-based card expense
                  </small>
                  <strong className="mt-1 block truncate text-sm font-extrabold text-type-expense tabular-nums">
                    {formatMoney(resolvedMonth.net_card_spending_minor)}
                  </strong>
                  <span className="mt-0.5 block text-[9.5px] text-muted-foreground">
                    {resolvedMonth.purchase_count} buy · {resolvedMonth.refund_count} refund
                  </span>
                </div>

                <div className="min-w-0 rounded-[12px] border border-stroke bg-background-alt/80 p-3">
                  <small className="block text-[9.5px] text-muted-foreground">
                    Card cash repayments
                  </small>
                  <strong className="mt-1 block truncate text-sm font-extrabold text-v3-accent tabular-nums">
                    {formatMoney(resolvedMonth.repayments_minor)}
                  </strong>
                  <span className="mt-0.5 block text-[9.5px] text-muted-foreground">
                    {resolvedMonth.repayment_count} bank transfer
                    {resolvedMonth.repayment_count === 1 ? "" : "s"}
                  </span>
                </div>
              </div>

              <dl className="divide-y divide-stroke border-y border-stroke text-[11px]">
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted-foreground">Bank cash inflows</dt>
                  <dd className="font-semibold text-type-income tabular-nums">
                    {formatMoney(resolvedMonth.bank_inflows_minor)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted-foreground">
                    Bank cash outflows (incl. repayments)
                  </dt>
                  <dd className="font-semibold text-foreground tabular-nums">
                    {formatMoney(resolvedMonth.bank_outflows_minor)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted-foreground">Month-end card debt</dt>
                  <dd className="font-semibold text-type-expense tabular-nums">
                    {formatMoney(resolvedMonth.month_end_card_debt_minor)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-muted-foreground">
                    Month-end net position
                  </dt>
                  <dd className="font-bold text-foreground tabular-nums">
                    {formatMoney(resolvedMonth.month_end_net_position_minor)}
                  </dd>
                </div>
              </dl>

              {resolvedMonth.attributed_expense_minor !==
              resolvedMonth.net_card_spending_minor ? (
                <div className="flex items-start gap-2 rounded-[11px] border border-stroke bg-background-alt/70 p-2.5 text-[10px] text-soft">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-v3-accent" aria-hidden />
                  <span>
                    Budget-attributed expense for this month (from spread/accounting dates) is{" "}
                    <strong className="font-bold text-foreground tabular-nums">
                      {formatMoney(resolvedMonth.attributed_expense_minor)}
                    </strong>
                    , distinct from purchase-date charges.
                  </span>
                </div>
              ) : null}

              <p className="text-[11px] leading-relaxed text-soft">
                {resolvedMonth.net_card_spending_minor >
                resolvedMonth.repayments_minor
                  ? `Card purchases exceeded cash repayments by ${formatMoney(
                      resolvedMonth.net_card_spending_minor -
                        resolvedMonth.repayments_minor,
                    )} in ${resolvedMonth.label}; remaining unpaid charges settle when later bank repayments post.`
                  : resolvedMonth.repayments_minor >
                      resolvedMonth.net_card_spending_minor
                    ? `Cash repayments exceeded new ${resolvedMonth.label} card purchases by ${formatMoney(
                        resolvedMonth.repayments_minor -
                          resolvedMonth.net_card_spending_minor,
                      )}, settling prior-cycle card debt without adding expense.`
                    : `New card purchases and cash repayments matched in ${resolvedMonth.label}.`}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Select a month to inspect spending and bank cash movement.
            </p>
          )}

          {activeYyyyMm ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() =>
                onExploreMonthInTransactions(activeYyyyMm, selectedCardId)
              }
              className="mt-4 h-9 w-fit gap-1.5 px-0 text-xs font-bold text-v3-accent hover:bg-transparent hover:underline"
            >
              <span>Inspect {resolvedMonth?.label} in Transactions</span>
              <ArrowUpRight className="size-3.5" aria-hidden />
            </Button>
          ) : null}
        </article>
      </div>
    </section>
  )
}
