import { randomUUID } from "node:crypto";
import { VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES } from "../constants/constants.js";
import { Account, Currency, Transaction } from "../models/index.js";
import ApiError from "../utils/ApiError.js";
import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";
import { getAmortizationGroupId } from "../utils/amortizationTransaction.js";
import { attachCreditCardMetrics } from "../utils/creditCardMetrics.js";
import {
  buildRefundMetadata,
  buildRepaymentInflowMetadata,
  buildRepaymentOutflowMetadata,
  getRefundOfTransactionId,
} from "../utils/creditCardTransaction.js";
import { executeWithIdempotency } from "../utils/idempotency.js";
import { redactTransactionLogData } from "../utils/transactionNotes.js";
import { createLog } from "./log.service.js";
import { allocateRepaymentInTransaction } from "./creditCardBilling.service.js";
import {
  applyBalanceDelta,
  computeFxSnapshot,
  lockAccountsForUpdate,
  normalizeTransactionType,
  resolveCategory,
  resolveValidatedNotes,
} from "./transaction.service.js";

function plainModel(instance) {
  return typeof instance?.get === "function" ? instance.get({ plain: true }) : { ...instance };
}

async function refreshAccountInstance(account, dbTransaction) {
  if (typeof account?.reload === "function") {
    await account.reload({ transaction: dbTransaction });
  }
}

/**
 * Record an atomic linked credit-card repayment from an active same-currency bank or savings account.
 */
export async function createCardRepayment(userId, cardAccountId, data, options = {}) {
  logger.info(
    { userId, cardAccountId, data: redactTransactionLogData(data) },
    "createCardRepayment called"
  );

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }
  if (cardAccountId === undefined || cardAccountId === null || cardAccountId === "") {
    throw new ApiError(400, "Card account ID is required");
  }

  const parsedCardId = Number(cardAccountId);
  const parsedSourceId = Number(data?.source_account_id);
  const amountMinor = Number(data?.amount_minor);
  const idempotencyKey = options.idempotencyKey || data?.idempotency_key || null;

  if (!Number.isInteger(parsedCardId) || parsedCardId <= 0) {
    throw new ApiError(400, "Card account ID must be a positive integer");
  }
  if (!Number.isInteger(parsedSourceId) || parsedSourceId <= 0) {
    throw new ApiError(400, "Source account ID must be a positive integer");
  }
  if (parsedSourceId === parsedCardId) {
    throw new ApiError(400, "Source funding account and credit card account must differ");
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new ApiError(400, "Repayment amount must be a positive integer");
  }

  const notes = resolveValidatedNotes(data.notes) ?? null;
  const timestamp = data.timestamp || new Date();
  const accountingDate = data.accounting_date ?? null;
  const allowOverpayment = Boolean(data.allow_overpayment);
  const allocationMode = String(data.allocation_mode || "auto_oldest").toLowerCase();
  const targetStatementId =
    data.statement_id !== undefined && data.statement_id !== null ? Number(data.statement_id) : null;

  if (!["auto_oldest", "statement", "unallocated"].includes(allocationMode)) {
    throw new ApiError(400, "allocation_mode must be one of: auto_oldest, statement, unallocated");
  }
  if (allocationMode === "statement" && (!Number.isInteger(targetStatementId) || targetStatementId <= 0)) {
    throw new ApiError(400, "statement_id must be a positive integer when allocation_mode is statement");
  }

  try {
    // Pre-read account currency for FX computation outside LOCK.UPDATE.
    const preCard = await Account.findOne({
      where: { account_id: parsedCardId, user_id: userId },
    });
    if (!preCard) {
      throw new ApiError(404, "Account not found");
    }
    if (String(preCard.type || "").toLowerCase() !== "credit_card") {
      throw new ApiError(400, "Target account must be a credit card");
    }

    const currency = String(preCard.currency_code || "").toUpperCase();
    const currencyExists = await Currency.findByPk(currency);
    if (!currencyExists) {
      throw new ApiError(400, "Invalid currency code");
    }

    const fxSnapshot = await computeFxSnapshot(userId, {
      amountMinor,
      currency,
      account: preCard,
      timestamp,
    });

    const payloadForHash = {
      source_account_id: parsedSourceId,
      card_account_id: parsedCardId,
      amount_minor: amountMinor,
      allow_overpayment: allowOverpayment,
      allocation_mode: allocationMode,
      statement_id: targetStatementId,
      description: data.description ?? "",
      notes,
      timestamp: data.timestamp ? new Date(data.timestamp).toISOString() : null,
      accounting_date: accountingDate ? String(accountingDate).slice(0, 10) : null,
    };

    const { replay, payload } = await executeWithIdempotency({
      userId,
      operation: "credit_card_repayment",
      targetId: parsedCardId,
      idempotencyKey,
      payloadForHash,
      executor: async (dbTransaction) => {
        const lockedAccounts = await lockAccountsForUpdate(
          userId,
          [parsedSourceId, parsedCardId],
          dbTransaction
        );
        const lockedSource = lockedAccounts.get(parsedSourceId);
        const lockedCard = lockedAccounts.get(parsedCardId);

        if (String(lockedCard.type || "").toLowerCase() !== "credit_card") {
          throw new ApiError(400, "Target account must be a credit card");
        }
        if (lockedCard.is_active === false) {
          throw new ApiError(400, "Credit card account is not active");
        }

        const sourceType = String(lockedSource.type || "").toLowerCase();
        if (!VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES.includes(sourceType)) {
          throw new ApiError(400, "Repayment funding account must be a bank or savings account");
        }
        if (lockedSource.is_active === false) {
          throw new ApiError(400, "Funding account is not active");
        }

        if (String(lockedSource.currency_code || "").toUpperCase() !== String(lockedCard.currency_code || "").toUpperCase()) {
          throw new ApiError(422, "Repayment funding account and credit card must share the same currency");
        }

        const sourceBalanceMinor = Number(lockedSource.balance_minor) || 0;
        if (sourceBalanceMinor < amountMinor) {
          throw new ApiError(422, "Insufficient funds in the selected funding account");
        }

        const cardBalanceMinor = Number(lockedCard.balance_minor) || 0;
        const outstandingDebtMinor = Math.max(0, -cardBalanceMinor);
        if (!allowOverpayment) {
          if (outstandingDebtMinor <= 0) {
            throw new ApiError(422, "Credit card has no outstanding debt to repay");
          }
          if (amountMinor > outstandingDebtMinor) {
            throw new ApiError(
              422,
              `Repayment exceeds current outstanding card debt of ${outstandingDebtMinor} minor units`
            );
          }
        }

        const transferGroupId = randomUUID();
        const outflowDescription =
          data.description && String(data.description).trim() !== ""
            ? String(data.description).trim()
            : `Repayment to ${lockedCard.name}`;

        const sourceTransaction = await Transaction.create(
          {
            user_id: userId,
            account_id: lockedSource.account_id,
            category_id: null,
            transfer_group_id: transferGroupId,
            amount_minor: amountMinor,
            currency,
            base_currency: fxSnapshot.baseCurrency,
            amount_base_minor: fxSnapshot.amountBaseMinor,
            fx_rate_id: fxSnapshot.fxRate.fx_rate_id,
            type: "transfer",
            source: "transfer",
            description: outflowDescription,
            notes,
            metadata: buildRepaymentOutflowMetadata({
              transferGroupId,
              sourceAccountId: lockedSource.account_id,
              destinationAccountId: lockedCard.account_id,
              idempotencyKey,
            }),
            timestamp,
            accounting_date: accountingDate,
          },
          { transaction: dbTransaction }
        );

        const cardTransaction = await Transaction.create(
          {
            user_id: userId,
            account_id: lockedCard.account_id,
            category_id: null,
            transfer_group_id: transferGroupId,
            amount_minor: amountMinor,
            currency,
            base_currency: fxSnapshot.baseCurrency,
            amount_base_minor: fxSnapshot.amountBaseMinor,
            fx_rate_id: fxSnapshot.fxRate.fx_rate_id,
            type: "transfer",
            source: "transfer",
            description: `Repayment from ${lockedSource.name}`,
            notes: null,
            metadata: buildRepaymentInflowMetadata({
              transferGroupId,
              primaryTransactionId: sourceTransaction.transaction_id,
              sourceAccountId: lockedSource.account_id,
              destinationAccountId: lockedCard.account_id,
            }),
            timestamp,
            accounting_date: accountingDate,
          },
          { transaction: dbTransaction }
        );

        await applyBalanceDelta(lockedSource, -amountMinor, dbTransaction);
        await applyBalanceDelta(lockedCard, amountMinor, dbTransaction);
        await refreshAccountInstance(lockedSource, dbTransaction);
        await refreshAccountInstance(lockedCard, dbTransaction);

        const allocationSummary = await allocateRepaymentInTransaction({
          userId,
          cardAccountId: lockedCard.account_id,
          repaymentTransactionId: cardTransaction.transaction_id,
          transferGroupId,
          amountMinor,
          allocationMode,
          targetStatementId,
          dbTransaction,
        });

        const updatedSource = plainModel(lockedSource);
        const updatedCard = attachCreditCardMetrics(lockedCard);

        return {
          statusCode: 201,
          transferGroupId,
          payload: {
            repayment_group_id: transferGroupId,
            source_transaction: plainModel(sourceTransaction),
            card_transaction: plainModel(cardTransaction),
            source_account: updatedSource,
            card_account: updatedCard,
            allocation_summary: allocationSummary,
            idempotent_replay: false,
          },
        };
      },
    });

    if (!replay) {
      try {
        void createLog({
          user_id: userId,
          log_type: "audit",
          action: "credit_card_repayment",
          entity: "account",
          entity_id: parsedCardId,
          message: "Credit card repayment recorded",
          details: {
            repayment_group_id: payload.repayment_group_id,
            source_account_id: parsedSourceId,
            card_account_id: parsedCardId,
            amount_minor: amountMinor,
            allocation_mode: payload.allocation_summary?.allocation_mode ?? allocationMode,
            allocated_total_minor: payload.allocation_summary?.allocated_total_minor ?? 0,
            unallocated_minor: payload.allocation_summary?.unallocated_minor ?? amountMinor,
          },
        });
      } catch {
        // Non-blocking audit log
      }
    }

    return {
      ...payload,
      idempotent_replay: replay,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error processing credit card repayment", 500);
  }
}

/**
 * Record a merchant refund on an owned active credit-card account as a contra-expense (`type = "refund"`).
 */
export async function createCardRefund(userId, cardAccountId, data, options = {}) {
  logger.info(
    { userId, cardAccountId, data: redactTransactionLogData(data) },
    "createCardRefund called"
  );

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }
  if (cardAccountId === undefined || cardAccountId === null || cardAccountId === "") {
    throw new ApiError(400, "Card account ID is required");
  }

  const parsedCardId = Number(cardAccountId);
  const amountMinor = Number(data?.amount_minor);
  const originalTransactionId =
    data?.original_transaction_id != null ? Number(data.original_transaction_id) : null;
  const idempotencyKey = options.idempotencyKey || data?.idempotency_key || null;

  if (!Number.isInteger(parsedCardId) || parsedCardId <= 0) {
    throw new ApiError(400, "Card account ID must be a positive integer");
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new ApiError(400, "Refund amount must be a positive integer");
  }

  const notes = resolveValidatedNotes(data.notes) ?? null;
  const timestamp = data.timestamp || new Date();
  const accountingDate = data.accounting_date ?? null;

  try {
    const preCard = await Account.findOne({
      where: { account_id: parsedCardId, user_id: userId },
    });
    if (!preCard) {
      throw new ApiError(404, "Account not found");
    }
    if (String(preCard.type || "").toLowerCase() !== "credit_card") {
      throw new ApiError(400, "Target account must be a credit card");
    }

    const currency = String(preCard.currency_code || "").toUpperCase();
    const currencyExists = await Currency.findByPk(currency);
    if (!currencyExists) {
      throw new ApiError(400, "Invalid currency code");
    }

    const fxSnapshot = await computeFxSnapshot(userId, {
      amountMinor,
      currency,
      account: preCard,
      timestamp,
    });

    const payloadForHash = {
      card_account_id: parsedCardId,
      original_transaction_id: originalTransactionId,
      category_id: data.category_id != null ? Number(data.category_id) : null,
      amount_minor: amountMinor,
      description: data.description ?? "",
      notes,
      timestamp: data.timestamp ? new Date(data.timestamp).toISOString() : null,
      accounting_date: accountingDate ? String(accountingDate).slice(0, 10) : null,
    };

    const { replay, payload } = await executeWithIdempotency({
      userId,
      operation: "credit_card_refund",
      targetId: parsedCardId,
      idempotencyKey,
      payloadForHash,
      executor: async (dbTransaction) => {
        const lockedAccounts = await lockAccountsForUpdate(userId, [parsedCardId], dbTransaction);
        const lockedCard = lockedAccounts.get(parsedCardId);

        if (String(lockedCard.type || "").toLowerCase() !== "credit_card") {
          throw new ApiError(400, "Target account must be a credit card");
        }
        if (lockedCard.is_active === false) {
          throw new ApiError(400, "Credit card account is not active");
        }

        let resolvedCategoryId = data.category_id != null ? Number(data.category_id) : null;
        let originalTx = null;
        let cumulativeRefundedMinor = amountMinor;

        if (originalTransactionId != null) {
          originalTx = await Transaction.findOne({
            where: { transaction_id: originalTransactionId, user_id: userId },
            transaction: dbTransaction,
          });
          if (!originalTx) {
            throw new ApiError(404, "Original purchase transaction not found");
          }
          if (Number(originalTx.account_id) !== parsedCardId) {
            throw new ApiError(400, "Original purchase does not belong to this credit card");
          }
          if (normalizeTransactionType(originalTx.type) !== "expense") {
            throw new ApiError(400, "Linked refund must reference a credit card purchase expense");
          }
          if (getAmortizationGroupId(originalTx)) {
            throw new ApiError(
              400,
              "Spread (amortized) expenses cannot be refunded via linked refund. Delete the amortized series or record a standalone refund."
            );
          }

          const existingCardRefunds = await Transaction.findAll({
            where: {
              user_id: userId,
              account_id: parsedCardId,
              type: "refund",
            },
            attributes: ["transaction_id", "amount_minor", "metadata"],
            transaction: dbTransaction,
          });

          const alreadyRefundedMinor = (existingCardRefunds || [])
            .filter((row) => getRefundOfTransactionId(row) === originalTransactionId)
            .reduce((sum, row) => sum + (Number(row.amount_minor) || 0), 0);

          const maxRefundableMinor = Number(originalTx.amount_minor) || 0;
          cumulativeRefundedMinor = alreadyRefundedMinor + amountMinor;
          if (cumulativeRefundedMinor > maxRefundableMinor) {
            throw new ApiError(
              422,
              `Cumulative refunds (${cumulativeRefundedMinor}) cannot exceed original purchase amount (${maxRefundableMinor})`
            );
          }

          if (resolvedCategoryId == null) {
            resolvedCategoryId = Number(originalTx.category_id);
          }
        }

        if (resolvedCategoryId == null) {
          throw new ApiError(400, "category_id is required for credit card refunds");
        }

        const category = await resolveCategory(userId, resolvedCategoryId, dbTransaction);
        if (category.type && normalizeTransactionType(category.type) !== "expense") {
          throw new ApiError(400, "Refund category must be an expense category");
        }

        const refundDescription =
          data.description && String(data.description).trim() !== ""
            ? String(data.description).trim()
            : originalTx?.description
              ? `Refund: ${originalTx.description}`
              : "Card refund";

        const refundTx = await Transaction.create(
          {
            user_id: userId,
            account_id: lockedCard.account_id,
            category_id: resolvedCategoryId,
            amount_minor: amountMinor,
            currency,
            base_currency: fxSnapshot.baseCurrency,
            amount_base_minor: fxSnapshot.amountBaseMinor,
            fx_rate_id: fxSnapshot.fxRate.fx_rate_id,
            type: "refund",
            source: "manual",
            description: refundDescription,
            notes,
            metadata: buildRefundMetadata({ originalTransactionId }),
            timestamp,
            accounting_date: accountingDate,
          },
          { transaction: dbTransaction }
        );

        await applyBalanceDelta(lockedCard, amountMinor, dbTransaction);
        await refreshAccountInstance(lockedCard, dbTransaction);

        return {
          statusCode: 201,
          transferGroupId: null,
          payload: {
            refund_transaction: plainModel(refundTx),
            card_account: attachCreditCardMetrics(lockedCard),
            original_transaction_refunded_minor: originalTransactionId != null ? cumulativeRefundedMinor : null,
            idempotent_replay: false,
          },
        };
      },
    });

    if (!replay) {
      try {
        void createLog({
          user_id: userId,
          log_type: "audit",
          action: "credit_card_refund",
          entity: "account",
          entity_id: parsedCardId,
          message: "Credit card refund recorded",
          details: {
            card_account_id: parsedCardId,
            original_transaction_id: originalTransactionId,
            amount_minor: amountMinor,
          },
        });
      } catch {
        // Non-blocking audit log
      }
    }

    return {
      ...payload,
      idempotent_replay: replay,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error processing credit card refund", 500);
  }
}
