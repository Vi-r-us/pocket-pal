import { useMemo, useRef, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { AlertCircle, Check, Info, Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/components/ui/segmented-control"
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
  parseMajorAmountToMinor,
  sanitizeDecimalAmountInput,
} from "@/features/transactions/utils/transactionForm"
import { useMediaQuery } from "@/hooks/useMediaQuery"
import { api } from "@/lib/api"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type { AccountListItem } from "@/types/account"
import {
  fetchAccountActivity,
  fetchExpenseCategories,
  postCardRefund,
} from "../api/creditCard"
import {
  computeOriginalPurchaseRefundableMap,
  generateIdempotencyKey,
  getCardLedgerBalances,
} from "../utils/creditCard"
import {
  formatAccountAmountOrMask,
  getAccountMinorExponent,
  toMinorNumber,
} from "../utils/portfolio"

export type CardTransactionKind = "purchase" | "refund"

const CARD_TX_KIND_OPTIONS: ReadonlyArray<
  SegmentedControlOption<CardTransactionKind>
> = [
  { value: "purchase", label: "Purchase", ariaLabel: "Record card purchase" },
  { value: "refund", label: "Refund", ariaLabel: "Record card refund" },
]

const STANDALONE_REFUND_VALUE = "__standalone__"

const getTodayIso = (): string => {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

type CardTransactionModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  card: AccountListItem | null
  initialKind: CardTransactionKind
  onCompleted: () => void
}

export const CardTransactionModal = ({
  open,
  onOpenChange,
  card,
  initialKind,
  onCompleted,
}: CardTransactionModalProps) => {
  const isCompactViewport = useMediaQuery("(max-width: 767px)")
  const [kind, setKind] = useState<CardTransactionKind>(initialKind)
  const [categoryId, setCategoryId] = useState<string>("")
  const [originalTxId, setOriginalTxId] = useState<string>(STANDALONE_REFUND_VALUE)
  const [amountMajor, setAmountMajor] = useState<string>("")
  const [dateValue, setDateValue] = useState<string>(getTodayIso)
  const [description, setDescription] = useState<string>("")
  const [errorMessage, setErrorMessage] = useState<string>("")
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false)
  const submittingRef = useRef<boolean>(false)
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey("refund"))

  const categoriesQuery = useQuery({
    queryKey: ["categories", "expense"],
    queryFn: fetchExpenseCategories,
    enabled: open,
  })

  const activityQuery = useQuery({
    queryKey: ["accounts", "activity", card?.account_id],
    queryFn: () => fetchAccountActivity(card!.account_id, 50),
    enabled: open && Boolean(card?.account_id),
  })

  const categories = useMemo(
    () => (categoriesQuery.data ?? []).filter((cat) => cat.is_active !== false),
    [categoriesQuery.data],
  )
  const resolvedCategoryId =
    categoryId || (categories[0] ? String(categories[0].category_id) : "")

  const cardActivity = useMemo(
    () => activityQuery.data?.items ?? [],
    [activityQuery.data?.items],
  )
  const refundableMap = useMemo(
    () => computeOriginalPurchaseRefundableMap(cardActivity),
    [cardActivity],
  )
  const eligiblePurchases = useMemo(
    () =>
      cardActivity.filter((tx) => {
        if (String(tx.type || "").toLowerCase() !== "expense") return false
        const info = refundableMap.get(tx.transaction_id)
        return info && !info.isAmortized && info.remainingMinor > 0
      }),
    [cardActivity, refundableMap],
  )

  const selectedOriginalTx = useMemo(() => {
    if (originalTxId === STANDALONE_REFUND_VALUE) return null
    return (
      eligiblePurchases.find(
        (tx) => String(tx.transaction_id) === originalTxId,
      ) ?? null
    )
  }, [eligiblePurchases, originalTxId])

  const selectedPurchaseRemainingMinor = selectedOriginalTx
    ? (refundableMap.get(selectedOriginalTx.transaction_id)?.remainingMinor ?? 0)
    : null

  const currencyCode = card?.currency_code ?? "INR"
  const minorUnit = card ? getAccountMinorExponent(currencyCode, card) : 2
  const cardBalances = getCardLedgerBalances(card)

  const parsedAmountMinor = card
    ? parseMajorAmountToMinor(amountMajor, currencyCode)
    : null

  const projectedBalanceMinor =
    parsedAmountMinor != null
      ? kind === "purchase"
        ? cardBalances.balanceMinor - parsedAmountMinor
        : cardBalances.balanceMinor + parsedAmountMinor
      : cardBalances.balanceMinor

  const handleSubmit = async () => {
    if (!card) return
    if (parsedAmountMinor === null || parsedAmountMinor <= 0) {
      setErrorMessage(`Enter a positive amount in ${currencyCode}.`)
      return
    }

    if (kind === "purchase") {
      if (!resolvedCategoryId) {
        setErrorMessage("Select an expense category.")
        return
      }
    } else if (
      selectedOriginalTx &&
      selectedPurchaseRemainingMinor != null &&
      parsedAmountMinor > selectedPurchaseRemainingMinor
    ) {
      setErrorMessage(
        `Refund cannot exceed the remaining refundable purchase balance of ${formatAccountAmountOrMask(selectedPurchaseRemainingMinor, currencyCode, false, minorUnit)}.`,
      )
      return
    } else if (!selectedOriginalTx && !resolvedCategoryId) {
      setErrorMessage("Select an expense category for a standalone refund.")
      return
    }

    if (submittingRef.current || isSubmitting) return
    submittingRef.current = true
    setIsSubmitting(true)
    setErrorMessage("")

    try {
      const timestampIso = new Date(`${dateValue || getTodayIso()}T12:00:00`).toISOString()
      if (kind === "purchase") {
        await api.post("/transactions", {
          account_id: card.account_id,
          category_id: Number(resolvedCategoryId),
          amount_minor: parsedAmountMinor,
          type: "expense",
          source: "manual",
          description: description.trim() || "Card purchase",
          timestamp: timestampIso,
          accounting_date: dateValue || getTodayIso(),
        })
      } else {
        await postCardRefund(
          card.account_id,
          {
            amount_minor: parsedAmountMinor,
            ...(selectedOriginalTx
              ? { original_transaction_id: selectedOriginalTx.transaction_id }
              : { category_id: Number(resolvedCategoryId) }),
            description:
              description.trim() ||
              (selectedOriginalTx?.description
                ? `Refund: ${selectedOriginalTx.description}`
                : "Card refund"),
            timestamp: timestampIso,
            accounting_date: dateValue || getTodayIso(),
          },
          idempotencyKeyRef.current,
        )
      }
      onCompleted()
      onOpenChange(false)
    } catch (error) {
      setErrorMessage(
        getInlineErrorMessage(error, `Could not record card ${kind}.`),
      )
    } finally {
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) onOpenChange(nextOpen)
      }}
    >
      <SheetContent
        side={isCompactViewport ? "bottom" : "right"}
        showCloseButton={false}
        className={cn(
          "v3-filter-drawer flex flex-col gap-0 border-stroke-strong bg-transparent p-0 text-foreground shadow-2xl",
          isCompactViewport
            ? "h-[91dvh] max-h-[91dvh] rounded-b-none rounded-t-[26px] border-x-0 border-b-0"
            : "inset-y-0 h-full w-full sm:max-w-[440px]",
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
              {kind === "refund" ? "Record card refund" : "Record card purchase"}
            </SheetTitle>
            <SheetDescription className="mt-1 truncate text-xs text-muted-foreground">
              {card
                ? `${card.name} (${card.currency_code})`
                : "Credit card ledger entry"}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
            aria-label="Close card transaction sheet"
            className="size-11 shrink-0 rounded-[11px] border-stroke-strong bg-background-alt text-soft hover:bg-raised sm:size-9"
          >
            <X className="size-4" aria-hidden />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <SegmentedControl
            value={kind}
            onValueChange={(nextKind) => {
              setKind(nextKind)
              setErrorMessage("")
              idempotencyKeyRef.current = generateIdempotencyKey("refund")
            }}
            options={CARD_TX_KIND_OPTIONS}
            ariaLabel="Card transaction mode"
            className="w-full"
            itemClassName="flex-1 text-xs"
          />

          <div className="flex items-start gap-2 rounded-[14px] border border-stroke-strong bg-chip px-3.5 py-3 text-[11px] leading-relaxed text-soft">
            <Info className="mt-0.5 size-4 shrink-0 text-v3-accent" aria-hidden />
            <p>
              {kind === "purchase"
                ? "Card purchases increase card debt and count once as an expense on their transaction date without debiting bank cash."
                : "Refunds reduce card debt and offset expenses as contra-expense credits—they never add fake income."}
            </p>
          </div>

          {kind === "refund" ? (
            <div className="space-y-1.5">
              <Label htmlFor="cc-refund-original" className="text-xs font-semibold text-soft">
                Original purchase (optional)
              </Label>
              <Select
                surface="v4"
                value={originalTxId}
                onValueChange={(val) => {
                  setOriginalTxId(val)
                  setErrorMessage("")
                  idempotencyKeyRef.current = generateIdempotencyKey("refund")
                  if (val !== STANDALONE_REFUND_VALUE && card) {
                    const match = eligiblePurchases.find(
                      (tx) => String(tx.transaction_id) === val,
                    )
                    const info = match ? refundableMap.get(match.transaction_id) : null
                    if (match && info && !amountMajor) {
                      setAmountMajor(
                        formatMinorToMajorString(
                          info.remainingMinor,
                          card.currency_code,
                        ),
                      )
                    }
                  }
                }}
              >
                <SelectTrigger id="cc-refund-original" className="min-h-[44px] w-full rounded-[12px]">
                  <SelectValue placeholder="Choose purchase or standalone refund" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={STANDALONE_REFUND_VALUE}>
                    Standalone merchant refund (choose category)
                  </SelectItem>
                  {eligiblePurchases.map((tx) => {
                    const info = refundableMap.get(tx.transaction_id)
                    return (
                      <SelectItem
                        key={tx.transaction_id}
                        value={String(tx.transaction_id)}
                      >
                        {tx.description || "Purchase"} ·{" "}
                        {formatAccountAmountOrMask(
                          toMinorNumber(info?.remainingMinor ?? tx.amount_minor),
                          currencyCode,
                          false,
                          minorUnit,
                        )}{" "}
                        left
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
              {selectedOriginalTx && selectedPurchaseRemainingMinor != null ? (
                <p className="text-[10.5px] text-muted-foreground">
                  Remaining refundable:{" "}
                  <strong className="text-foreground tabular-nums">
                    {formatAccountAmountOrMask(
                      selectedPurchaseRemainingMinor,
                      currencyCode,
                      false,
                      minorUnit,
                    )}
                  </strong>
                </p>
              ) : null}
            </div>
          ) : null}

          {kind === "purchase" || !selectedOriginalTx ? (
            <div className="space-y-1.5">
              <Label htmlFor="cc-tx-category" className="text-xs font-semibold text-soft">
                Expense category
              </Label>
              <Select
                surface="v4"
                value={resolvedCategoryId || undefined}
                onValueChange={(val) => {
                  setCategoryId(val)
                  setErrorMessage("")
                }}
              >
                <SelectTrigger id="cc-tx-category" className="min-h-[44px] w-full rounded-[12px]">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat.category_id} value={String(cat.category_id)}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cc-tx-amount" className="text-xs font-semibold text-soft">
                Amount ({currencyCode})
              </Label>
              <Input
                id="cc-tx-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={amountMajor}
                onKeyDown={(event) => {
                  if (
                    !isAllowedDecimalAmountKey(event.key, {
                      ctrlKey: event.ctrlKey,
                      metaKey: event.metaKey,
                      altKey: event.altKey,
                      currency: currencyCode,
                    })
                  ) {
                    event.preventDefault()
                  }
                }}
                onChange={(event) => {
                  setErrorMessage("")
                  idempotencyKeyRef.current = generateIdempotencyKey("refund")
                  setAmountMajor(
                    sanitizeDecimalAmountInput(event.target.value, currencyCode),
                  )
                }}
                className="h-11 rounded-[12px] font-bold tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cc-tx-date" className="text-xs font-semibold text-soft">
                Date
              </Label>
              <Input
                id="cc-tx-date"
                type="date"
                value={dateValue}
                onChange={(event) => {
                  setDateValue(event.target.value)
                  idempotencyKeyRef.current = generateIdempotencyKey("refund")
                }}
                className="h-11 rounded-[12px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cc-tx-desc" className="text-xs font-semibold text-soft">
              Description
            </Label>
            <Input
              id="cc-tx-desc"
              type="text"
              maxLength={120}
              placeholder={
                kind === "refund" ? "Merchant refund description" : "Merchant or item description"
              }
              value={description}
              onChange={(event) => {
                setDescription(event.target.value)
                idempotencyKeyRef.current = generateIdempotencyKey("refund")
              }}
              className="h-11 rounded-[12px]"
            />
          </div>

          <div className="rounded-[14px] border border-stroke-strong bg-background-alt p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Projected card outstanding</span>
              <strong className="font-bold text-foreground tabular-nums">
                {formatAccountAmountOrMask(
                  Math.max(0, -projectedBalanceMinor),
                  currencyCode,
                  false,
                  minorUnit,
                )}
              </strong>
            </div>
            {projectedBalanceMinor > 0 ? (
              <p className="mt-1.5 text-[10.5px] text-type-income tabular-nums">
                Creates positive credit balance:{" "}
                {formatAccountAmountOrMask(
                  projectedBalanceMinor,
                  currencyCode,
                  false,
                  minorUnit,
                )}
              </p>
            ) : null}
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

        <div className="flex items-center gap-2.5 border-t border-stroke bg-background/70 px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
            className="h-11 flex-1 rounded-[12px] border-stroke-strong bg-background-alt text-xs font-bold"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleSubmit()}
            className="v3-cta-primary h-11 flex-1 gap-1.5 rounded-[12px] text-xs font-bold"
          >
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Check className="size-3.5" aria-hidden />
            )}
            <span>
              {isSubmitting
                ? "Saving..."
                : kind === "refund"
                  ? "Record refund"
                  : "Record purchase"}
            </span>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
