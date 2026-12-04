import { asyncHandler } from "../middlewares/asyncHandler.js";
import {
  getAccountBalanceHistoryAnalytics as getAccountBalanceHistoryAnalyticsService,
  getSpendingVsRepaymentAnalytics as getSpendingVsRepaymentAnalyticsService,
} from "../services/accountAnalytics.service.js";
import {
  createStatement as createStatementService,
  deleteStatement as deleteStatementService,
  getPortfolioBillingOverview as getPortfolioBillingOverviewService,
  getStatementDetail as getStatementDetailService,
  listCardStatements as listCardStatementsService,
  previewStatementCycleCheck as previewStatementCycleCheckService,
  updateStatement as updateStatementService,
} from "../services/creditCardBilling.service.js";
import ApiError from "../utils/ApiError.js";
import ApiResponse from "../utils/ApiResponse.js";
import { validateAccountIdQuery } from "../validators/account.validation.js";
import {
  validateBalanceHistoryQuery,
  validateBillingOverviewQuery,
  validateCreateStatement,
  validateFetchStatements,
  validateSpendingVsRepaymentQuery,
  validateStatementIdParams,
  validateStatementPreviewCheck,
  validateUpdateStatement,
} from "../validators/creditCardBilling.validation.js";

function throwValidationError(error) {
  const messages = error.details.map((d) => d.message).join(", ");
  throw new ApiError(400, `Validation error: ${messages}`);
}

export const getBillingOverview = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { error, value } = validateBillingOverviewQuery(req.query);
  if (error) throwValidationError(error);

  const overview = await getPortfolioBillingOverviewService(userId, value);
  return res.status(200).json(new ApiResponse(200, overview, "Credit card billing overview fetched successfully"));
});

export const getSpendingVsRepaymentAnalytics = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { error, value } = validateSpendingVsRepaymentQuery(req.query);
  if (error) throwValidationError(error);

  const analytics = await getSpendingVsRepaymentAnalyticsService(userId, value);
  return res
    .status(200)
    .json(new ApiResponse(200, analytics, "Spending vs repayment analytics fetched successfully"));
});

export const getBalanceHistoryAnalytics = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const { error, value } = validateBalanceHistoryQuery(req.query);
  if (error) throwValidationError(error);

  const history = await getAccountBalanceHistoryAnalyticsService(userId, value);
  return res.status(200).json(new ApiResponse(200, history, "Account balance history fetched successfully"));
});

export const getCardStatements = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const paramValidation = validateAccountIdQuery({ id: req.params.id });
  if (paramValidation.error) throwValidationError(paramValidation.error);

  const { error, value } = validateFetchStatements(req.query);
  if (error) throwValidationError(error);

  const statements = await listCardStatementsService(userId, paramValidation.value.id, value);
  return res.status(200).json(new ApiResponse(200, statements, "Credit card statements fetched successfully"));
});

export const previewCardStatementCheck = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const paramValidation = validateAccountIdQuery({ id: req.params.id });
  if (paramValidation.error) throwValidationError(paramValidation.error);

  const { error, value } = validateStatementPreviewCheck(req.query);
  if (error) throwValidationError(error);

  const preview = await previewStatementCycleCheckService(userId, paramValidation.value.id, value);
  return res.status(200).json(new ApiResponse(200, preview, "Statement cycle check calculated successfully"));
});

export const createCardStatement = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const paramValidation = validateAccountIdQuery({ id: req.params.id });
  if (paramValidation.error) throwValidationError(paramValidation.error);

  const { error, value } = validateCreateStatement(req.body);
  if (error) throwValidationError(error);

  const created = await createStatementService(userId, paramValidation.value.id, value);
  return res.status(201).json(new ApiResponse(201, created, "Credit card statement recorded successfully"));
});

export const getCardStatementDetail = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const paramValidation = validateStatementIdParams({
    id: req.params.id,
    statementId: req.params.statementId,
  });
  if (paramValidation.error) throwValidationError(paramValidation.error);

  const { error, value } = validateFetchStatements(req.query);
  if (error) throwValidationError(error);

  const detail = await getStatementDetailService(
    userId,
    paramValidation.value.id,
    paramValidation.value.statementId,
    value
  );
  return res.status(200).json(new ApiResponse(200, detail, "Credit card statement details fetched successfully"));
});

export const updateCardStatement = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const paramValidation = validateStatementIdParams({
    id: req.params.id,
    statementId: req.params.statementId,
  });
  if (paramValidation.error) throwValidationError(paramValidation.error);

  const { error, value } = validateUpdateStatement(req.body);
  if (error) throwValidationError(error);

  const updated = await updateStatementService(
    userId,
    paramValidation.value.id,
    paramValidation.value.statementId,
    value
  );
  return res.status(200).json(new ApiResponse(200, updated, "Credit card statement updated successfully"));
});

export const deleteCardStatement = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const paramValidation = validateStatementIdParams({
    id: req.params.id,
    statementId: req.params.statementId,
  });
  if (paramValidation.error) throwValidationError(paramValidation.error);

  const deleted = await deleteStatementService(
    userId,
    paramValidation.value.id,
    paramValidation.value.statementId
  );
  return res.status(200).json(new ApiResponse(200, deleted, "Credit card statement deleted successfully"));
});
