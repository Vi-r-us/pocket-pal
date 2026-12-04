import { AlertTriangle, ArrowRight, Info, ShieldAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { BillingInsightItem } from "@/types/account"
import {
  BALANCE_PRIVACY_MASK,
  formatAccountAmountOrMask,
  getAccountMinorExponent,
} from "../utils/portfolio"

type BillingInsightsStripProps = {
  insights: readonly BillingInsightItem[]
  hideBalances: boolean
  onInspectStatement?: (accountId: number, statementId: number) => void
  onFocusCard?: (accountId: number) => void
}

export const BillingInsightsStrip = ({
  insights,
  hideBalances,
  onInspectStatement,
  onFocusCard,
}: BillingInsightsStripProps) => {
  if (!insights || insights.length === 0) {
    return null
  }

  return (
    <section aria-labelledby="accounts-insights-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3
            id="accounts-insights-heading"
            className="text-base font-bold tracking-[-0.03em] text-foreground"
          >
            Things worth a look
          </h3>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Deterministic signals from your recorded statements and ledger movements.
          </p>
        </div>
        <span className="rounded-full border border-stroke-strong bg-chip px-2.5 py-1 text-[10px] font-bold text-soft">
          Rule-based · Ledger checked
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {insights.map((item) => {
          const isDanger = item.severity === "danger"
          const isWarn = item.severity === "warning"
          const minorUnit = getAccountMinorExponent(item.currency_code)
          const formattedAmount = hideBalances
            ? BALANCE_PRIVACY_MASK
            : formatAccountAmountOrMask(
                Math.abs(item.amount_minor),
                item.currency_code,
                false,
                minorUnit,
              )

          return (
            <article
              key={`${item.id}-${item.statement_id ?? item.account_id ?? "global"}`}
              className="flex flex-col justify-between gap-3 rounded-[18px] border border-stroke-strong bg-surface p-4 shadow-2xs"
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-[10px] border",
                    isDanger
                      ? "border-destructive/35 bg-destructive/15 text-type-expense"
                      : isWarn
                        ? "border-warning/30 bg-warning-wash text-warning"
                        : "border-stroke-strong bg-chip text-v3-accent",
                  )}
                >
                  {isDanger ? (
                    <ShieldAlert className="size-4" aria-hidden />
                  ) : isWarn ? (
                    <AlertTriangle className="size-4" aria-hidden />
                  ) : (
                    <Info className="size-4" aria-hidden />
                  )}
                </span>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-bold leading-snug text-foreground">
                      {item.title}
                    </h4>
                    {item.amount_minor !== 0 ? (
                      <span
                        className={cn(
                          "shrink-0 text-[11px] font-bold tabular-nums",
                          isDanger
                            ? "text-type-expense"
                            : isWarn
                              ? "text-warning"
                              : "text-foreground",
                        )}
                      >
                        {formattedAmount}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
              </div>

              {item.account_id && item.statement_id && onInspectStatement ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    onInspectStatement(item.account_id!, item.statement_id!)
                  }
                  className="h-8 justify-between rounded-[9px] px-2.5 text-[11px] font-bold text-v3-accent hover:bg-chip"
                >
                  <span>Inspect statement</span>
                  <ArrowRight className="size-3.5" aria-hidden />
                </Button>
              ) : item.account_id && onFocusCard ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onFocusCard(item.account_id!)}
                  className="h-8 justify-between rounded-[9px] px-2.5 text-[11px] font-bold text-v3-accent hover:bg-chip"
                >
                  <span>Review card</span>
                  <ArrowRight className="size-3.5" aria-hidden />
                </Button>
              ) : null}
            </article>
          )
        })}
      </div>
    </section>
  )
}
