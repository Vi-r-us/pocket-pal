import {
  createElement,
  type FormEvent,
  useMemo,
  useState,
} from "react"
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Landmark,
  Loader2,
  Pencil,
} from "lucide-react"
import { IconKeyPicker } from "@/components/category/IconKeyPicker"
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
  CreateModalShell,
  DiscardDraftDialog,
  type CreateModalStep,
} from "@/features/create"
import { api } from "@/lib/api"
import { getInlineErrorMessage } from "@/lib/errors/normalize"
import { cn } from "@/lib/utils"
import type {
  AccountListItem,
  AccountType,
  ApiSuccess,
} from "@/types/account"
import {
  ACCOUNT_TYPE_MARK_CLASS,
  DEFAULT_ACCOUNT_TYPE_ICON,
} from "../utils/icons"
import {
  ACCOUNT_TYPE_LABELS,
  buildAvailableCurrencyOptions,
  formatAccountMinorCurrency,
  formatMaskedLast4,
  getAccountMinorExponent,
  parseDecimalToAccountMinor,
} from "../utils/portfolio"
import {
  ACCOUNT_WIZARD_STEP_LABELS,
  ACCOUNT_WIZARD_STEPS,
  type AccountModalMode,
  type AccountWizardFormState,
  type AccountWizardStep,
  buildAccountUpsertPayload,
  buildInitialAccountWizardState,
  computeOpeningBalanceShiftPreview,
  isAccountWizardDirty,
  validateAccountWizardStep,
} from "../utils/wizard"

export type { AccountModalMode }

const ACCOUNT_TYPES: readonly AccountType[] = [
  "bank",
  "savings",
  "cash",
  "credit_card",
]

type AccountWizardModalProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: AccountModalMode
  initialAccount: AccountListItem | null
  existingAccounts: readonly AccountListItem[]
  preferredCurrencyCode?: string | null
  defaultAccountType?: AccountType
  onSaved: (savedAccount: AccountListItem | null, mode: AccountModalMode) => void
}

const ACCOUNT_WIZARD_MODAL_STEPS: readonly CreateModalStep[] =
  ACCOUNT_WIZARD_STEPS.map((stepKey) => ({
    key: stepKey,
    label: ACCOUNT_WIZARD_STEP_LABELS[stepKey],
    shortLabel:
      stepKey === "details"
        ? "Details"
        : stepKey === "financial"
          ? "Financial"
          : "Review",
  }))

export const AccountWizardModal = ({
  open,
  onOpenChange,
  mode,
  initialAccount,
  existingAccounts,
  preferredCurrencyCode = "INR",
  defaultAccountType = "bank",
  onSaved,
}: AccountWizardModalProps) => {

  const initialState = useMemo(
    () =>
      buildInitialAccountWizardState(
        mode,
        initialAccount,
        preferredCurrencyCode ?? "INR",
        existingAccounts.length,
        defaultAccountType,
      ),
    [defaultAccountType, existingAccounts.length, initialAccount, mode, preferredCurrencyCode],
  )

  const [formState, setFormState] = useState<AccountWizardFormState>(initialState)
  const [step, setStep] = useState<AccountWizardStep>("details")
  const [stepError, setStepError] = useState("")
  const [submitError, setSubmitError] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)

  const currentStepIndex = ACCOUNT_WIZARD_STEPS.indexOf(step)
  const isEditMode = mode === "edit"

  const currencyOptions = useMemo(
    () =>
      buildAvailableCurrencyOptions(
        existingAccounts,
        formState.currencyCode || preferredCurrencyCode,
      ),
    [existingAccounts, formState.currencyCode, preferredCurrencyCode],
  )

  const activeCurrencyOption = useMemo(
    () =>
      currencyOptions.find((option) => option.code === formState.currencyCode) ??
      null,
    [currencyOptions, formState.currencyCode],
  )

  const activeMinorUnit =
    activeCurrencyOption?.minor_unit ??
    getAccountMinorExponent(formState.currencyCode, initialAccount)

  const dirty = isAccountWizardDirty(formState, initialState)

  const openingPreviewMinor = parseDecimalToAccountMinor(
    formState.openingBalanceMajor,
    activeMinorUnit,
    { allowNegative: true },
  )

  const openingShiftPreview = computeOpeningBalanceShiftPreview(
    mode,
    initialAccount,
    formState,
    activeMinorUnit,
  )

  const requestClose = () => {
    if (isSubmitting) return
    if (dirty) {
      setIsDiscardConfirmOpen(true)
      return
    }
    onOpenChange(false)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpenChange(true)
      return
    }
    requestClose()
  }

  const handleConfirmDiscard = () => {
    setIsDiscardConfirmOpen(false)
    onOpenChange(false)
  }

  const handleGoNext = () => {
    const err = validateAccountWizardStep(step, formState, activeMinorUnit)
    if (err) {
      setStepError(err)
      return
    }
    setStepError("")
    setSubmitError("")
    const nextStep =
      ACCOUNT_WIZARD_STEPS[
        Math.min(currentStepIndex + 1, ACCOUNT_WIZARD_STEPS.length - 1)
      ]
    setStep(nextStep)
  }

  const handleGoBack = () => {
    setStepError("")
    setSubmitError("")
    const prevStep = ACCOUNT_WIZARD_STEPS[Math.max(currentStepIndex - 1, 0)]
    setStep(prevStep)
  }

  const handleSelectStepTab = (targetStep: AccountWizardStep) => {
    const targetIdx = ACCOUNT_WIZARD_STEPS.indexOf(targetStep)
    if (targetIdx <= currentStepIndex) {
      setStepError("")
      setStep(targetStep)
      return
    }

    for (let idx = currentStepIndex; idx < targetIdx; idx += 1) {
      const checkStep = ACCOUNT_WIZARD_STEPS[idx]
      const err = validateAccountWizardStep(checkStep, formState, activeMinorUnit)
      if (err) {
        setStep(checkStep)
        setStepError(err)
        return
      }
    }
    setStepError("")
    setStep(targetStep)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    if (step !== "review") {
      handleGoNext()
      return
    }

    const detailsErr = validateAccountWizardStep(
      "details",
      formState,
      activeMinorUnit,
    )
    if (detailsErr) {
      setStep("details")
      setStepError(detailsErr)
      return
    }

    const financialErr = validateAccountWizardStep(
      "financial",
      formState,
      activeMinorUnit,
    )
    if (financialErr) {
      setStep("financial")
      setStepError(financialErr)
      return
    }

    const reviewErr = validateAccountWizardStep(
      "review",
      formState,
      activeMinorUnit,
    )
    if (reviewErr) {
      setStepError(reviewErr)
      return
    }

    setStepError("")
    setSubmitError("")
    setIsSubmitting(true)

    const payload = buildAccountUpsertPayload(mode, formState, activeMinorUnit)

    try {
      let saved: AccountListItem | null = null
      if (isEditMode && initialAccount) {
        const res = await api.patch<ApiSuccess<AccountListItem>>(
          `/accounts/${initialAccount.account_id}`,
          payload,
        )
        saved = res.data ?? null
      } else {
        const res = await api.post<ApiSuccess<AccountListItem>>(
          "/accounts",
          payload,
        )
        saved = res.data ?? null
      }

      onSaved(saved, mode)
      onOpenChange(false)
    } catch (error) {
      setSubmitError(
        getInlineErrorMessage(
          error,
          isEditMode ? "Could not update account" : "Could not create account",
        ),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const title = isEditMode ? "Edit account" : "Create account"
  const description =
    "Guided account setup with transparent ledger and opening-balance rules."
  const formId = "account-wizard-form"

  const renderDetailsStep = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <span className="block text-xs font-bold text-soft">Account type</span>
        <div
          role="group"
          aria-label="Choose account type"
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {ACCOUNT_TYPES.map((typeOption) => {
            const selected = formState.type === typeOption
            const Icon = DEFAULT_ACCOUNT_TYPE_ICON[typeOption]
            return (
              <button
                key={typeOption}
                type="button"
                aria-pressed={selected}
                disabled={isEditMode || isSubmitting}
                onClick={() => {
                  setStepError("")
                  setFormState((prev) => ({ ...prev, type: typeOption }))
                }}
                className={cn(
                  "flex min-h-[78px] flex-col items-center justify-center gap-2 rounded-[13px] border px-2 py-3 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65",
                  selected
                    ? "border-v3-accent bg-chip text-v3-accent shadow-[0_0_0_2px_color-mix(in_srgb,var(--v3-accent)_12%,transparent)]"
                    : "border-stroke-strong bg-background-alt text-soft hover:bg-raised hover:text-foreground",
                )}
              >
                <span
                  className={cn(
                    ACCOUNT_TYPE_MARK_CLASS[typeOption],
                    "size-8 rounded-[10px]",
                  )}
                >
                  {createElement(Icon, {
                    className: "size-4",
                    "aria-hidden": true,
                  })}
                </span>
                <span>{ACCOUNT_TYPE_LABELS[typeOption]}</span>
              </button>
            )
          })}
        </div>
        {isEditMode ? (
          <p className="text-[11px] text-muted-foreground">
            Account type and currency are locked during editing to preserve
            transaction minor units and ledger semantics.
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wiz-account-name" className="text-xs font-semibold text-soft">
            Account name
          </Label>
          <Input
            id="wiz-account-name"
            maxLength={120}
            value={formState.name}
            disabled={isSubmitting}
            onChange={(event) =>
              setFormState((prev) => ({ ...prev, name: event.target.value }))
            }
            placeholder="e.g. Everyday Bank Account"
            className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wiz-account-currency" className="text-xs font-semibold text-soft">
            Currency
          </Label>
          <Select
            value={formState.currencyCode}
            disabled={isEditMode || isSubmitting}
            onValueChange={(value) =>
              setFormState((prev) => ({
                ...prev,
                currencyCode: value.toUpperCase(),
              }))
            }
          >
            <SelectTrigger
              id="wiz-account-currency"
              aria-label="Currency"
              className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencyOptions.map((curr) => (
                <SelectItem key={curr.code} value={curr.code}>
                  {curr.code} · {curr.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wiz-account-institution" className="text-xs font-semibold text-soft">
            Institution name (optional)
          </Label>
          <Input
            id="wiz-account-institution"
            maxLength={120}
            value={formState.institutionName}
            disabled={isSubmitting}
            onChange={(event) =>
              setFormState((prev) => ({
                ...prev,
                institutionName: event.target.value,
              }))
            }
            placeholder="e.g. HDFC Bank, ICICI"
            className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wiz-account-last4" className="text-xs font-semibold text-soft">
            Account number last 4 (optional)
          </Label>
          <Input
            id="wiz-account-last4"
            inputMode="numeric"
            maxLength={4}
            value={formState.accountNumberLast4}
            disabled={isSubmitting}
            onChange={(event) =>
              setFormState((prev) => ({
                ...prev,
                accountNumberLast4: event.target.value.replace(/[^\d]/g, ""),
              }))
            }
            placeholder="1234"
            className="h-11 rounded-[12px] border-stroke-strong bg-background-alt font-mono text-sm tabular-nums"
          />
        </div>
      </div>

      <IconKeyPicker
        id="wiz-account-icon"
        label="Custom icon (optional)"
        value={formState.iconKey || null}
        disabled={isSubmitting}
        onChange={(nextKey) =>
          setFormState((prev) => ({ ...prev, iconKey: nextKey ?? "" }))
        }
      />
    </div>
  )

  const renderFinancialStep = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wiz-opening-balance" className="text-xs font-semibold text-soft">
            Opening balance ({formState.currencyCode})
          </Label>
          <Input
            id="wiz-opening-balance"
            inputMode="decimal"
            value={formState.openingBalanceMajor}
            disabled={isSubmitting}
            onChange={(event) =>
              setFormState((prev) => ({
                ...prev,
                openingBalanceMajor: event.target.value,
              }))
            }
            placeholder={activeMinorUnit <= 0 ? "0" : "0.00"}
            className="h-11 rounded-[12px] border-stroke-strong bg-background-alt font-medium text-sm tabular-nums"
          />
          <p className="text-[10.5px] leading-relaxed text-muted-foreground">
            {formState.type === "credit_card"
              ? `Signed ledger amount (e.g. -5000 represents ${activeCurrencyOption?.symbol ?? ""}5,000 initial liability). PocketPal never alters your entered sign silently.`
              : "Starting ledger balance in major units; not recorded as new income or expense."}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wiz-display-order" className="text-xs font-semibold text-soft">
            Display order
          </Label>
          <Input
            id="wiz-display-order"
            inputMode="numeric"
            value={formState.displayOrder}
            disabled={isSubmitting}
            onChange={(event) =>
              setFormState((prev) => ({
                ...prev,
                displayOrder: event.target.value.replace(/[^\d]/g, ""),
              }))
            }
            placeholder="0"
            className="h-11 rounded-[12px] border-stroke-strong bg-background-alt text-sm tabular-nums"
          />
          <p className="text-[10.5px] text-muted-foreground">
            Lower numbers appear earlier in Display order sorting.
          </p>
        </div>
      </div>

      {openingShiftPreview?.hasShift ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-[14px] border border-[color-mix(in_srgb,var(--warning)_35%,var(--stroke))] bg-warning-wash px-3.5 py-3 text-[11px] leading-relaxed text-foreground"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden
          />
          <p>
            Updating opening balance shifts the recorded balance by{" "}
            <b className="tabular-nums">
              {openingShiftPreview.openingDeltaMinor > 0 ? "+" : ""}
              {formatAccountMinorCurrency(
                openingShiftPreview.openingDeltaMinor,
                formState.currencyCode,
                activeMinorUnit,
              )}
            </b>{" "}
            (new recorded balance:{" "}
            <b className="tabular-nums">
              {formatAccountMinorCurrency(
                openingShiftPreview.projectedBalanceMinor,
                formState.currencyCode,
                activeMinorUnit,
              )}
            </b>
            ) without changing recorded transactions.
          </p>
        </div>
      ) : null}

      {formState.type === "credit_card" ? (
        <div className="space-y-3 rounded-[16px] border border-stroke bg-background-alt p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-soft">
            Credit card metadata
          </p>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="wiz-credit-limit" className="text-xs font-semibold text-soft">
                Credit limit ({formState.currencyCode}, optional)
              </Label>
              <Input
                id="wiz-credit-limit"
                inputMode="decimal"
                value={formState.creditLimitMajor}
                disabled={isSubmitting}
                onChange={(event) =>
                  setFormState((prev) => ({
                    ...prev,
                    creditLimitMajor: event.target.value,
                  }))
                }
                placeholder={activeMinorUnit <= 0 ? "50000" : "50000.00"}
                className="h-11 rounded-[12px] border-stroke-strong bg-surface text-sm tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wiz-statement-day" className="text-xs font-semibold text-soft">
                Statement closing day
              </Label>
              <Input
                id="wiz-statement-day"
                inputMode="numeric"
                maxLength={2}
                value={formState.statementDay}
                disabled={isSubmitting}
                onChange={(event) =>
                  setFormState((prev) => ({
                    ...prev,
                    statementDay: event.target.value.replace(/[^\d]/g, ""),
                  }))
                }
                placeholder="1–31"
                className="h-11 rounded-[12px] border-stroke-strong bg-surface text-sm tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wiz-due-day" className="text-xs font-semibold text-soft">
                Payment due day
              </Label>
              <Input
                id="wiz-due-day"
                inputMode="numeric"
                maxLength={2}
                value={formState.paymentDueDay}
                disabled={isSubmitting}
                onChange={(event) =>
                  setFormState((prev) => ({
                    ...prev,
                    paymentDueDay: event.target.value.replace(/[^\d]/g, ""),
                  }))
                }
                placeholder="1–31"
                className="h-11 rounded-[12px] border-stroke-strong bg-surface text-sm tabular-nums"
              />
            </div>
          </div>

          <p className="text-[10.5px] leading-relaxed text-muted-foreground">
            Statement and due days are reference metadata only in Phase 1 and do
            not generate billing statements or due obligations.
          </p>
        </div>
      ) : null}
    </div>
  )

  const renderReviewStep = () => {
    const formattedOpening =
      openingPreviewMinor !== null
        ? formatAccountMinorCurrency(
            openingPreviewMinor,
            formState.currencyCode,
            activeMinorUnit,
          )
        : "—"

    return (
      <div className="space-y-4">
        <div className="rounded-[16px] border border-stroke-strong bg-gradient-to-br from-chip via-surface to-surface-alt p-4 text-center">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            {isEditMode
              ? openingShiftPreview?.hasShift
                ? "Projected recorded balance"
                : "Opening balance"
              : "Starting ledger balance"}
          </p>
          <p className="mt-1.5 text-[28px] font-extrabold tracking-[-0.045em] text-foreground tabular-nums">
            {isEditMode && openingShiftPreview?.hasShift
              ? formatAccountMinorCurrency(
                  openingShiftPreview.projectedBalanceMinor,
                  formState.currencyCode,
                  activeMinorUnit,
                )
              : formattedOpening}
          </p>
        </div>

        <div className="space-y-3 rounded-[15px] border border-stroke bg-background-alt p-3.5">
          <div className="space-y-2">
            <Label htmlFor="wiz-account-notes" className="text-xs font-semibold text-soft">
              Notes (optional)
            </Label>
            <textarea
              id="wiz-account-notes"
              maxLength={1000}
              value={formState.notes}
              disabled={isSubmitting}
              onChange={(event) =>
                setFormState((prev) => ({ ...prev, notes: event.target.value }))
              }
              placeholder="Optional reference notes"
              className="flex min-h-[76px] w-full rounded-[12px] border border-stroke-strong bg-surface px-3 py-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <label
            htmlFor="wiz-include-net-worth"
            className="flex cursor-pointer items-start gap-2.5 text-xs"
          >
            <Checkbox
              id="wiz-include-net-worth"
              checked={formState.includeInNetWorth}
              disabled={isSubmitting}
              onCheckedChange={(checked) =>
                setFormState((prev) => ({
                  ...prev,
                  includeInNetWorth: checked === true,
                }))
              }
              className="mt-0.5"
            />
            <span>
              <span className="block font-semibold text-foreground">
                Include in net worth
              </span>
              <span className="block text-[10.5px] text-muted-foreground">
                Enables filtering in net-worth scoped lists without changing
                tracked-assets totals.
              </span>
            </span>
          </label>

          <label
            htmlFor="wiz-is-active"
            className="flex cursor-pointer items-start gap-2.5 text-xs"
          >
            <Checkbox
              id="wiz-is-active"
              checked={formState.isActive}
              disabled={isSubmitting}
              onCheckedChange={(checked) =>
                setFormState((prev) => ({
                  ...prev,
                  isActive: checked === true,
                }))
              }
              className="mt-0.5"
            />
            <span>
              <span className="block font-semibold text-foreground">
                Account is active
              </span>
              <span className="block text-[10.5px] text-muted-foreground">
                Inactive accounts are excluded from Tracked Assets and default
                workspace lists.
              </span>
            </span>
          </label>
        </div>

        <dl className="divide-y divide-stroke rounded-[15px] border border-stroke bg-background-alt px-3.5 text-xs">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-muted-foreground">Account</dt>
            <dd className="font-semibold text-foreground">
              {formState.name.trim() || "—"}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-muted-foreground">Type · Currency</dt>
            <dd className="font-semibold text-foreground">
              {ACCOUNT_TYPE_LABELS[formState.type]} · {formState.currencyCode}
            </dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-muted-foreground">Institution · Number</dt>
            <dd className="font-semibold text-foreground">
              {formState.institutionName.trim() || "Not set"} ·{" "}
              {formatMaskedLast4(formState.accountNumberLast4)}
            </dd>
          </div>
        </dl>

        <div className="flex items-start gap-2 rounded-[13px] border border-stroke-strong bg-chip px-3.5 py-2.5 text-[11px] leading-relaxed text-soft">
          <Info className="mt-0.5 size-4 shrink-0 text-v3-accent" aria-hidden />
          <p>
            {isEditMode
              ? "Saving updates account metadata and applies any opening-balance shift cleanly without modifying historical transactions."
              : "Creating this account establishes its starting ledger balance without adding income or expense transactions."}
          </p>
        </div>
      </div>
    )
  }

  const footerContent = (
    <>
      {currentStepIndex === 0 ? (
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={requestClose}
          className="min-h-[42px] flex-1 rounded-[12px] border-stroke-strong bg-raised px-4 text-xs font-bold text-soft hover:bg-chip hover:text-foreground sm:flex-initial"
        >
          Cancel
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={isSubmitting}
          onClick={handleGoBack}
          className="min-h-[42px] flex-1 gap-1.5 rounded-[12px] border-stroke-strong bg-raised px-4 text-xs font-bold text-soft hover:bg-chip hover:text-foreground sm:flex-initial"
        >
          <ChevronLeft className="size-3.5" aria-hidden />
          <span>Back</span>
        </Button>
      )}

      {step === "review" ? (
        <Button
          type="submit"
          form={formId}
          disabled={isSubmitting}
          className="v3-cta-primary min-h-[42px] flex-1 gap-1.5 rounded-[12px] px-5 text-xs font-bold sm:min-w-[160px] sm:flex-initial"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              <span>{isEditMode ? "Saving..." : "Creating..."}</span>
            </>
          ) : (
            <>
              <Check className="size-3.5" aria-hidden />
              <span>{isEditMode ? "Save changes" : "Create account"}</span>
            </>
          )}
        </Button>
      ) : (
        <Button
          type="button"
          disabled={isSubmitting}
          onClick={handleGoNext}
          className="v3-cta-primary min-h-[42px] flex-1 gap-1.5 rounded-[12px] px-5 text-xs font-bold sm:min-w-[160px] sm:flex-initial"
        >
          <span>{step === "details" ? "Continue" : "Review account"}</span>
          <ChevronRight className="size-3.5" aria-hidden />
        </Button>
      )}
    </>
  )

  return (
    <>
      <CreateModalShell
        open={open}
        onRequestClose={() => handleOpenChange(false)}
        isSubmitting={isSubmitting}
        isDirty={dirty}
        isDiscardConfirmOpen={isDiscardConfirmOpen}
        size="lg"
        entityTone="blue"
        icon={
          isEditMode ? (
            <Pencil className="size-5" />
          ) : (
            <Landmark className="size-5" />
          )
        }
        eyebrow={isEditMode ? "Edit Account" : "Accounts & Balances"}
        title={title}
        description={description}
        closeAriaLabel="Close account form"
        steps={ACCOUNT_WIZARD_MODAL_STEPS}
        currentStepIndex={currentStepIndex}
        onSelectStep={(stepKey) =>
          handleSelectStepTab(stepKey as AccountWizardStep)
        }
        stepsAriaLabel="Account setup steps"
        footer={footerContent}
        footerHint="Opening balance edits preserve recorded transactions"
      >
        <form id={formId} onSubmit={handleSubmit}>
          {step === "details"
            ? renderDetailsStep()
            : step === "financial"
              ? renderFinancialStep()
              : renderReviewStep()}

          {stepError ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-3 rounded-[10px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {stepError}
            </p>
          ) : null}

          {submitError ? (
            <p
              role="alert"
              className="mt-3 rounded-[10px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {submitError}
            </p>
          ) : null}
        </form>
      </CreateModalShell>

      <DiscardDraftDialog
        open={isDiscardConfirmOpen}
        onOpenChange={setIsDiscardConfirmOpen}
        entityLabel="account edits"
        onConfirmDiscard={handleConfirmDiscard}
      />
    </>
  )
}
