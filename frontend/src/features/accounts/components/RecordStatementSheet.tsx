import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  formatMinorToMajorString,
  isAllowedDecimalAmountKey,
  parseMajorAmountToMinor,
  sanitizeDecimalAmountInput,
} from "@/features/transactions/utils/transactionForm"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type { AccountListItem, CreditCardStatement } from "@/types/account"
import {
  createCardStatement,
  fetchStatementPreviewCheck,
  updateCardStatement,
} from "../api/billing"
import {
  isValidIsoDateOnly,
  validateStatementForm,
} from "../utils/billing"
import {
  formatAccountAmountOrMask,
  getAccountMinorExponent,
} from "../utils/portfolio"

type RecordStatementSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  card: AccountListItem | null
  mode: "create" | "edit"
  statementToEdit?: CreditCardStatement | null
  onSaved: (statement: CreditCardStatement) => void
}

const getDefaultPeriodSuggestions = (): {
  periodStart: string
  periodEnd: string
  statementDate: string
  dueDate: string
} => {
  const now = new Date()
  const year = now.getUTCFullYear()
  const monthIdx = now.getUTCMonth()
  const prevEnd = new Date(Date.UTC(year, monthIdx, 0))
  const prevStart = new Date(Date.UTC(prevEnd.getUTCFullYear(), prevEnd.getUTCMonth(), 1))
  const stmtDate = new Date(Date.UTC(year, monthIdx, 1))
  const dueDate = new Date(Date.UTC(year, monthIdx, 20))

  return {
    periodStart: prevStart.toISOString().slice(0, 10),
    periodEnd: prevEnd.toISOString().slice(0, 10),
    statementDate: stmtDate.toISOString().slice(0, 10),
    dueDate: dueDate.toISOString().slice(0, 10),
  }
}

export const RecordStatementSheet = ({
  open,
  onOpenChange,
  card,
  mode,
  statementToEdit,
  onSaved,
}: RecordStatementSheetProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const defaults = useMemo(() => getDefaultPeriodSuggestions(), [])

  const initialValues = useMemo(() => {
    if (mode === "edit" && statementToEdit && card) {
      return {
        periodStart: statementToEdit.period_start.slice(0, 10),
        periodEnd: statementToEdit.period_end.slice(0, 10),
        statementDate: statementToEdit.statement_date.slice(0, 10),
        dueDate: statementToEdit.due_date.slice(0, 10),
        billedAmountMajor: formatMinorToMajorString(
          statementToEdit.billed_amount_minor,
          card.currency_code,
        ),
        minimumDueMajor:
          statementToEdit.minimum_due_minor != null
            ? formatMinorToMajorString(
                statementToEdit.minimum_due_minor,
                card.currency_code,
              )
            : "",
        notes: statementToEdit.notes ?? "",
      }
    }
    return {
      ...defaults,
      billedAmountMajor: "",
      minimumDueMajor: "",
      notes: "",
    }
  }, [card, defaults, mode, statementToEdit])

  const [periodStart, setPeriodStart] = useState(initialValues.periodStart)
  const [periodEnd, setPeriodEnd] = useState(initialValues.periodEnd)
  const [statementDate, setStatementDate] = useState(initialValues.statementDate)
  const [dueDate, setDueDate] = useState(initialValues.dueDate)
  const [billedAmountMajor, setBilledAmountMajor] = useState(
    initialValues.billedAmountMajor,
  )
  const [minimumDueMajor, setMinimumDueMajor] = useState(
    initialValues.minimumDueMajor,
  )
  const [notes, setNotes] = useState(initialValues.notes)
  const [errorMessage, setErrorMessage] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)

  const currencyCode = card?.currency_code ?? "INR"
  const minorUnit = card ? getAccountMinorExponent(currencyCode, card) : 2
  const formatMoney = (minor: number) =>
    formatAccountAmountOrMask(minor, currencyCode, false, minorUnit)

  const parsedBilledCandidate = useMemo(() => {
    const parsed = parseMajorAmountToMinor(billedAmountMajor, currencyCode)
    return parsed !== null && parsed >= 0 ? parsed : undefined
  }, [billedAmountMajor, currencyCode])

  const canRunPreviewCheck =
    open &&
    Boolean(card?.account_id) &&
    isValidIsoDateOnly(periodStart) &&
    isValidIsoDateOnly(periodEnd) &&
    periodStart <= periodEnd

  const previewCheckQuery = useQuery({
    queryKey: [
      "accounts",
      "statement-preview-check",
      card?.account_id,
      periodStart,
      periodEnd,
      parsedBilledCandidate ?? null,
    ],
    queryFn: () =>
      fetchStatementPreviewCheck(card!.account_id, {
        period_start: periodStart,
        period_end: periodEnd,
        ...(parsedBilledCandidate !== undefined
          ? { billed_amount_minor: parsedBilledCandidate }
          : {}),
      }),
    enabled: canRunPreviewCheck,
  })

  const validation = useMemo(
    () =>
      validateStatementForm({
        periodStart,
        periodEnd,
        statementDate,
        dueDate,
        billedAmountMajor,
        minimumDueMajor,
        currencyCode,
      }),
    [
      billedAmountMajor,
      currencyCode,
      dueDate,
      minimumDueMajor,
      periodEnd,
      periodStart,
      statementDate,
    ],
  )

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!card || isSubmitting) return

    if (!validation.valid || validation.billedMinor === null) {
      setErrorMessage(validation.error)
      return
    }

    setErrorMessage("")
    setIsSubmitting(true)

    try {
      const payload = {
        period_start: periodStart.trim(),
        period_end: periodEnd.trim(),
        statement_date: statementDate.trim(),
        due_date: dueDate.trim(),
        billed_amount_minor: validation.billedMinor,
        minimum_due_minor: validation.minimumMinor,
        notes: notes.trim() ? notes.trim() : null,
      }

      const response =
        mode === "edit" && statementToEdit
          ? await updateCardStatement(
              card.account_id,
              statementToEdit.statement_id,
              payload,
            )
          : await createCardStatement(card.account_id, payload)

      toast.success(
        mode === "edit"
          ? "Credit card statement updated."
          : "Credit card statement recorded.",
      )
      onSaved(response.statement)
      onOpenChange(false)
    } catch (error) {
      setErrorMessage(
        getInlineErrorMessage(
          error,
          mode === "edit"
            ? "Could not update credit card statement."
            : "Could not save credit card statement.",
        ),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const previewData = previewCheckQuery.data
  const hasOverlapInCreate =
    mode === "create" && Boolean(previewData?.has_overlap_conflict)
  const hasEditOverlap =
    mode === "edit" &&
    Boolean(previewData?.has_overlap_conflict) &&
    previewData?.conflicting_statement?.statement_id !==
      statementToEdit?.statement_id

  const handleClose = (nextOpen: boolean) => {
    if (isSubmitting) return
    onOpenChange(nextOpen)
  }

  return (
    <Sheet open={open} onOpenChange={handleClose}>
      <SheetContent
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground shadow-2xl",
          isCompactViewport
            ? "h-[92dvh] max-h-[92dvh] rounded-b-none rounded-t-[26px] border-x-0 border-b-0"
            : "inset-y-0 h-full w-full sm:max-w-[460px] xl:max-w-[500px]",
        )}
      >
        {isCompactViewport ? (
          <div
            className="mx-auto mt-3 h-[5px] w-[37px] shrink-0 rounded-full bg-stroke-strong"
            aria-hidden
          />
        ) : null}

        <div className="flex items-start justify-between gap-3 border-b border-stroke px-6 pb-4 pt-4 md:pt-6">
          <div className="min-w-0">
            <SheetTitle className="text-[19px] font-bold tracking-[-0.04em] text-foreground">
              {mode === "edit" ? "Edit statement" : "Record issuer statement"}
            </SheetTitle>
            <SheetDescription className="mt-1 truncate text-xs text-muted-foreground">
              {card
                ? `${card.name} (${card.currency_code}) · Balance-neutral bill record`
                : "Manual credit card billing record"}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => handleClose(false)}
            disabled={isSubmitting}
            aria-label="Close statement form"
            className="size-11 shrink-0 rounded-[11px] border-stroke-strong bg-background-alt text-soft hover:bg-raised sm:size-9"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="flex items-start gap-2 rounded-[14px] border border-stroke-strong bg-chip px-3.5 py-3 text-[11px] leading-relaxed text-soft">
              <Info className="mt-0.5 size-4 shrink-0 text-v3-accent" aria-hidden />
              <p>
                Recording an issuer statement tracks billing due dates and minimum payments.{" "}
                <strong className="text-foreground">
                  It does not change your account balance or duplicate expenses.
                </strong>
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="stmt-period-start" className="text-xs font-semibold text-soft">
                  Billing period start
                </Label>
                <Input
                  id="stmt-period-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => {
                    setPeriodStart(e.target.value)
                    setErrorMessage("")
                  }}
                  required
                  className="min-h-[42px] rounded-[11px] bg-background-alt"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="stmt-period-end" className="text-xs font-semibold text-soft">
                  Billing period end
                </Label>
                <Input
                  id="stmt-period-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => {
                    setPeriodEnd(e.target.value)
                    setErrorMessage("")
                  }}
                  required
                  className="min-h-[42px] rounded-[11px] bg-background-alt"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="stmt-issue-date" className="text-xs font-semibold text-soft">
                  Statement issue date
                </Label>
                <Input
                  id="stmt-issue-date"
                  type="date"
                  value={statementDate}
                  onChange={(e) => {
                    setStatementDate(e.target.value)
                    setErrorMessage("")
                  }}
                  required
                  className="min-h-[42px] rounded-[11px] bg-background-alt"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="stmt-due-date" className="text-xs font-semibold text-soft">
                  Payment due date
                </Label>
                <Input
                  id="stmt-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value)
                    setErrorMessage("")
                  }}
                  required
                  className="min-h-[42px] rounded-[11px] bg-background-alt"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="stmt-billed-amount" className="text-xs font-semibold text-soft">
                  Issued statement amount ({currencyCode})
                </Label>
                <Input
                  id="stmt-billed-amount"
                  type="text"
                  inputMode={minorUnit === 0 ? "numeric" : "decimal"}
                  placeholder={minorUnit === 0 ? "20000" : "20000.00"}
                  value={billedAmountMajor}
                  onKeyDown={(e) => {
                    if (
                      !isAllowedDecimalAmountKey(e.key, {
                        ctrlKey: e.ctrlKey,
                        metaKey: e.metaKey,
                        altKey: e.altKey,
                        currency: currencyCode,
                      })
                    ) {
                      e.preventDefault()
                    }
                  }}
                  onChange={(e) => {
                    setBilledAmountMajor(
                      sanitizeDecimalAmountInput(e.target.value, currencyCode),
                    )
                    setErrorMessage("")
                  }}
                  required
                  className="min-h-[42px] rounded-[11px] bg-background-alt font-semibold tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="stmt-min-due" className="text-xs font-semibold text-soft">
                  Minimum due ({currencyCode}, optional)
                </Label>
                <Input
                  id="stmt-min-due"
                  type="text"
                  inputMode={minorUnit === 0 ? "numeric" : "decimal"}
                  placeholder={minorUnit === 0 ? "1000" : "1000.00"}
                  value={minimumDueMajor}
                  onKeyDown={(e) => {
                    if (
                      !isAllowedDecimalAmountKey(e.key, {
                        ctrlKey: e.ctrlKey,
                        metaKey: e.metaKey,
                        altKey: e.altKey,
                        currency: currencyCode,
                      })
                    ) {
                      e.preventDefault()
                    }
                  }}
                  onChange={(e) => {
                    setMinimumDueMajor(
                      sanitizeDecimalAmountInput(e.target.value, currencyCode),
                    )
                    setErrorMessage("")
                  }}
                  className="min-h-[42px] rounded-[11px] bg-background-alt font-semibold tabular-nums"
                />
              </div>
            </div>

            {previewCheckQuery.data ? (
              <div
                className={cn(
                  "rounded-[14px] border p-3.5 text-xs space-y-2",
                  hasOverlapInCreate || hasEditOverlap
                    ? "border-destructive/40 bg-destructive/10"
                    : previewData?.reconciliation_status === "mismatch"
                      ? "border-warning/35 bg-warning-wash/60"
                      : "border-stroke-strong bg-background-alt",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-bold text-foreground">
                    {hasOverlapInCreate || hasEditOverlap ? (
                      <AlertCircle className="size-4 text-type-expense" aria-hidden />
                    ) : previewData?.reconciliation_status === "mismatch" ? (
                      <AlertTriangle className="size-4 text-warning" aria-hidden />
                    ) : (
                      <CheckCircle2 className="size-4 text-type-income" aria-hidden />
                    )}
                    <span>
                      {hasOverlapInCreate || hasEditOverlap
                        ? "Overlaps existing billing period"
                        : "PocketPal cycle ledger comparison"}
                    </span>
                  </span>
                  <strong className="font-bold text-foreground tabular-nums">
                    {formatMoney(previewData?.ledger_cycle_net_minor ?? 0)}
                  </strong>
                </div>

                {hasOverlapInCreate || hasEditOverlap ? (
                  <p className="text-[11px] text-type-expense">
                    This date range overlaps an existing statement (
                    {previewData?.conflicting_statement?.period_start} to{" "}
                    {previewData?.conflicting_statement?.period_end}). Adjust the cycle dates to avoid duplicate periods.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      <span>
                        {previewData?.tx_count ?? 0} cycle transaction
                        {previewData?.tx_count === 1 ? "" : "s"} (Purchases{" "}
                        <span className="tabular-nums">
                          {formatMoney(previewData?.purchases_minor ?? 0)}
                        </span>
                        {(previewData?.refunds_minor ?? 0) > 0
                          ? ` − Refunds ${formatMoney(previewData?.refunds_minor ?? 0)}`
                          : ""}
                        )
                      </span>
                      {mode === "create" &&
                      billedAmountMajor.trim() === "" &&
                      (previewData?.ledger_cycle_net_minor ?? 0) > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setBilledAmountMajor(
                              formatMinorToMajorString(
                                Math.max(0, previewData!.ledger_cycle_net_minor),
                                currencyCode,
                              ),
                            )
                          }
                          className="font-bold text-v3-accent hover:underline"
                        >
                          Use ledger net
                        </button>
                      ) : null}
                    </div>

                    {previewData && previewData.reconciliation_status === "mismatch" && parsedBilledCandidate !== undefined ? (
                      <p className="border-t border-stroke pt-2 text-[11px] leading-relaxed text-soft">
                        Difference vs entered statement:{" "}
                        <strong className="font-bold text-warning tabular-nums">
                          {previewData.discrepancy_minor > 0 ? "+" : "−"}
                          {formatMoney(Math.abs(previewData.discrepancy_minor))}
                        </strong>
                        . {previewData.discrepancy_explanation}
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="stmt-notes" className="text-xs font-semibold text-soft">
                Notes (optional)
              </Label>
              <textarea
                id="stmt-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Includes annual renewal fee or reward adjustment"
                className="flex min-h-[70px] w-full rounded-[11px] border border-input bg-background-alt px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {errorMessage ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] border border-destructive/40 bg-destructive/10 p-3 text-xs text-type-expense"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{errorMessage}</span>
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-stroke px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleClose(false)}
              disabled={isSubmitting}
              className="min-h-[42px] rounded-[11px] border-stroke-strong bg-background-alt px-4 text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || hasOverlapInCreate || hasEditOverlap}
              className="v3-cta-primary min-h-[42px] gap-1.5 rounded-[11px] px-4 text-xs font-bold"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{mode === "edit" ? "Save changes" : "Save statement"}</span>
              )}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
