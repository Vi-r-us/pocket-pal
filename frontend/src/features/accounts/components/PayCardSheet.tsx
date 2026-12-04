import { useMemo, useRef, useState } from "react"
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  Info,
  Loader2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  formatMinorToMajorString,
  isAllowedDecimalAmountKey,
  sanitizeDecimalAmountInput,
} from "@/features/transactions/utils/transactionForm"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type {
  AccountListItem,
  CardRepaymentAllocationMode,
  CardRepaymentResult,
  CreditCardBillingSummary,
  CreditCardStatement,
} from "@/types/account"
import { postCardRepayment } from "../api/creditCard"
import {
  formatStatementCycleLabel,
  simulateClientRepaymentAllocation,
} from "../utils/billing"
import {
  computeRepaymentPreview,
  generateIdempotencyKey,
  getCardLedgerBalances,
  getEligibleFundingAccounts,
  validateRepaymentDraft,
} from "../utils/creditCard"
import {
  formatAccountAmountOrMask,
  getAccountMinorExponent,
  toMinorNumber,
} from "../utils/portfolio"

type PayCardPreset = "minimum" | "statement" | "full" | "custom"
type PayCardStage = "details" | "review" | "success"

type PayCardSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  card: AccountListItem | null
  accounts: readonly AccountListItem[]
  billingSummary?: CreditCardBillingSummary | null
  initialTargetStatement?: CreditCardStatement | null
  onCompleted: () => void
  onRefreshAccounts?: () => void
  onViewActivity?: (card: AccountListItem) => void
}

const getTodayIso = (): string => {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export const PayCardSheet = ({
  open,
  onOpenChange,
  card,
  accounts,
  billingSummary,
  initialTargetStatement,
  onCompleted,
  onRefreshAccounts,
  onViewActivity,
}: PayCardSheetProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const fundingAccounts = useMemo(
    () => getEligibleFundingAccounts(accounts, card),
    [accounts, card],
  )
  const initialCardMetrics = getCardLedgerBalances(card)
  const defaultSource =
    fundingAccounts.find((acc) => acc.type === "bank") ?? fundingAccounts[0] ?? null

  const unpaidStatements = useMemo(
    () => billingSummary?.unpaid_statements ?? [],
    [billingSummary?.unpaid_statements],
  )
  const activeTargetStatement = useMemo(() => {
    if (initialTargetStatement && initialTargetStatement.remaining_amount_minor > 0) {
      return (
        unpaidStatements.find(
          (s) => s.statement_id === initialTargetStatement.statement_id,
        ) ?? initialTargetStatement
      )
    }
    return billingSummary?.upcoming_due ?? unpaidStatements[0] ?? null
  }, [billingSummary?.upcoming_due, initialTargetStatement, unpaidStatements])

  const statementDuePresetMinor = activeTargetStatement?.remaining_amount_minor ?? 0
  const minimumDuePresetMinor = activeTargetStatement?.minimum_due_remaining_minor ?? 0

  const defaultPreset: PayCardPreset =
    statementDuePresetMinor > 0
      ? "statement"
      : initialCardMetrics.outstandingDebtMinor > 0
        ? "full"
        : "custom"
  const defaultSeedMinor =
    statementDuePresetMinor > 0
      ? statementDuePresetMinor
      : initialCardMetrics.outstandingDebtMinor
  const defaultAmountMajor =
    card && defaultSeedMinor > 0
      ? formatMinorToMajorString(defaultSeedMinor, card.currency_code)
      : ""

  const [stage, setStage] = useState<PayCardStage>("details")
  const [sourceId, setSourceId] = useState<string>(
    defaultSource ? String(defaultSource.account_id) : "",
  )
  const [preset, setPreset] = useState<PayCardPreset>(defaultPreset)
  const [allocationMode, setAllocationMode] =
    useState<CardRepaymentAllocationMode>(
      initialTargetStatement ? "statement" : "auto_oldest",
    )
  const [amountMajor, setAmountMajor] = useState<string>(defaultAmountMajor)
  const [paymentDate, setPaymentDate] = useState<string>(getTodayIso)
  const [notes, setNotes] = useState<string>("")
  const [allowOverpayment, setAllowOverpayment] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string>("")
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const [result, setResult] = useState<CardRepaymentResult | null>(null)
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey("repay"))
  const submittingRef = useRef<boolean>(false)

  const selectedSource = useMemo(
    () =>
      fundingAccounts.find((item) => String(item.account_id) === sourceId) ??
      defaultSource,
    [defaultSource, fundingAccounts, sourceId],
  )

  const resetAttemptIdempotencyKey = () => {
    idempotencyKeyRef.current = generateIdempotencyKey("repay")
  }

  const handlePresetSelect = (nextPreset: PayCardPreset) => {
    if (!card) return
    setPreset(nextPreset)
    setErrorMessage("")
    resetAttemptIdempotencyKey()
    if (nextPreset === "minimum" && minimumDuePresetMinor > 0) {
      setAmountMajor(
        formatMinorToMajorString(minimumDuePresetMinor, card.currency_code),
      )
      setAllowOverpayment(false)
    } else if (nextPreset === "statement" && statementDuePresetMinor > 0) {
      setAmountMajor(
        formatMinorToMajorString(statementDuePresetMinor, card.currency_code),
      )
      setAllowOverpayment(false)
    } else if (nextPreset === "full") {
      setAmountMajor(
        initialCardMetrics.outstandingDebtMinor > 0
          ? formatMinorToMajorString(
              initialCardMetrics.outstandingDebtMinor,
              card.currency_code,
            )
          : "",
      )
      setAllowOverpayment(false)
    }
  }

  const draftCheck = useMemo(
    () =>
      validateRepaymentDraft({
        sourceAccount: selectedSource,
        cardAccount: card,
        amountMajor,
        allowOverpayment,
      }),
    [allowOverpayment, amountMajor, card, selectedSource],
  )

  const preview = useMemo(
    () =>
      computeRepaymentPreview({
        sourceAccount: selectedSource,
        cardAccount: card,
        amountMinor: draftCheck.amountMinor ?? 0,
      }),
    [card, draftCheck.amountMinor, selectedSource],
  )

  const allocationPreview = useMemo(
    () =>
      simulateClientRepaymentAllocation({
        amountMinor: draftCheck.amountMinor ?? 0,
        unpaidStatements,
        allocationMode,
        targetStatementId: activeTargetStatement?.statement_id ?? null,
      }),
    [
      activeTargetStatement?.statement_id,
      allocationMode,
      draftCheck.amountMinor,
      unpaidStatements,
    ],
  )

  const currencyCode = card?.currency_code ?? "INR"
  const minorUnit = card ? getAccountMinorExponent(currencyCode, card) : 2
  const formatAmount = (minor: number | null | undefined) =>
    formatAccountAmountOrMask(minor ?? 0, currencyCode, false, minorUnit)

  const showOverpaymentCheckbox = Boolean(
    card &&
      draftCheck.amountMinor !== null &&
      draftCheck.amountMinor > initialCardMetrics.outstandingDebtMinor,
  )

  const handleAdvanceToReview = () => {
    if (!draftCheck.valid || draftCheck.amountMinor == null) {
      setErrorMessage(draftCheck.error || "Check payment fields before continuing.")
      return
    }
    setErrorMessage("")
    setStage("review")
  }

  const handleConfirmPayment = async () => {
    if (!card || !selectedSource || !draftCheck.valid || draftCheck.amountMinor == null) {
      setErrorMessage(draftCheck.error || "Invalid repayment details.")
      return
    }
    if (submittingRef.current || isSubmitting) return

    submittingRef.current = true
    setIsSubmitting(true)
    setErrorMessage("")

    try {
      const timestampIso = new Date(`${paymentDate || getTodayIso()}T12:00:00`).toISOString()
      const response = await postCardRepayment(
        card.account_id,
        {
          source_account_id: selectedSource.account_id,
          amount_minor: draftCheck.amountMinor,
          timestamp: timestampIso,
          accounting_date: paymentDate || getTodayIso(),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(allowOverpayment ? { allow_overpayment: true } : {}),
          allocation_mode:
            unpaidStatements.length > 0 ? allocationMode : "auto_oldest",
          ...(allocationMode === "statement" && activeTargetStatement
            ? { statement_id: activeTargetStatement.statement_id }
            : {}),
        },
        idempotencyKeyRef.current,
      )
      setResult(response)
      setStage("success")
      onCompleted()
    } catch (error) {
      onRefreshAccounts?.()
      setErrorMessage(getInlineErrorMessage(error, "Could not record credit card repayment."))
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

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
            ? "h-[91dvh] max-h-[91dvh] rounded-b-none rounded-t-[26px] border-x-0 border-b-0"
            : "inset-y-0 h-full w-full sm:max-w-[440px] xl:max-w-[480px]",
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
              {stage === "review"
                ? "Review payment"
                : stage === "success"
                  ? "Payment recorded"
                  : "Pay credit card"}
            </SheetTitle>
            <SheetDescription className="mt-1 truncate text-xs text-muted-foreground">
              {card
                ? `${card.name} (${card.currency_code}) · Linked ledger transfer`
                : "Settle recorded card liability"}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => handleClose(false)}
            disabled={isSubmitting}
            aria-label="Close pay card sheet"
            className="size-11 shrink-0 rounded-[11px] border-stroke-strong bg-background-alt text-soft hover:bg-raised sm:size-9"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {!card ? null : stage === "success" && result ? (
            <div className="space-y-4">
              <div className="flex flex-col items-center rounded-[18px] border border-status-active/30 bg-chip p-5 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-background-alt text-type-income">
                  <CheckCircle2 className="size-6" aria-hidden />
                </span>
                <h3 className="mt-3 text-base font-bold text-foreground">
                  Repayment completed
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Moved {formatAmount(Number(result.source_transaction.amount_minor))} from{" "}
                  {result.source_account.name} to {result.card_account.name}. Zero new expenses recorded.
                </p>
              </div>

              <dl className="divide-y divide-stroke rounded-[16px] border border-stroke bg-background-alt px-4 text-xs">
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">Updated {result.source_account.name}</dt>
                  <dd className="font-bold text-foreground tabular-nums">
                    {formatAmount(toMinorNumber(result.source_account.balance_minor))}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">Updated card outstanding</dt>
                  <dd className="font-bold text-foreground tabular-nums">
                    {formatAmount(
                      result.card_account.outstanding_debt_minor ??
                        Math.max(0, -toMinorNumber(result.card_account.balance_minor)),
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted-foreground">Expense / Income added</dt>
                  <dd className="font-bold text-type-income tabular-nums">
                    {formatAmount(0)}
                  </dd>
                </div>
                {result.allocation_summary ? (
                  <div className="flex items-center justify-between py-3">
                    <dt className="text-muted-foreground">Applied to statements</dt>
                    <dd className="font-bold text-foreground tabular-nums">
                      {formatAmount(result.allocation_summary.allocated_total_minor)}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : stage === "review" && preview && selectedSource ? (
            <div className="space-y-4">
              <div className="rounded-[16px] border border-stroke-strong bg-chip p-4 text-xs text-soft">
                Confirm this paired internal transfer. Both your bank balance and credit-card debt update together in one atomic transaction.
              </div>

              <div className="rounded-[16px] border border-stroke-strong bg-background-alt p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <ArrowLeftRight className="size-4 text-v3-accent" aria-hidden />
                  <span>Before → after ledger effect</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="block text-[10px] text-muted-foreground">
                      {selectedSource.name}
                    </span>
                    <strong className="mt-1 block font-bold text-foreground tabular-nums">
                      {formatAmount(preview.sourceBeforeMinor)}
                    </strong>
                    <span className="mt-0.5 block font-semibold text-type-expense tabular-nums">
                      → {formatAmount(preview.sourceAfterMinor)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-muted-foreground">
                      Card outstanding
                    </span>
                    <strong className="mt-1 block font-bold text-foreground tabular-nums">
                      {formatAmount(preview.cardDebtBeforeMinor)}
                    </strong>
                    <span className="mt-0.5 block font-semibold text-type-income tabular-nums">
                      → {formatAmount(preview.cardDebtAfterMinor)}
                    </span>
                  </div>
                </div>

                {preview.resultingOverpaymentMinor > 0 ? (
                  <p className="rounded-[10px] border border-stroke bg-chip px-3 py-2 text-[11px] text-type-income">
                    Results in a positive credit balance of{" "}
                    <strong className="tabular-nums">
                      {formatAmount(preview.resultingOverpaymentMinor)}
                    </strong>
                    .
                  </p>
                ) : null}

                <div className="border-t border-stroke pt-3 text-[11px] text-muted-foreground space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span>Payment date</span>
                    <strong className="text-foreground">{paymentDate}</strong>
                  </div>
                  {allocationPreview.allocations.length > 0 ? (
                    <div className="space-y-1 pt-1">
                      <span className="block font-semibold text-soft">
                        Statement allocation:
                      </span>
                      {allocationPreview.allocations.map((item) => (
                        <div
                          key={item.statement_id}
                          className="flex items-center justify-between text-[10.5px]"
                        >
                          <span>
                            {formatStatementCycleLabel(
                              item.period_start,
                              item.period_end,
                            )}{" "}
                            ({formatAmount(item.remaining_after_minor)} left)
                          </span>
                          <strong className="text-foreground tabular-nums">
                            {formatAmount(item.allocated_amount_minor)}
                          </strong>
                        </div>
                      ))}
                      {allocationPreview.unallocatedMinor > 0 ? (
                        <div className="flex items-center justify-between text-[10.5px]">
                          <span>Unbilled / excess credit</span>
                          <strong className="text-foreground tabular-nums">
                            {formatAmount(allocationPreview.unallocatedMinor)}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="flex items-center justify-between">
                    <span>Net worth change · Expense added</span>
                    <strong className="text-type-income tabular-nums">
                      Unchanged · {formatAmount(0)}
                    </strong>
                  </div>
                </div>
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
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-[14px] border border-stroke-strong bg-chip px-3.5 py-3 text-[11px] leading-relaxed text-soft">
                <Info className="mt-0.5 size-4 shrink-0 text-v3-accent" aria-hidden />
                <p>
                  <strong className="text-foreground">Repayments are not expenses.</strong> This moves cash from a funding account to settle card liability without double-counting spend.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="min-w-0 rounded-[12px] border border-stroke bg-background-alt p-2.5">
                  <span className="block text-[9.5px] text-muted-foreground">
                    Card debt
                  </span>
                  <strong className="mt-1 block truncate text-xs font-bold text-foreground tabular-nums">
                    {formatAmount(initialCardMetrics.outstandingDebtMinor)}
                  </strong>
                </div>
                <div className="min-w-0 rounded-[12px] border border-stroke bg-background-alt p-2.5">
                  <span className="block text-[9.5px] text-muted-foreground">
                    Funding cash
                  </span>
                  <strong className="mt-1 block truncate text-xs font-bold text-foreground tabular-nums">
                    {selectedSource
                      ? formatAmount(toMinorNumber(selectedSource.balance_minor))
                      : "—"}
                  </strong>
                </div>
                <div className="min-w-0 rounded-[12px] border border-stroke bg-background-alt p-2.5">
                  <span className="block text-[9.5px] text-muted-foreground">
                    After pay
                  </span>
                  <strong className="mt-1 block truncate text-xs font-bold text-type-income tabular-nums">
                    {preview ? formatAmount(preview.cardDebtAfterMinor) : "—"}
                  </strong>
                </div>
              </div>

              {fundingAccounts.length === 0 ? (
                <div className="rounded-[14px] border border-destructive/35 bg-destructive/10 p-3.5 text-xs text-type-expense">
                  No active {card.currency_code} bank or savings account is available to fund this repayment. Activate or add a matching {card.currency_code} bank/savings account first.
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="pay-card-source" className="text-xs font-semibold text-soft">
                    Pay from account
                  </Label>
                  <Select
                    surface="v4"
                    value={selectedSource ? String(selectedSource.account_id) : undefined}
                    onValueChange={(value) => {
                      setSourceId(value)
                      setErrorMessage("")
                      resetAttemptIdempotencyKey()
                    }}
                  >
                    <SelectTrigger id="pay-card-source" className="min-h-[44px] w-full rounded-[12px]">
                      <SelectValue placeholder="Choose bank or savings account" />
                    </SelectTrigger>
                    <SelectContent>
                      {fundingAccounts.map((acc) => (
                        <SelectItem key={acc.account_id} value={String(acc.account_id)}>
                          {acc.name} · {formatAmount(toMinorNumber(acc.balance_minor))}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-soft">
                  Payment preset
                </span>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Payment amount preset">
                  <button
                    type="button"
                    disabled={minimumDuePresetMinor <= 0}
                    aria-pressed={preset === "minimum"}
                    onClick={() => handlePresetSelect("minimum")}
                    className={cn(
                      "min-h-[54px] rounded-[12px] border px-2.5 py-2 text-left text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40",
                      preset === "minimum"
                        ? "border-v3-accent bg-chip text-v3-accent"
                        : "border-stroke-strong bg-background-alt text-soft hover:bg-raised",
                    )}
                  >
                    <span className="block">Minimum remaining</span>
                    <small className="mt-0.5 block text-[9.5px] font-normal text-muted-foreground tabular-nums">
                      {minimumDuePresetMinor > 0
                        ? formatAmount(minimumDuePresetMinor)
                        : activeTargetStatement?.minimum_due_minor != null
                          ? "Minimum satisfied"
                          : "No minimum set"}
                    </small>
                  </button>

                  <button
                    type="button"
                    disabled={statementDuePresetMinor <= 0}
                    aria-pressed={preset === "statement"}
                    onClick={() => handlePresetSelect("statement")}
                    className={cn(
                      "min-h-[54px] rounded-[12px] border px-2.5 py-2 text-left text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40",
                      preset === "statement"
                        ? "border-v3-accent bg-chip text-v3-accent"
                        : "border-stroke-strong bg-background-alt text-soft hover:bg-raised",
                    )}
                  >
                    <span className="block">Statement remaining</span>
                    <small className="mt-0.5 block text-[9.5px] font-normal text-muted-foreground tabular-nums">
                      {statementDuePresetMinor > 0
                        ? formatAmount(statementDuePresetMinor)
                        : "No open statement"}
                    </small>
                  </button>

                  <button
                    type="button"
                    disabled={initialCardMetrics.outstandingDebtMinor <= 0}
                    aria-pressed={preset === "full"}
                    onClick={() => handlePresetSelect("full")}
                    className={cn(
                      "min-h-[54px] rounded-[12px] border px-2.5 py-2 text-left text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40",
                      preset === "full"
                        ? "border-v3-accent bg-chip text-v3-accent"
                        : "border-stroke-strong bg-background-alt text-soft hover:bg-raised",
                    )}
                  >
                    <span className="block">Full outstanding</span>
                    <small className="mt-0.5 block text-[9.5px] font-normal text-muted-foreground tabular-nums">
                      {formatAmount(initialCardMetrics.outstandingDebtMinor)}
                    </small>
                  </button>

                  <button
                    type="button"
                    aria-pressed={preset === "custom"}
                    onClick={() => handlePresetSelect("custom")}
                    className={cn(
                      "min-h-[54px] rounded-[12px] border px-2.5 py-2 text-left text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
                      preset === "custom"
                        ? "border-v3-accent bg-chip text-v3-accent"
                        : "border-stroke-strong bg-background-alt text-soft hover:bg-raised",
                    )}
                  >
                    <span className="block">Custom amount</span>
                    <small className="mt-0.5 block text-[9.5px] font-normal text-muted-foreground">
                      Enter amount
                    </small>
                  </button>
                </div>

                {unpaidStatements.length > 1 && activeTargetStatement ? (
                  <div className="flex items-center justify-between gap-2 pt-1 text-[10.5px] text-muted-foreground">
                    <span>Allocation rule:</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAllocationMode("auto_oldest")
                          resetAttemptIdempotencyKey()
                        }}
                        className={cn(
                          "rounded-md border px-2 py-0.5 font-semibold",
                          allocationMode === "auto_oldest"
                            ? "border-v3-accent bg-chip text-v3-accent"
                            : "border-stroke bg-background-alt text-soft",
                        )}
                      >
                        Oldest due first
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAllocationMode("statement")
                          resetAttemptIdempotencyKey()
                        }}
                        className={cn(
                          "rounded-md border px-2 py-0.5 font-semibold",
                          allocationMode === "statement"
                            ? "border-v3-accent bg-chip text-v3-accent"
                            : "border-stroke bg-background-alt text-soft",
                        )}
                      >
                        {formatStatementCycleLabel(
                          activeTargetStatement.period_start,
                          activeTargetStatement.period_end,
                        )}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pay-card-amount" className="text-xs font-semibold text-soft">
                    Amount ({card.currency_code})
                  </Label>
                  <Input
                    id="pay-card-amount"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={amountMajor}
                    onKeyDown={(event) => {
                      if (
                        !isAllowedDecimalAmountKey(event.key, {
                          ctrlKey: event.ctrlKey,
                          metaKey: event.metaKey,
                          altKey: event.altKey,
                          currency: card.currency_code,
                        })
                      ) {
                        event.preventDefault()
                      }
                    }}
                    onChange={(event) => {
                      setPreset("custom")
                      setErrorMessage("")
                      resetAttemptIdempotencyKey()
                      setAmountMajor(
                        sanitizeDecimalAmountInput(event.target.value, card.currency_code),
                      )
                    }}
                    className="h-11 rounded-[12px] font-bold tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pay-card-date" className="text-xs font-semibold text-soft">
                    Payment date
                  </Label>
                  <Input
                    id="pay-card-date"
                    type="date"
                    value={paymentDate}
                    onChange={(event) => {
                      setPaymentDate(event.target.value)
                      resetAttemptIdempotencyKey()
                    }}
                    className="h-11 rounded-[12px]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-card-notes" className="text-xs font-semibold text-soft">
                  Notes (optional)
                </Label>
                <Input
                  id="pay-card-notes"
                  type="text"
                  maxLength={200}
                  placeholder="Optional payment reference or memo"
                  value={notes}
                  onChange={(event) => {
                    setNotes(event.target.value)
                    resetAttemptIdempotencyKey()
                  }}
                  className="h-11 rounded-[12px]"
                />
              </div>

              {showOverpaymentCheckbox ? (
                <label className="flex items-start gap-2.5 rounded-[12px] border border-stroke-strong bg-chip p-3 text-xs text-foreground">
                  <Checkbox
                    checked={allowOverpayment}
                    onCheckedChange={(checked) => {
                      setAllowOverpayment(checked === true)
                      setErrorMessage("")
                      resetAttemptIdempotencyKey()
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    Allow intentional overpayment above current outstanding debt (creates a positive card credit balance).
                  </span>
                </label>
              ) : null}

              {preview ? (
                <div className="rounded-[14px] border border-stroke-strong bg-background-alt p-3.5 text-xs">
                  <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.06em] text-soft">
                    <ArrowLeftRight className="size-3.5 text-v3-accent" aria-hidden />
                    <span>Live balance impact preview</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="block text-[10px] text-muted-foreground">
                        {selectedSource?.name}
                      </span>
                      <span className="font-bold text-foreground tabular-nums">
                        {formatAmount(preview.sourceBeforeMinor)} → {formatAmount(preview.sourceAfterMinor)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] text-muted-foreground">
                        Card debt
                      </span>
                      <span className="font-bold text-v3-accent tabular-nums">
                        {formatAmount(preview.cardDebtBeforeMinor)} → {formatAmount(preview.cardDebtAfterMinor)}
                      </span>
                    </div>
                  </div>
                  {allocationPreview.allocations.length > 0 ? (
                    <div className="mt-2.5 space-y-1 border-t border-stroke pt-2 text-[10px] text-soft">
                      <div className="flex items-center justify-between">
                        <span>Allocated to statements</span>
                        <strong className="font-bold text-foreground tabular-nums">
                          {formatAmount(allocationPreview.allocatedTotalMinor)}
                        </strong>
                      </div>
                      {allocationPreview.unallocatedMinor > 0 ? (
                        <div className="flex items-center justify-between">
                          <span>Reduces unbilled / excess</span>
                          <strong className="font-bold text-foreground tabular-nums">
                            {formatAmount(allocationPreview.unallocatedMinor)}
                          </strong>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <p className="mt-2 border-t border-stroke pt-2 text-[10px] text-type-income">
                    Net position unchanged · Expense added: {formatAmount(0)}
                  </p>
                </div>
              ) : null}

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
          )}
        </div>

        <div className="flex items-center gap-2.5 border-t border-stroke bg-background/70 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          {stage === "success" ? (
            <>
              {card && onViewActivity ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false)
                    onViewActivity(card)
                  }}
                  className="h-11 flex-1 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold"
                >
                  View activity
                </Button>
              ) : null}
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="v3-cta-primary h-11 flex-1 rounded-[12px] text-xs font-bold"
              >
                Done
              </Button>
            </>
          ) : stage === "review" ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => {
                  setErrorMessage("")
                  setStage("details")
                }}
                className="h-11 flex-1 gap-1.5 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
                <span>Back</span>
              </Button>
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirmPayment()}
                className="v3-cta-primary h-11 flex-1 gap-1.5 rounded-[12px] text-xs font-bold"
              >
                {isSubmitting ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-3.5" aria-hidden />
                )}
                <span>{isSubmitting ? "Recording..." : "Confirm payment"}</span>
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleClose(false)}
                className="h-11 flex-1 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={fundingAccounts.length === 0}
                onClick={handleAdvanceToReview}
                className="v3-cta-primary h-11 flex-1 rounded-[12px] text-xs font-bold"
              >
                Review payment
              </Button>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
