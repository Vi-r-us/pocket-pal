import type {
  BulkPreviewData,
  TransactionBulkApiScope,
  TransactionBulkFilterPayload,
  TransactionSelectionScope,
  TransactionsQueryParams,
  TransactionType,
} from "@/types/transaction"
import type { TransactionTableRow } from "@/features/transactions/utils/presentation"
import { getTransactionEditConstraints } from "@/features/transactions/utils/transactionForm"

export const EMPTY_SELECTION_SCOPE: TransactionSelectionScope = {
  kind: "ids",
  ids: [],
}

export const MAX_CLIENT_EXPLICIT_SELECTION_IDS = 1000

export type PageCheckState = "none" | "some" | "all"

export const isRowSelectedInScope = (
  scope: TransactionSelectionScope,
  transactionId: number,
): boolean => {
  if (scope.kind === "ids") {
    return scope.ids.includes(transactionId)
  }
  return !scope.excludedIds.includes(transactionId)
}

export const getEffectiveSelectedCount = (scope: TransactionSelectionScope): number => {
  if (scope.kind === "ids") {
    return scope.ids.length
  }
  return Math.max(0, scope.expectedTotal - scope.excludedIds.length)
}

export const isAllMatchingActive = (scope: TransactionSelectionScope): boolean => {
  return scope.kind === "all_matching" && scope.excludedIds.length === 0 && scope.expectedTotal > 0
}

export const getVisiblePageCheckState = (
  scope: TransactionSelectionScope,
  visibleIds: number[],
): PageCheckState => {
  if (visibleIds.length === 0) return "none"
  let selectedVisible = 0
  for (const id of visibleIds) {
    if (isRowSelectedInScope(scope, id)) {
      selectedVisible += 1
    }
  }
  if (selectedVisible === 0) return "none"
  if (selectedVisible === visibleIds.length) return "all"
  return "some"
}

export const toggleTransactionInScope = (
  scope: TransactionSelectionScope,
  transactionId: number,
): TransactionSelectionScope => {
  if (scope.kind === "ids") {
    if (scope.ids.includes(transactionId)) {
      return {
        kind: "ids",
        ids: scope.ids.filter((id) => id !== transactionId),
      }
    }
    return {
      kind: "ids",
      ids: [...scope.ids, transactionId],
    }
  }

  const nextExcluded = scope.excludedIds.includes(transactionId)
    ? scope.excludedIds.filter((id) => id !== transactionId)
    : [...scope.excludedIds, transactionId]

  if (scope.expectedTotal - nextExcluded.length <= 0) {
    return EMPTY_SELECTION_SCOPE
  }

  return {
    kind: "all_matching",
    expectedTotal: scope.expectedTotal,
    excludedIds: nextExcluded,
  }
}

export const togglePageInScope = (
  scope: TransactionSelectionScope,
  visibleIds: number[],
): TransactionSelectionScope => {
  if (visibleIds.length === 0) return scope
  const visibleSet = new Set(visibleIds)
  const pageState = getVisiblePageCheckState(scope, visibleIds)

  if (scope.kind === "ids") {
    if (pageState === "all") {
      return {
        kind: "ids",
        ids: scope.ids.filter((id) => !visibleSet.has(id)),
      }
    }
    const merged = new Set(scope.ids)
    visibleIds.forEach((id) => merged.add(id))
    return {
      kind: "ids",
      ids: Array.from(merged),
    }
  }

  if (pageState === "all") {
    const mergedExcluded = new Set(scope.excludedIds)
    visibleIds.forEach((id) => mergedExcluded.add(id))
    const excludedIds = Array.from(mergedExcluded)
    if (scope.expectedTotal - excludedIds.length <= 0) {
      return EMPTY_SELECTION_SCOPE
    }
    return {
      kind: "all_matching",
      expectedTotal: scope.expectedTotal,
      excludedIds,
    }
  }

  return {
    kind: "all_matching",
    expectedTotal: scope.expectedTotal,
    excludedIds: scope.excludedIds.filter((id) => !visibleSet.has(id)),
  }
}

export const activateAllMatchingScope = (expectedTotal: number): TransactionSelectionScope => {
  if (!Number.isFinite(expectedTotal) || expectedTotal <= 0) {
    return EMPTY_SELECTION_SCOPE
  }
  return {
    kind: "all_matching",
    expectedTotal,
    excludedIds: [],
  }
}

export const removeIdsFromSelectionScope = (
  scope: TransactionSelectionScope,
  removedIds: number[],
): TransactionSelectionScope => {
  if (removedIds.length === 0) return scope
  const removedSet = new Set(removedIds)

  if (scope.kind === "ids") {
    const nextIds = scope.ids.filter((id) => !removedSet.has(id))
    return nextIds.length === scope.ids.length ? scope : { kind: "ids", ids: nextIds }
  }

  // After mutating/deleting records inside `all_matching`, clear cleanly so stale total never drifts silently.
  return EMPTY_SELECTION_SCOPE
}

export const toBulkFilterPayload = (
  queryParams: TransactionsQueryParams,
): TransactionBulkFilterPayload => {
  const filters: TransactionBulkFilterPayload = {}
  if (queryParams.q) filters.q = queryParams.q
  if (queryParams.type) filters.type = queryParams.type
  if (queryParams.source) filters.source = queryParams.source
  if (queryParams.account_id != null) filters.account_id = queryParams.account_id
  if (queryParams.category_id != null) filters.category_id = queryParams.category_id
  if (queryParams.amount_min != null) filters.amount_min = queryParams.amount_min
  if (queryParams.amount_max != null) filters.amount_max = queryParams.amount_max
  if (queryParams.date_from) filters.date_from = queryParams.date_from
  if (queryParams.date_to) filters.date_to = queryParams.date_to
  return filters
}

export const buildBulkApiScope = (
  scope: TransactionSelectionScope,
  filterPayload: TransactionBulkFilterPayload,
  requireExpectedTotal = false,
): TransactionBulkApiScope => {
  if (scope.kind === "ids") {
    return {
      mode: "ids",
      transaction_ids: scope.ids,
    }
  }

  return {
    mode: "filter",
    filters: filterPayload,
    exclude_ids: scope.excludedIds,
    ...(requireExpectedTotal || scope.expectedTotal > 0
      ? { expected_total: scope.expectedTotal }
      : {}),
  }
}

export const summarizeCachedRowsForBulk = (rows: TransactionTableRow[]): BulkPreviewData | null => {
  if (rows.length === 0) return null

  const typeSet = new Set<TransactionType>()
  let hasInternalTransfer = false
  let hasMirrorLeg = false
  let hasAmortizedSlice = false

  for (const row of rows) {
    typeSet.add(row.type)
    const constraints = getTransactionEditConstraints(row.raw_transaction)
    if (constraints.isInternalTransfer) hasInternalTransfer = true
    if (constraints.isMirrorLeg) hasMirrorLeg = true
    if (constraints.isAmortizedSlice) hasAmortizedSlice = true
  }

  const distinctTypes = Array.from(typeSet)
  const hasMixedTypes = distinctTypes.length > 1
  const recategorizeBlockReason = hasMixedTypes
    ? "mixed_types"
    : hasInternalTransfer || hasMirrorLeg || hasAmortizedSlice
      ? "linked_transactions"
      : null

  const firstCategoryId = rows[0]?.category_id ?? null
  const commonCategoryId =
    firstCategoryId != null && rows.every((row) => row.category_id === firstCategoryId)
      ? firstCategoryId
      : null

  return {
    matched_count: rows.length,
    effective_delete_count: rows.length,
    linked_extra_count: 0,
    distinct_types: distinctTypes,
    has_mixed_types: hasMixedTypes,
    has_internal_transfer: hasInternalTransfer,
    has_mirror_leg: hasMirrorLeg,
    has_amortized_slice: hasAmortizedSlice,
    can_bulk_recategorize: !hasMixedTypes && distinctTypes.length === 1 && !recategorizeBlockReason,
    recategorize_block_reason: recategorizeBlockReason,
    common_category_id: commonCategoryId,
  }
}

export const parseDownloadFilenameFromDisposition = (
  contentDisposition: string | undefined,
  fallbackCount: number,
): string => {
  if (contentDisposition) {
    const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition)
    if (match?.[1]) {
      return match[1].trim()
    }
  }
  return `pocketpal-selected-${fallbackCount}-transactions.csv`
}

export const triggerCsvBlobDownload = (csvContent: string | Blob, filename: string): void => {
  const blob =
    csvContent instanceof Blob
      ? csvContent
      : new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.style.display = "none"
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 2000)
}
