import { asyncHandler } from "../middlewares/asyncHandler.js";
import {
  createTransaction as createTransactionService,
  fetchTransactions as fetchTransactionsService,
  fetchTransactionSummary as fetchTransactionSummaryService,
  fetchTransaction as fetchTransactionService,
  updateTransaction as updateTransactionService,
  deleteTransaction as deleteTransactionService,
  previewBulkTransactions as previewBulkTransactionsService,
  bulkUpdateTransactionCategory as bulkUpdateTransactionCategoryService,
  bulkDeleteTransactions as bulkDeleteTransactionsService,
  exportTransactionsCsv as exportTransactionsCsvService,
} from "../services/transaction.service.js";
import { getMonthlyTransactionAnalytics as getMonthlyTransactionAnalyticsService } from "../services/transactionAnalytics.service.js";
import ApiError from "../utils/ApiError.js";
import ApiResponse from "../utils/ApiResponse.js";
import {
  validateBulkCategory,
  validateBulkDelete,
  validateBulkPreview,
  validateCreateTransaction,
  validateExportTransactions,
  validateFetchTransactions,
  validateMonthlyAnalyticsQuery,
  validateTransactionIdQuery,
  validateUpdateTransaction,
} from "../validators/transaction.validation.js";

/**
 * GET /transactions
 * Returns paginated list of user's transactions.
 * Optional query filters: account_id, category_id, type, source, amount_min, amount_max, q, date_from, date_to.
 * Optional pagination/sort: page, limit, sort_by, sort_order.
 */
const getTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateFetchTransactions(req.query);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const result = await fetchTransactionsService(userId, value);
  return res.status(200).json(new ApiResponse(200, result, "Transactions fetched successfully"));
});

/**
 * GET /transactions/analytics/monthly
 * Returns read-only FX-normalized multi-month cash flow, 4-metric period comparisons, and category expenses.
 */
const getMonthlyAnalytics = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateMonthlyAnalyticsQuery(req.query);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const result = await getMonthlyTransactionAnalyticsService(userId, value);
  return res.status(200).json(new ApiResponse(200, result, "Monthly transaction analytics fetched successfully"));
});

/**
 * GET /transactions/summary
 * Returns aggregated totals for matching transaction filters.
 */
const getTransactionSummary = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateFetchTransactions(req.query);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const result = await fetchTransactionSummaryService(userId, value);
  return res.status(200).json(new ApiResponse(200, result, "Transaction summary fetched successfully"));
});

/**
 * GET /transactions/:id
 * Returns a single transaction by id (must belong to user).
 */
const getTransaction = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateTransactionIdQuery({ id: req.params.id });
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const transaction = await fetchTransactionService(userId, value.id);
  return res.status(200).json(new ApiResponse(200, transaction, "Transaction fetched successfully"));
});

/**
 * POST /transactions
 * Create a transaction. Snapshot (base_currency, amount_base_minor, fx_rate_id) is computed and stored.
 * Body: account_id, category_id, amount_minor, type; optional: currency, source, description, metadata, timestamp.
 */
const createTransaction = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  if (
    req.body == null ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length === 0
  ) {
    throw new ApiError(400, "Request body is required. Use JSON or x-www-form-urlencoded.");
  }

  const { error, value } = validateCreateTransaction(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const transaction = await createTransactionService(userId, value);
  return res.status(201).json(new ApiResponse(201, transaction, "Transaction created successfully"));
});

/**
 * PATCH /transactions/:id
 * Update transaction (description, metadata, source, category_id, timestamp only). Only owner can update.
 */
const updateTransaction = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateTransactionIdQuery({ id: req.params.id });
  if (paramValidation.error) {
    const errorMessages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }
  const transactionId = paramValidation.value.id;

  if (
    req.body == null ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length === 0
  ) {
    throw new ApiError(400, "Request body is required. Use JSON or x-www-form-urlencoded.");
  }

  const { error, value } = validateUpdateTransaction(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const transaction = await updateTransactionService(userId, transactionId, value);
  return res.status(200).json(new ApiResponse(200, transaction, "Transaction updated successfully"));
});

/**
 * DELETE /transactions/:id
 * Soft-delete transaction and reverse account balance. Only owner can delete.
 */
const deleteTransaction = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateTransactionIdQuery({ id: req.params.id });
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  await deleteTransactionService(userId, value.id);
  return res.status(200).json(new ApiResponse(200, null, "Transaction deleted successfully"));
});

const assertJsonBody = (body) => {
  if (body == null || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length === 0) {
    throw new ApiError(400, "Request body is required");
  }
};

/**
 * POST /transactions/bulk/preview
 * Preview affected counts, types, and eligibility for a bulk selection scope.
 */
const previewBulkTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  assertJsonBody(req.body);

  const { error, value } = validateBulkPreview(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const preview = await previewBulkTransactionsService(userId, value);
  return res.status(200).json(new ApiResponse(200, preview, "Bulk selection preview computed"));
});

/**
 * PATCH /transactions/bulk/category
 * Atomically update category_id across compatible selected transactions.
 */
const bulkUpdateCategory = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  assertJsonBody(req.body);

  const { error, value } = validateBulkCategory(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const result = await bulkUpdateTransactionCategoryService(userId, value);
  return res.status(200).json(new ApiResponse(200, result, "Transaction categories updated successfully"));
});

/**
 * POST /transactions/bulk/delete
 * Atomically soft-delete selected transactions and linked groups with balance reversals.
 */
const bulkDeleteTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  assertJsonBody(req.body);

  const { error, value } = validateBulkDelete(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const result = await bulkDeleteTransactionsService(userId, value);
  return res.status(200).json(new ApiResponse(200, result, "Selected transactions deleted successfully"));
});

/**
 * POST /transactions/export
 * Export user-owned transactions in the selected scope to CSV.
 */
const exportTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  assertJsonBody(req.body);

  const { error, value } = validateExportTransactions(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const { csv, filename } = await exportTransactionsCsvService(userId, value);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(csv);
});

export {
  getTransactions,
  getTransactionSummary,
  getMonthlyAnalytics,
  getTransaction,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  previewBulkTransactions,
  bulkUpdateCategory,
  bulkDeleteTransactions,
  exportTransactions,
};
