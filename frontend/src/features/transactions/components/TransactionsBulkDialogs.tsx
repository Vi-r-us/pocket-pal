import { useMemo } from "react"
import { AlertCircle, Info, Loader2, Tag, Trash2 } from "lucide-react"
import { AppModal } from "@/components/modals"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  BulkPreviewData,
  CategoryFilterOption,
  TransactionType,
} from "@/types/transaction"

const TYPE_LABEL: Record<TransactionType, string> = {
  expense: "expense",
  income: "income",
  savings: "savings",
  transfer: "repayment transfer",
  refund: "refund",
}

type BulkCategoryDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedCount: number
  preview: BulkPreviewData | null
  isLoadingPreview: boolean
  previewError: string
  categoryOptions: CategoryFilterOption[]
  selectedCategoryId: string
  onSelectedCategoryIdChange: (value: string) => void
  submitError: string
  isSubmitting: boolean
  onRetryPreview: () => void
  onConfirm: () => void
}

export const BulkCategoryDialog = ({
  open,
  onOpenChange,
  selectedCount,
  preview,
  isLoadingPreview,
  previewError,
  categoryOptions,
  selectedCategoryId,
  onSelectedCategoryIdChange,
  submitError,
  isSubmitting,
  onRetryPreview,
  onConfirm,
}: BulkCategoryDialogProps) => {
  const effectiveType =
    preview && preview.distinct_types.length === 1 ? preview.distinct_types[0] : null

  const compatibleCategories = useMemo(() => {
    if (!effectiveType || effectiveType === "transfer") return []
    const expectedCategoryType = effectiveType === "refund" ? "expense" : effectiveType
    return categoryOptions.filter(
      (cat) => (cat.is_active ?? true) && cat.type === expectedCategoryType,
    )
  }, [categoryOptions, effectiveType])

  const selectedCategory = useMemo(
    () =>
      compatibleCategories.find(
        (cat) => String(cat.category_id) === selectedCategoryId,
      ) ?? null,
    [compatibleCategories, selectedCategoryId],
  )

  const count = preview?.matched_count ?? selectedCount
  const isMixedTypes = preview?.recategorize_block_reason === "mixed_types"
  const isLinkedBlocked = preview?.recategorize_block_reason === "linked_transactions"
  const isEligible = Boolean(preview?.can_bulk_recategorize && effectiveType)

  let title = "Change category"
  let description = `Apply one category to ${count} selected transaction${count === 1 ? "" : "s"}.`

  if (isLoadingPreview) {
    title = "Checking selected transactions..."
    description = "Verifying transaction types and edit eligibility across your selection."
  } else if (previewError) {
    title = "Could not inspect selection"
    description = previewError
  } else if (isMixedTypes) {
    title = "Select one transaction type"
    description =
      "Bulk category changes apply only to transactions of the same type. Filter or select only Expense, Income, or Savings entries and try again."
  } else if (isLinkedBlocked) {
    title = "Review linked transactions separately"
    description =
      "This selection includes an amortized spread expense or a linked internal savings transfer. To protect account transfers and spread schedules, edit or recreate those entries individually."
  } else if (effectiveType) {
    description = `Apply one ${TYPE_LABEL[effectiveType]} category to ${count} selected transaction${count === 1 ? "" : "s"}. Amounts and account balances remain unchanged; ${
      effectiveType === "savings"
        ? "linked goal progress updates automatically."
        : "monthly budget category totals update automatically."
    }`
  }

  return (
    <AppModal
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSubmitting) return
        onOpenChange(nextOpen)
      }}
      size="sm"
      contentClassName="v3-modal-glass rounded-[24px] border border-stroke-strong p-6"
      title={
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-[45px] place-items-center rounded-[15px] bg-chip text-v3-accent">
            {isLoadingPreview ? (
              <Loader2 className="size-5 animate-spin" aria-hidden />
            ) : isMixedTypes || isLinkedBlocked || previewError ? (
              <Info className="size-5" aria-hidden />
            ) : (
              <Tag className="size-5" aria-hidden />
            )}
          </span>
          <span className="text-[18px] font-bold tracking-[-0.03em] text-foreground">
            {title}
          </span>
        </div>
      }
      description={
        <span className="block text-center text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      }
      footerClassName="sm:justify-center gap-2"
      footer={
        isLoadingPreview ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
          >
            Cancel
          </Button>
        ) : previewError ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={onRetryPreview}
              className="v3-cta-primary min-h-[43px] flex-1 rounded-[12px] text-xs font-bold"
            >
              Retry
            </Button>
          </>
        ) : isMixedTypes || isLinkedBlocked ? (
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="v3-cta-primary min-h-[43px] w-full rounded-[12px] text-xs font-bold"
          >
            Got it
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
              className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={onConfirm}
              disabled={isSubmitting || !selectedCategoryId || compatibleCategories.length === 0}
              className="v3-cta-primary min-h-[43px] flex-1 rounded-[12px] text-xs font-bold"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Applying...
                </>
              ) : (
                "Apply category"
              )}
            </Button>
          </>
        )
      }
    >
      {!isLoadingPreview && !previewError && isEligible ? (
        <div className="space-y-3 py-1">
          <div className="space-y-2 text-left">
            <Label htmlFor="bulk-category-select" className="text-xs font-semibold text-soft">
              New category
            </Label>
            <Select
              surface="v4"
              value={selectedCategoryId}
              onValueChange={onSelectedCategoryIdChange}
              disabled={isSubmitting || compatibleCategories.length === 0}
            >
              <SelectTrigger id="bulk-category-select" aria-label="New category">
                <SelectValue placeholder="Choose category" />
              </SelectTrigger>
              <SelectContent>
                {compatibleCategories.map((category) => (
                  <SelectItem
                    key={category.category_id}
                    value={String(category.category_id)}
                  >
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {compatibleCategories.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                No active {TYPE_LABEL[effectiveType!]} categories are available.
              </p>
            ) : null}
          </div>

          {selectedCategory ? (
            <div className="rounded-[12px] border border-stroke bg-chip/60 px-3 py-2 text-[11px] text-soft">
              Preview: <strong className="text-foreground">{count}</strong> transaction
              {count === 1 ? "" : "s"} will move to{" "}
              <strong className="text-foreground">{selectedCategory.name}</strong>.
            </div>
          ) : null}

          {submitError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-destructive/35 bg-destructive/10 p-2.5 text-left text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{submitError}</span>
            </div>
          ) : null}
        </div>
      ) : null}
    </AppModal>
  )
}

type BulkDeleteDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  requestedCount: number
  preview: BulkPreviewData | null
  isLoadingPreview: boolean
  previewError: string
  submitError: string
  isDeleting: boolean
  hasClientLinkedHint: boolean
  onRetryPreview: () => void
  onConfirm: () => void
}

export const BulkDeleteDialog = ({
  open,
  onOpenChange,
  requestedCount,
  preview,
  isLoadingPreview,
  previewError,
  submitError,
  isDeleting,
  hasClientLinkedHint,
  onRetryPreview,
  onConfirm,
}: BulkDeleteDialogProps) => {
  const matchedCount = preview?.matched_count ?? requestedCount
  const effectiveDeleteCount = preview?.effective_delete_count ?? matchedCount
  const linkedExtraCount = preview?.linked_extra_count ?? 0

  let title = `Delete ${matchedCount} transaction${matchedCount === 1 ? "" : "s"}?`
  let description =
    "This permanently removes the selected transaction(s) and reverses their account balance effects. This action cannot be undone."

  if (isLoadingPreview) {
    title = "Checking affected transactions..."
    description = "Verifying linked transfers, spread slices, and exact balance impact before confirming."
  } else if (previewError) {
    title = "Could not verify selection"
    description = previewError
  } else if (linkedExtraCount > 0) {
    description = `Removes ${matchedCount} selected transaction${matchedCount === 1 ? "" : "s"} plus ${linkedExtraCount} linked transfer leg${linkedExtraCount === 1 ? "" : "s"} or spread slice${linkedExtraCount === 1 ? "" : "s"} (${effectiveDeleteCount} ledger entries total) and reverses all affected account balances atomically. This action cannot be undone.`
  } else if (hasClientLinkedHint) {
    description =
      "This selection includes linked transfer or spread expense entries. All linked legs/slices will be deleted atomically and account balances reversed. This action cannot be undone."
  }

  return (
    <AppModal
      open={open}
      onOpenChange={(nextOpen) => {
        if (isDeleting) return
        onOpenChange(nextOpen)
      }}
      size="sm"
      contentClassName="v3-modal-glass rounded-[24px] border border-stroke-strong p-6"
      title={
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="grid size-[45px] place-items-center rounded-[15px] bg-destructive/12 text-destructive">
            {isLoadingPreview ? (
              <Loader2 className="size-5 animate-spin" aria-hidden />
            ) : (
              <Trash2 className="size-5" aria-hidden />
            )}
          </span>
          <span className="text-[18px] font-bold tracking-[-0.03em] text-foreground">
            {title}
          </span>
        </div>
      }
      description={
        <span className="block text-center text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      }
      footerClassName="sm:justify-center gap-2"
      footer={
        isLoadingPreview ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
          >
            Cancel
          </Button>
        ) : previewError ? (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={onRetryPreview}
              className="v3-cta-primary min-h-[43px] flex-1 rounded-[12px] text-xs font-bold"
            >
              Retry
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isDeleting}
              className="min-h-[43px] flex-1 rounded-[12px] border-stroke-strong bg-raised text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={onConfirm}
              disabled={isDeleting}
              className="min-h-[43px] flex-1 rounded-[12px] text-xs font-bold"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  Deleting...
                </>
              ) : (
                `Delete ${matchedCount}`
              )}
            </Button>
          </>
        )
      }
    >
      {submitError ? (
        <div
          role="alert"
          className="mt-1 flex items-start gap-2 rounded-[12px] border border-destructive/35 bg-destructive/10 p-2.5 text-left text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{submitError}</span>
        </div>
      ) : null}
    </AppModal>
  )
}
