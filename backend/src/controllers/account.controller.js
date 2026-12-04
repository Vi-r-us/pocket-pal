import { asyncHandler } from "../middlewares/asyncHandler.js";
import {
  fetchAccounts as fetchAccountsService,
  fetchAccount as fetchAccountService,
  fetchCreditCardSummary as fetchCreditCardSummaryService,
  createAccount as createAccountService,
  updateAccount as updateAccountService,
  deleteAccount as deleteAccountService,
  reconcileAccountBalance as reconcileAccountBalanceService,
  reconcileAllAccountBalances as reconcileAllAccountBalancesService,
} from "../services/account.service.js";
import {
  createCardRepayment as createCardRepaymentService,
  createCardRefund as createCardRefundService,
} from "../services/creditCard.service.js";
import ApiError from "../utils/ApiError.js";
import ApiResponse from "../utils/ApiResponse.js";
import { resolveIdempotencyKey } from "../utils/idempotency.js";
import {
  validateFetchAccounts,
  validateCreateAccount,
  validateUpdateAccount,
  validateAccountIdQuery,
  validateCreateRepayment,
  validateCreateCardRefund,
} from "../validators/account.validation.js";

/**
 * GET /accounts
 * Returns paginated accounts for the user.
 * Optional query filters: type, is_active, include_in_net_worth, q, page, limit, sort_by, sort_order.
 */
const getAccounts = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateFetchAccounts(req.query);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const accounts = await fetchAccountsService(userId, value);
  return res.status(200).json(new ApiResponse(200, accounts, "Accounts fetched successfully"));
});

/**
 * GET /accounts/:id
 * Returns a single account by id (must belong to user).
 */
const getAccount = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateAccountIdQuery({ id: req.params.id });
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const account = await fetchAccountService(userId, value.id);
  return res.status(200).json(new ApiResponse(200, account, "Account fetched successfully"));
});

/**
 * POST /accounts
 * Creates a new account.
 * Body: { name, type, currency_code, ...optional metadata fields }.
 * currency_code must exist in Currency model.
 */
const createAccount = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateCreateAccount(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const newAccount = await createAccountService(userId, value);
  return res.status(201).json(new ApiResponse(201, newAccount, "Account created successfully"));
});

/**
 * PATCH /accounts/:id
 * Updates a user-owned account. Body accepts account fields from update validator (at least one required).
 */
const updateAccount = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateAccountIdQuery({ id: req.params.id });
  if (paramValidation.error) {
    const errorMessages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }
  const accountId = paramValidation.value.id;

  const { error, value } = validateUpdateAccount(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const updatedAccount = await updateAccountService(userId, accountId, value);
  return res.status(200).json(new ApiResponse(200, updatedAccount, "Account updated successfully"));
});

/**
 * DELETE /accounts/:id
 * Deletes an account. Only allowed when account has no transactions; otherwise 409 (suggest deactivate).
 */
const deleteAccount = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateAccountIdQuery({ id: req.params.id });
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  await deleteAccountService(userId, value.id);
  return res.status(200).json(new ApiResponse(200, null, "Account deleted successfully"));
});

/**
 * POST /accounts/sync-balances
 * Reconcile balance_minor for all user accounts from opening balance + transactions.
 */
const syncAllAccountBalances = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;
  const result = await reconcileAllAccountBalancesService(userId);
  return res.status(200).json(new ApiResponse(200, result, "Account balances synced successfully"));
});

/**
 * POST /accounts/:id/sync-balance
 * Reconcile balance_minor for one account from opening balance + transactions.
 */
const syncAccountBalance = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateAccountIdQuery({ id: req.params.id });
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const result = await reconcileAccountBalanceService(userId, value.id);
  return res.status(200).json(new ApiResponse(200, result, "Account balance synced successfully"));
});

/**
 * GET /accounts/:id/credit-summary
 * Returns derived credit card metrics, eligible same-currency bank/savings funding accounts, and activity totals.
 */
const getCreditCardSummary = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const { error, value } = validateAccountIdQuery({ id: req.params.id });
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const summary = await fetchCreditCardSummaryService(userId, value.id);
  return res.status(200).json(new ApiResponse(200, summary, "Credit card summary fetched successfully"));
});

/**
 * POST /accounts/:id/repayments
 * Records an atomic credit-card repayment from an owned active same-currency bank or savings account.
 */
const recordCardRepayment = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateAccountIdQuery({ id: req.params.id });
  if (paramValidation.error) {
    const errorMessages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const { error, value } = validateCreateRepayment(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const idempotencyKey = resolveIdempotencyKey(req);
  const result = await createCardRepaymentService(userId, paramValidation.value.id, value, { idempotencyKey });
  if (result.idempotent_replay) {
    res.setHeader("Idempotent-Replay", "true");
  }

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        result,
        result.idempotent_replay ? "Credit card repayment replayed idempotently" : "Credit card repayment recorded successfully"
      )
    );
});

/**
 * POST /accounts/:id/refunds
 * Records a merchant refund against a credit-card account as a contra-expense.
 */
const recordCardRefund = asyncHandler(async (req, res) => {
  const userId = req.user.user_id;

  const paramValidation = validateAccountIdQuery({ id: req.params.id });
  if (paramValidation.error) {
    const errorMessages = paramValidation.error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const { error, value } = validateCreateCardRefund(req.body);
  if (error) {
    const errorMessages = error.details.map((d) => d.message).join(", ");
    throw new ApiError(400, `Validation error: ${errorMessages}`);
  }

  const idempotencyKey = resolveIdempotencyKey(req);
  const result = await createCardRefundService(userId, paramValidation.value.id, value, { idempotencyKey });
  if (result.idempotent_replay) {
    res.setHeader("Idempotent-Replay", "true");
  }

  return res
    .status(201)
    .json(
      new ApiResponse(
        201,
        result,
        result.idempotent_replay ? "Credit card refund replayed idempotently" : "Credit card refund recorded successfully"
      )
    );
});

export {
  getAccounts,
  getAccount,
  getCreditCardSummary,
  recordCardRepayment,
  recordCardRefund,
  createAccount,
  updateAccount,
  deleteAccount,
  syncAllAccountBalances,
  syncAccountBalance,
};
