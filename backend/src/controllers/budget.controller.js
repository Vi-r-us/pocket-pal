import { asyncHandler } from "../middlewares/asyncHandler.js";
import {
  putBudgetMonth as putBudgetMonthService,
  getBudgetMonth as getBudgetMonthService,
  getBudgetSummary as getBudgetSummaryService,
  getBudgetAnalytics as getBudgetAnalyticsService,
  getBudgetCategoryTransactions as getBudgetCategoryTransactionsService,
  getUnbudgetedBudgetTransactions as getUnbudgetedBudgetTransactionsService,
  deleteBudgetCategory as deleteBudgetCategoryService,
} from "../services/budget.service.js";
import ApiError from "../utils/ApiError.js";
import ApiResponse from "../utils/ApiResponse.js";
import {
  validateYyyyMmParam,
  validateCategoryIdParam,
  validatePutBudget,
  validateBudgetTransactionsQuery,
} from "../validators/budget.validation.js";

/**
 * PUT /budgets/month/:yyyyMm
 * Create/update category budgets for the month (idempotent).
 */
const putBudgetMonth = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  if (
    req.body == null ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length === 0
  ) {
    throw new ApiError(400, "Request body is required");
  }

  const bodyValidation = validatePutBudget(req.body);
  if (bodyValidation.error) {
    const messages = bodyValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }

  const result = await putBudgetMonthService(userId, yyyyMm, bodyValidation.value);
  return res.status(200).json(new ApiResponse(200, result, "Budgets updated successfully"));
});

/**
 * GET /budgets/month/:yyyyMm
 * List budgets for the month.
 */
const getBudgetMonth = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  const result = await getBudgetMonthService(userId, yyyyMm);
  return res.status(200).json(new ApiResponse(200, result, "Budgets fetched successfully"));
});

/**
 * GET /budgets/month/:yyyyMm/summary
 * Budget vs spent per category + totals.
 */
const getBudgetSummary = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  const result = await getBudgetSummaryService(userId, yyyyMm);
  return res.status(200).json(new ApiResponse(200, result, "Budget summary fetched successfully"));
});

/**
 * GET /budgets/month/:yyyyMm/analytics
 * Daily/cumulative pace, deterministic budget insights, and prior-month comparison.
 */
const getBudgetAnalytics = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  const result = await getBudgetAnalyticsService(userId, yyyyMm);
  return res.status(200).json(new ApiResponse(200, result, "Budget analytics fetched successfully"));
});

/**
 * GET /budgets/month/:yyyyMm/category/:categoryId/transactions
 * Paginated, FX-normalized transactions belonging to a budget category in the month.
 */
const getBudgetCategoryTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  const categoryValidation = validateCategoryIdParam(req.params.categoryId);
  if (categoryValidation.error) {
    const messages = categoryValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const categoryId = categoryValidation.value;

  const queryValidation = validateBudgetTransactionsQuery(req.query);
  if (queryValidation.error) {
    const messages = queryValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }

  const result = await getBudgetCategoryTransactionsService(
    userId,
    yyyyMm,
    categoryId,
    queryValidation.value
  );
  return res
    .status(200)
    .json(new ApiResponse(200, result, "Budget category transactions fetched successfully"));
});

/**
 * GET /budgets/month/:yyyyMm/unbudgeted/transactions
 * Paginated, FX-normalized unbudgeted expense transactions in the month.
 */
const getUnbudgetedBudgetTransactions = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  const queryValidation = validateBudgetTransactionsQuery(req.query);
  if (queryValidation.error) {
    const messages = queryValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }

  const result = await getUnbudgetedBudgetTransactionsService(userId, yyyyMm, queryValidation.value);
  return res
    .status(200)
    .json(new ApiResponse(200, result, "Unbudgeted budget transactions fetched successfully"));
});

/**
 * DELETE /budgets/month/:yyyyMm/category/:categoryId
 * Delete one category budget row for the month.
 */
const deleteBudgetCategory = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateYyyyMmParam(req.params.yyyyMm);
  if (paramValidation.error) {
    const messages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const yyyyMm = parseInt(paramValidation.value, 10);

  const categoryValidation = validateCategoryIdParam(req.params.categoryId);
  if (categoryValidation.error) {
    const messages = categoryValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${messages}`);
  }
  const categoryId = categoryValidation.value;

  const result = await deleteBudgetCategoryService(userId, yyyyMm, categoryId);
  return res.status(200).json(new ApiResponse(200, result, "Budget deleted successfully"));
});

export {
  putBudgetMonth,
  getBudgetMonth,
  getBudgetSummary,
  getBudgetAnalytics,
  getBudgetCategoryTransactions,
  getUnbudgetedBudgetTransactions,
  deleteBudgetCategory,
};
