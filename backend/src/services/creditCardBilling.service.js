import { Op } from "sequelize";
import { VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES } from "../constants/constants.js";
import { sequelize } from "../db/sequelize.js";
import {
  Account,
  Category,
  CreditCardStatement,
  CreditCardStatementAllocation,
  Currency,
  Transaction,
} from "../models/index.js";
import ApiError from "../utils/ApiError.js";
import { normalizeTransactionType } from "../utils/accountBalance.js";
import { attachCreditCardMetrics } from "../utils/creditCardMetrics.js";
import {
  analyzeStatementDiscrepancy,
  buildBillingInsightsForOverview,
  computeAllocationPlan,
  computeCardBillingSummary,
  computeCycleLedgerSummary,
  enrichStatementRecord,
  resolveMovementDateKey,
  toUtcDateOnly,
} from "../utils/creditCardBilling.js";
import { isRefundTransaction, isRepaymentInflow } from "../utils/creditCardTransaction.js";
import { getTransactionMetadata } from "../utils/savingsTransaction.js";
import {
  normalizeAndValidateTransactionNotes,
  redactTransactionLogData,
} from "../utils/transactionNotes.js";
import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";
import { createLog } from "./log.service.js";

function resolveValidatedNotes(rawNotes) {
  if (rawNotes === undefined) return undefined;
  const { canonical, error } = normalizeAndValidateTransactionNotes(rawNotes);
  if (error) {
    throw new ApiError(400, error);
  }
  return canonical;
}

const currencyInclude = { model: Currency, as: "currency", attributes: ["code", "name", "symbol", "minor_unit"] };

function plainModel(instance) {
  return typeof instance?.get === "function" ? instance.get({ plain: true }) : { ...instance };
}

function getLockOptions(dbTransaction) {
  return dbTransaction?.LOCK?.UPDATE ? { lock: dbTransaction.LOCK.UPDATE } : {};
}

async function writeBillingAuditLog(params) {
  try {
    await createLog(params);
  } catch (err) {
    logger.warn({ err, action: params?.action }, "Non-critical credit-card billing audit log failed");
  }
}

function resolveDefaultAsOfDate(explicitAsOf) {
  return toUtcDateOnly(explicitAsOf) || toUtcDateOnly(new Date());
}

/**
 * Verify that `cardAccountId` belongs to `userId` and is a `credit_card`.
 */
async function assertOwnedCreditCard(userId, cardAccountId, { transaction = null, lock = false } = {}) {
  const parsedId = Number(cardAccountId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw new ApiError(400, "Account ID must be a positive integer");
  }

  const lockOpt = lock ? getLockOptions(transaction) : {};
  const card = await Account.findOne({
    where: { account_id: parsedId, user_id: userId },
    ...(transaction ? {} : { include: [currencyInclude] }),
    ...(transaction ? { transaction } : {}),
    ...lockOpt,
  });

  if (!card) {
    throw new ApiError(404, "Account not found");
  }
  if (String(card.type || "").toLowerCase() !== "credit_card") {
    throw new ApiError(400, "Statements and billing cycles are supported only on credit card accounts");
  }
  return card;
}

function validateMergedStatementConstraints({ period_start, period_end, statement_date, due_date, billed_amount_minor, minimum_due_minor }) {
  if (period_start > period_end) {
    throw new ApiError(400, "Billing period start date must be on or before period end date");
  }
  if (statement_date < period_end) {
    throw new ApiError(400, "Statement issue date must be on or after period end date");
  }
  if (due_date < statement_date) {
    throw new ApiError(400, "Payment due date must be on or after statement issue date");
  }
  if (!Number.isInteger(billed_amount_minor) || billed_amount_minor < 0) {
    throw new ApiError(400, "Issued statement amount must be a non-negative integer in minor units");
  }
  if (minimum_due_minor != null) {
    if (!Number.isInteger(minimum_due_minor) || minimum_due_minor < 0) {
      throw new ApiError(400, "Minimum due must be a non-negative integer in minor units");
    }
    if (minimum_due_minor > billed_amount_minor) {
      throw new ApiError(400, "Minimum due cannot exceed the issued statement amount");
    }
  }
}

function findOverlappingStatement(existingStatements, periodStart, periodEnd, excludeStatementId = null) {
  for (const stmt of existingStatements || []) {
    if (excludeStatementId != null && Number(stmt.statement_id) === Number(excludeStatementId)) {
      continue;
    }
    const existingStart = toUtcDateOnly(stmt.period_start);
    const existingEnd = toUtcDateOnly(stmt.period_end);
    if (!existingStart || !existingEnd) continue;
    if (periodStart <= existingEnd && periodEnd >= existingStart) {
      return stmt;
    }
  }
  return null;
}

/**
 * Load statements, allocations, and card ledger rows to compute enriched statement state cleanly.
 */
async function buildEnrichedStatementsForCard(
  userId,
  cardAccountId,
  { asOfDate = null, cardTransactions = null, transaction = null } = {}
) {
  const effectiveAsOf = resolveDefaultAsOfDate(asOfDate);
  const txOpt = transaction ? { transaction } : {};

  const rawStatements = await CreditCardStatement.findAll({
    where: { user_id: userId, account_id: cardAccountId },
    order: [
      ["period_end", "ASC"],
      ["statement_date", "ASC"],
      ["statement_id", "ASC"],
    ],
    ...txOpt,
  });

  const statementIds = (rawStatements || []).map((s) => Number(s.statement_id)).filter((id) => id > 0);
  const allocations =
    statementIds.length > 0
      ? await CreditCardStatementAllocation.findAll({
          where: {
            user_id: userId,
            statement_id: { [Op.in]: statementIds },
          },
          order: [["allocation_id", "ASC"]],
          ...txOpt,
        })
      : [];

  const allocationsByStatementId = new Map();
  for (const alloc of allocations || []) {
    const plainAlloc = plainModel(alloc);
    const sid = Number(plainAlloc.statement_id);
    if (!allocationsByStatementId.has(sid)) {
      allocationsByStatementId.set(sid, []);
    }
    allocationsByStatementId.get(sid).push(plainAlloc);
  }

  const loadedTxs =
    cardTransactions ||
    (await Transaction.findAll({
      where: { user_id: userId, account_id: cardAccountId },
      attributes: ["transaction_id", "type", "amount_minor", "timestamp", "accounting_date", "metadata", "deleted_at"],
      ...txOpt,
      raw: true,
    }));

  // Evaluate oldest-to-newest so we track cumulative prior unpaid remaining when detecting carried-forward mismatches.
  let priorOpenRemainingMinor = 0;
  const enrichedChronological = [];
  for (const stmt of rawStatements || []) {
    const sid = Number(stmt.statement_id);
    const stmtAllocs = allocationsByStatementId.get(sid) || [];
    const enriched = enrichStatementRecord(stmt, stmtAllocs, loadedTxs, {
      asOfDate: effectiveAsOf,
      priorOpenRemainingMinor,
    });
    enrichedChronological.push(enriched);
    priorOpenRemainingMinor += enriched.remaining_amount_minor;
  }

  const enrichedDescending = [...enrichedChronological].sort((a, b) => {
    const endCmp = String(b.period_end).localeCompare(String(a.period_end));
    if (endCmp !== 0) return endCmp;
    const stmtCmp = String(b.statement_date).localeCompare(String(a.statement_date));
    if (stmtCmp !== 0) return stmtCmp;
    return Number(b.statement_id) - Number(a.statement_id);
  });

  return {
    rawStatements: rawStatements || [],
    allocationsByStatementId,
    enrichedStatements: enrichedDescending,
    cardTransactions: loadedTxs,
    asOfDate: effectiveAsOf,
  };
}

/**
 * Shared helper for billing summary on one card (used by statement endpoints and credit-summary).
 */
export async function fetchCreditCardBillingState(
  userId,
  cardOrId,
  { asOfDate = null, cardTransactions = null, transaction = null } = {}
) {
  const card =
    typeof cardOrId === "object" && cardOrId?.account_id
      ? cardOrId
      : await assertOwnedCreditCard(userId, cardOrId, { transaction });

  const attachedCard = attachCreditCardMetrics(card);
  const { enrichedStatements, cardTransactions: loadedTxs, asOfDate: resolvedAsOf } =
    await buildEnrichedStatementsForCard(userId, attachedCard.account_id, {
      asOfDate,
      cardTransactions,
      transaction,
    });

  const billingSummary = computeCardBillingSummary({
    card: attachedCard,
    enrichedStatements,
    cardTransactions: loadedTxs,
    asOfDate: resolvedAsOf,
  });

  const decoratedOpen = (billingSummary.unpaid_statements || []).map((stmt) => ({
    ...stmt,
    account_name: attachedCard.name,
  }));
  const decoratedAll = enrichedStatements.map((stmt) => ({
    ...stmt,
    account_name: attachedCard.name,
  }));

  const insights = buildBillingInsightsForOverview({
    currencyCode: attachedCard.currency_code,
    openStatements: decoratedOpen,
    allStatements: decoratedAll,
    liquidFundingBalanceMinor: billingSummary.total_unpaid_billed_minor,
    totalUnpaidBilledMinor: billingSummary.total_unpaid_billed_minor,
  }).filter((item) => item.id !== "commitment_coverage_gap");

  return {
    card: attachedCard,
    enrichedStatements: decoratedAll,
    billingSummary,
    insights,
  };
}

/**
 * Preview PocketPal's recorded cycle net activity and any discrepancy before manually saving a statement.
 */
export async function previewStatementCycleCheck(userId, cardAccountId, { period_start, period_end, billed_amount_minor }) {
  logger.info({ userId, cardAccountId, period_start, period_end }, "previewStatementCycleCheck called");

  if (!userId) throw new ApiError(400, "User ID is required");

  try {
    const card = await assertOwnedCreditCard(userId, cardAccountId);
    const startKey = toUtcDateOnly(period_start);
    const endKey = toUtcDateOnly(period_end);
    if (!startKey || !endKey || startKey > endKey) {
      throw new ApiError(400, "Invalid billing period dates");
    }

    const { enrichedStatements, cardTransactions } = await buildEnrichedStatementsForCard(userId, card.account_id);
    const overlapping = findOverlappingStatement(enrichedStatements, startKey, endKey);

    const priorOpenRemainingMinor = enrichedStatements
      .filter((stmt) => toUtcDateOnly(stmt.period_end) < startKey && stmt.remaining_amount_minor > 0)
      .reduce((sum, stmt) => sum + stmt.remaining_amount_minor, 0);

    const cycle = computeCycleLedgerSummary(cardTransactions, startKey, endKey, priorOpenRemainingMinor);
    const billedCandidate =
      billed_amount_minor !== undefined && billed_amount_minor !== null
        ? Number(billed_amount_minor)
        : Math.max(0, cycle.ledger_cycle_net_minor);

    const discrepancy = analyzeStatementDiscrepancy({
      billedAmountMinor: billedCandidate,
      ledgerCycleNetMinor: cycle.ledger_cycle_net_minor,
      priorOpenRemainingMinor,
      txCount: cycle.tx_count,
    });

    return {
      card_account_id: card.account_id,
      currency_code: card.currency_code,
      period_start: startKey,
      period_end: endKey,
      has_overlap_conflict: Boolean(overlapping),
      conflicting_statement: overlapping
        ? {
            statement_id: overlapping.statement_id,
            period_start: overlapping.period_start,
            period_end: overlapping.period_end,
          }
        : null,
      ...cycle,
      billed_amount_minor: billedCandidate,
      ...discrepancy,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error previewing credit card statement cycle check", 500);
  }
}

/**
 * List recorded statements and billing summary for one user-owned credit card.
 */
export async function listCardStatements(userId, cardAccountId, { include_paid = true, as_of = null } = {}) {
  logger.info({ userId, cardAccountId, include_paid }, "listCardStatements called");

  if (!userId) throw new ApiError(400, "User ID is required");

  try {
    const { card, enrichedStatements, billingSummary, insights } = await fetchCreditCardBillingState(
      userId,
      cardAccountId,
      { asOfDate: as_of }
    );

    const filteredItems = include_paid
      ? enrichedStatements
      : enrichedStatements.filter((stmt) => stmt.remaining_amount_minor > 0);

    return {
      card,
      billing_summary: billingSummary,
      latest_statement: billingSummary.latest_statement,
      upcoming_due: billingSummary.upcoming_due,
      items: filteredItems,
      insights,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching credit card statements", 500);
  }
}

/**
 * Fetch detailed breakdown for one credit-card statement: allocations + cycle transactions.
 */
export async function getStatementDetail(userId, cardAccountId, statementId, { as_of = null } = {}) {
  logger.info({ userId, cardAccountId, statementId }, "getStatementDetail called");

  if (!userId) throw new ApiError(400, "User ID is required");
  const parsedStmtId = Number(statementId);
  if (!Number.isInteger(parsedStmtId) || parsedStmtId <= 0) {
    throw new ApiError(400, "Statement ID must be a positive integer");
  }

  try {
    const card = await assertOwnedCreditCard(userId, cardAccountId);
    const fullTxs = await Transaction.findAll({
      where: { user_id: userId, account_id: card.account_id },
      include: [{ model: Category, as: "category", attributes: ["category_id", "name", "type", "icon_key"] }],
      order: [
        ["timestamp", "DESC"],
        ["transaction_id", "DESC"],
      ],
    });
    const plainTxs = (fullTxs || []).map(plainModel);

    const { enrichedStatements, allocationsByStatementId, billingSummary } =
      await (async () => {
        const state = await buildEnrichedStatementsForCard(userId, card.account_id, {
          asOfDate: as_of,
          cardTransactions: plainTxs,
        });
        const summary = computeCardBillingSummary({
          card: attachCreditCardMetrics(card),
          enrichedStatements: state.enrichedStatements,
          cardTransactions: plainTxs,
          asOfDate: state.asOfDate,
        });
        return {
          enrichedStatements: state.enrichedStatements,
          allocationsByStatementId: state.allocationsByStatementId,
          billingSummary: summary,
        };
      })();

    const targetStatement = enrichedStatements.find((stmt) => Number(stmt.statement_id) === parsedStmtId);
    if (!targetStatement) {
      throw new ApiError(404, "Credit card statement not found");
    }

    const rawAllocs = allocationsByStatementId.get(parsedStmtId) || [];
    const repayTxById = new Map(plainTxs.map((tx) => [Number(tx.transaction_id), tx]));

    const sourceAccountIds = [
      ...new Set(
        rawAllocs
          .map((alloc) => {
            const tx = repayTxById.get(Number(alloc.repayment_transaction_id));
            return getTransactionMetadata(tx)?.source_account_id;
          })
          .filter((id) => Number.isInteger(Number(id)) && Number(id) > 0)
          .map(Number)
      ),
    ];

    const sourceAccounts =
      sourceAccountIds.length > 0
        ? await Account.findAll({
            where: { user_id: userId, account_id: { [Op.in]: sourceAccountIds } },
            attributes: ["account_id", "name", "account_number_last4"],
            raw: true,
          })
        : [];
    const sourceAccountById = new Map((sourceAccounts || []).map((a) => [Number(a.account_id), a]));

    const allocations = rawAllocs.map((alloc) => {
      const tx = repayTxById.get(Number(alloc.repayment_transaction_id));
      const meta = getTransactionMetadata(tx);
      const srcAcc = meta?.source_account_id ? sourceAccountById.get(Number(meta.source_account_id)) : null;
      return {
        ...alloc,
        allocated_amount_minor: Number(alloc.allocated_amount_minor) || 0,
        repayment_timestamp: tx?.timestamp ?? null,
        repayment_accounting_date: tx?.accounting_date ?? null,
        repayment_total_amount_minor: tx ? Number(tx.amount_minor) || 0 : null,
        repayment_description: tx?.description ?? "",
        source_account_id: srcAcc?.account_id ?? (meta?.source_account_id ? Number(meta.source_account_id) : null),
        source_account_name: srcAcc?.name ?? null,
      };
    });

    const pStart = toUtcDateOnly(targetStatement.period_start);
    const pEnd = toUtcDateOnly(targetStatement.period_end);
    const cycleTransactions = plainTxs.filter((tx) => {
      const dateKey = resolveMovementDateKey(tx);
      if (!dateKey || !pStart || !pEnd) return false;
      if (dateKey < pStart || dateKey > pEnd) return false;
      const nType = normalizeTransactionType(tx.type);
      return nType === "expense" || isRefundTransaction(tx) || isRepaymentInflow(tx);
    });

    return {
      card: attachCreditCardMetrics(card),
      statement: targetStatement,
      allocations,
      cycle_transactions: cycleTransactions,
      billing_summary: billingSummary,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching credit card statement details", 500);
  }
}

/**
 * Create a balance-neutral manual credit card statement.
 */
export async function createStatement(userId, cardAccountId, data) {
  logger.info(
    { userId, cardAccountId, data: redactTransactionLogData(data) },
    "createStatement called"
  );

  if (!userId) throw new ApiError(400, "User ID is required");

  const notes = data?.notes !== undefined ? resolveValidatedNotes(data.notes) ?? null : null;

  try {
    const result = await sequelize.transaction(async (dbTransaction) => {
      const lockedCard = await assertOwnedCreditCard(userId, cardAccountId, {
        transaction: dbTransaction,
        lock: true,
      });

      const periodStart = toUtcDateOnly(data.period_start);
      const periodEnd = toUtcDateOnly(data.period_end);
      const statementDate = toUtcDateOnly(data.statement_date);
      const dueDate = toUtcDateOnly(data.due_date);
      const billedMinor = Number(data.billed_amount_minor);
      const minimumDueMinor =
        data.minimum_due_minor !== undefined && data.minimum_due_minor !== null
          ? Number(data.minimum_due_minor)
          : null;

      validateMergedStatementConstraints({
        period_start: periodStart,
        period_end: periodEnd,
        statement_date: statementDate,
        due_date: dueDate,
        billed_amount_minor: billedMinor,
        minimum_due_minor: minimumDueMinor,
      });

      const existingStatements = await CreditCardStatement.findAll({
        where: { user_id: userId, account_id: lockedCard.account_id },
        transaction: dbTransaction,
        ...getLockOptions(dbTransaction),
      });

      const overlapping = findOverlappingStatement(existingStatements, periodStart, periodEnd);
      if (overlapping) {
        throw new ApiError(
          409,
          `Statement period overlaps an existing statement (${toUtcDateOnly(overlapping.period_start)} to ${toUtcDateOnly(overlapping.period_end)})`
        );
      }

      const cardTxs = await Transaction.findAll({
        where: { user_id: userId, account_id: lockedCard.account_id },
        attributes: ["transaction_id", "type", "amount_minor", "timestamp", "accounting_date", "metadata", "deleted_at"],
        transaction: dbTransaction,
        raw: true,
      });

      const cycle = computeCycleLedgerSummary(cardTxs, periodStart, periodEnd);
      const discrepancy = analyzeStatementDiscrepancy({
        billedAmountMinor: billedMinor,
        ledgerCycleNetMinor: cycle.ledger_cycle_net_minor,
        txCount: cycle.tx_count,
      });

      const created = await CreditCardStatement.create(
        {
          user_id: userId,
          account_id: lockedCard.account_id,
          currency_code: String(lockedCard.currency_code || "").toUpperCase(),
          period_start: periodStart,
          period_end: periodEnd,
          statement_date: statementDate,
          due_date: dueDate,
          billed_amount_minor: billedMinor,
          minimum_due_minor: minimumDueMinor,
          ledger_cycle_net_minor: cycle.ledger_cycle_net_minor,
          discrepancy_minor: discrepancy.discrepancy_minor,
          source: "manual",
          notes,
        },
        { transaction: dbTransaction }
      );

      const state = await fetchCreditCardBillingState(userId, lockedCard, {
        cardTransactions: cardTxs,
        transaction: dbTransaction,
      });
      const enrichedCreated =
        state.enrichedStatements.find((s) => Number(s.statement_id) === Number(created.statement_id)) ||
        plainModel(created);

      return {
        card: state.card,
        statement: enrichedCreated,
        billing_summary: state.billingSummary,
      };
    });

    await writeBillingAuditLog({
      user_id: userId,
      log_type: "audit",
      action: "credit_card_statement_create",
      entity: "credit_card_statement",
      entity_id: result.statement.statement_id,
      message: "Manual credit card statement recorded",
      details: {
        account_id: result.card.account_id,
        period_start: result.statement.period_start,
        period_end: result.statement.period_end,
        billed_amount_minor: result.statement.billed_amount_minor,
        reconciliation_status: result.statement.reconciliation_status,
      },
    });

    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error creating credit card statement", 500);
  }
}

/**
 * Safely edit statement metadata/amounts (disallows overlap & billed_amount < allocated payments). Balance-neutral.
 */
export async function updateStatement(userId, cardAccountId, statementId, data) {
  logger.info(
    { userId, cardAccountId, statementId, data: redactTransactionLogData(data) },
    "updateStatement called"
  );

  if (!userId) throw new ApiError(400, "User ID is required");
  const parsedStmtId = Number(statementId);
  if (!Number.isInteger(parsedStmtId) || parsedStmtId <= 0) {
    throw new ApiError(400, "Statement ID must be a positive integer");
  }

  const nextNotes = data?.notes !== undefined ? resolveValidatedNotes(data.notes) ?? null : undefined;

  try {
    const result = await sequelize.transaction(async (dbTransaction) => {
      const lockedCard = await assertOwnedCreditCard(userId, cardAccountId, {
        transaction: dbTransaction,
        lock: true,
      });

      const target = await CreditCardStatement.findOne({
        where: {
          statement_id: parsedStmtId,
          user_id: userId,
          account_id: lockedCard.account_id,
        },
        transaction: dbTransaction,
        ...getLockOptions(dbTransaction),
      });

      if (!target) {
        throw new ApiError(404, "Credit card statement not found");
      }

      const periodStart =
        data.period_start !== undefined ? toUtcDateOnly(data.period_start) : toUtcDateOnly(target.period_start);
      const periodEnd =
        data.period_end !== undefined ? toUtcDateOnly(data.period_end) : toUtcDateOnly(target.period_end);
      const statementDate =
        data.statement_date !== undefined ? toUtcDateOnly(data.statement_date) : toUtcDateOnly(target.statement_date);
      const dueDate =
        data.due_date !== undefined ? toUtcDateOnly(data.due_date) : toUtcDateOnly(target.due_date);
      const billedMinor =
        data.billed_amount_minor !== undefined ? Number(data.billed_amount_minor) : Number(target.billed_amount_minor);
      const minimumDueMinor =
        data.minimum_due_minor !== undefined
          ? data.minimum_due_minor === null
            ? null
            : Number(data.minimum_due_minor)
          : target.minimum_due_minor != null
            ? Number(target.minimum_due_minor)
            : null;

      validateMergedStatementConstraints({
        period_start: periodStart,
        period_end: periodEnd,
        statement_date: statementDate,
        due_date: dueDate,
        billed_amount_minor: billedMinor,
        minimum_due_minor: minimumDueMinor,
      });

      const existingStatements = await CreditCardStatement.findAll({
        where: { user_id: userId, account_id: lockedCard.account_id },
        transaction: dbTransaction,
        ...getLockOptions(dbTransaction),
      });
      const overlapping = findOverlappingStatement(existingStatements, periodStart, periodEnd, parsedStmtId);
      if (overlapping) {
        throw new ApiError(
          409,
          `Statement period overlaps an existing statement (${toUtcDateOnly(overlapping.period_start)} to ${toUtcDateOnly(overlapping.period_end)})`
        );
      }

      const existingAllocations = await CreditCardStatementAllocation.findAll({
        where: { user_id: userId, statement_id: parsedStmtId },
        transaction: dbTransaction,
      });
      const allocatedMinor = (existingAllocations || []).reduce(
        (sum, alloc) => sum + (Number(alloc.allocated_amount_minor) || 0),
        0
      );

      if (billedMinor < allocatedMinor) {
        throw new ApiError(
          409,
          `Cannot reduce issued statement amount below already allocated repayments (${allocatedMinor} minor units)`
        );
      }

      const cardTxs = await Transaction.findAll({
        where: { user_id: userId, account_id: lockedCard.account_id },
        attributes: ["transaction_id", "type", "amount_minor", "timestamp", "accounting_date", "metadata", "deleted_at"],
        transaction: dbTransaction,
        raw: true,
      });
      const cycle = computeCycleLedgerSummary(cardTxs, periodStart, periodEnd);
      const discrepancy = analyzeStatementDiscrepancy({
        billedAmountMinor: billedMinor,
        ledgerCycleNetMinor: cycle.ledger_cycle_net_minor,
        txCount: cycle.tx_count,
      });

      const updateFields = {
        period_start: periodStart,
        period_end: periodEnd,
        statement_date: statementDate,
        due_date: dueDate,
        billed_amount_minor: billedMinor,
        minimum_due_minor: minimumDueMinor,
        ledger_cycle_net_minor: cycle.ledger_cycle_net_minor,
        discrepancy_minor: discrepancy.discrepancy_minor,
      };
      if (nextNotes !== undefined) {
        updateFields.notes = nextNotes;
      }

      await target.update(updateFields, { transaction: dbTransaction });

      const state = await fetchCreditCardBillingState(userId, lockedCard, {
        cardTransactions: cardTxs,
        transaction: dbTransaction,
      });
      const updatedStatement =
        state.enrichedStatements.find((s) => Number(s.statement_id) === parsedStmtId) || plainModel(target);

      return {
        card: state.card,
        statement: updatedStatement,
        billing_summary: state.billingSummary,
      };
    });

    await writeBillingAuditLog({
      user_id: userId,
      log_type: "audit",
      action: "credit_card_statement_update",
      entity: "credit_card_statement",
      entity_id: parsedStmtId,
      message: "Credit card statement updated",
      details: {
        account_id: result.card.account_id,
        billed_amount_minor: result.statement.billed_amount_minor,
        remaining_amount_minor: result.statement.remaining_amount_minor,
      },
    });

    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error updating credit card statement", 500);
  }
}

/**
 * Balance-neutral soft deletion of a credit card statement and cleanup of its allocation rows.
 * Linked Phase 2 repayment transactions and account balances remain intact.
 */
export async function deleteStatement(userId, cardAccountId, statementId) {
  logger.info({ userId, cardAccountId, statementId }, "deleteStatement called");

  if (!userId) throw new ApiError(400, "User ID is required");
  const parsedStmtId = Number(statementId);
  if (!Number.isInteger(parsedStmtId) || parsedStmtId <= 0) {
    throw new ApiError(400, "Statement ID must be a positive integer");
  }

  try {
    const result = await sequelize.transaction(async (dbTransaction) => {
      const lockedCard = await assertOwnedCreditCard(userId, cardAccountId, {
        transaction: dbTransaction,
        lock: true,
      });

      const target = await CreditCardStatement.findOne({
        where: {
          statement_id: parsedStmtId,
          user_id: userId,
          account_id: lockedCard.account_id,
        },
        transaction: dbTransaction,
        ...getLockOptions(dbTransaction),
      });

      if (!target) {
        throw new ApiError(404, "Credit card statement not found");
      }

      const unlinkedCount = await CreditCardStatementAllocation.destroy({
        where: {
          user_id: userId,
          statement_id: parsedStmtId,
        },
        transaction: dbTransaction,
      });

      await target.destroy({ transaction: dbTransaction });

      const state = await fetchCreditCardBillingState(userId, lockedCard, {
        transaction: dbTransaction,
      });

      return {
        deleted_statement_id: parsedStmtId,
        unlinked_allocations_count: Number(unlinkedCount) || 0,
        billing_summary: state.billingSummary,
      };
    });

    await writeBillingAuditLog({
      user_id: userId,
      log_type: "audit",
      action: "credit_card_statement_delete",
      entity: "credit_card_statement",
      entity_id: parsedStmtId,
      message: "Credit card statement deleted (ledger balances preserved)",
      details: {
        deleted_statement_id: parsedStmtId,
        unlinked_allocations_count: result.unlinked_allocations_count,
      },
    });

    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error deleting credit card statement", 500);
  }
}

/**
 * Allocate a newly created Phase 2 card repayment inflow leg inside the repayment DB transaction.
 */
export async function allocateRepaymentInTransaction({
  userId,
  cardAccountId,
  repaymentTransactionId,
  transferGroupId,
  amountMinor,
  allocationMode = "auto_oldest",
  targetStatementId = null,
  dbTransaction,
}) {
  const mode = String(allocationMode || "auto_oldest").toLowerCase();
  if (mode === "unallocated") {
    return {
      allocation_mode: "unallocated",
      allocated_total_minor: 0,
      unallocated_minor: Number(amountMinor) || 0,
      allocations: [],
    };
  }

  const lockedStatements = await CreditCardStatement.findAll({
    where: {
      user_id: userId,
      account_id: cardAccountId,
    },
    order: [
      ["due_date", "ASC"],
      ["statement_date", "ASC"],
      ["statement_id", "ASC"],
    ],
    transaction: dbTransaction,
    ...getLockOptions(dbTransaction),
  });

  if (mode === "statement") {
    const matchedTarget = (lockedStatements || []).find(
      (s) => Number(s.statement_id) === Number(targetStatementId)
    );
    if (!matchedTarget) {
      throw new ApiError(404, "Target credit card statement not found");
    }
  }

  if (!lockedStatements || lockedStatements.length === 0) {
    return {
      allocation_mode: mode,
      allocated_total_minor: 0,
      unallocated_minor: Number(amountMinor) || 0,
      allocations: [],
    };
  }

  const stmtIds = lockedStatements.map((s) => Number(s.statement_id));
  const existingAllocations = await CreditCardStatementAllocation.findAll({
    where: {
      user_id: userId,
      statement_id: { [Op.in]: stmtIds },
    },
    transaction: dbTransaction,
  });

  const paidByStmtId = new Map();
  for (const alloc of existingAllocations || []) {
    const sid = Number(alloc.statement_id);
    paidByStmtId.set(sid, (paidByStmtId.get(sid) || 0) + (Number(alloc.allocated_amount_minor) || 0));
  }

  const openStatements = lockedStatements
    .map((stmt) => {
      const billed = Number(stmt.billed_amount_minor) || 0;
      const paid = paidByStmtId.get(Number(stmt.statement_id)) || 0;
      return {
        statement_id: Number(stmt.statement_id),
        period_start: toUtcDateOnly(stmt.period_start),
        period_end: toUtcDateOnly(stmt.period_end),
        statement_date: toUtcDateOnly(stmt.statement_date),
        due_date: toUtcDateOnly(stmt.due_date),
        billed_amount_minor: billed,
        paid_amount_minor: paid,
        remaining_amount_minor: Math.max(0, billed - paid),
      };
    })
    .filter((stmt) => stmt.remaining_amount_minor > 0);

  if (mode === "statement") {
    const targetOpen = openStatements.find((s) => s.statement_id === Number(targetStatementId));
    if (!targetOpen) {
      throw new ApiError(409, "Selected statement is already fully paid");
    }
  }

  const plan = computeAllocationPlan({
    amountMinor,
    openStatements,
    allocationMode: mode,
    targetStatementId,
  });

  const createdAllocations = [];
  for (const step of plan.allocations) {
    const created = await CreditCardStatementAllocation.create(
      {
        user_id: userId,
        statement_id: step.statement_id,
        repayment_transaction_id: repaymentTransactionId,
        transfer_group_id: transferGroupId,
        allocated_amount_minor: step.allocated_amount_minor,
        allocation_source: step.allocation_source,
      },
      { transaction: dbTransaction }
    );
    createdAllocations.push({
      ...plainModel(created),
      ...step,
    });
  }

  return {
    allocation_mode: mode,
    allocated_total_minor: plan.allocated_total_minor,
    unallocated_minor: plan.unallocated_minor,
    allocations: createdAllocations,
  };
}

/**
 * Clean up statement allocation rows inside transaction deletion before soft-deleting linked transfer rows.
 */
export async function cleanupRepaymentAllocationsInTransaction(
  userId,
  deletedTxIds = [],
  deletedTransferGroupIds = [],
  dbTransaction
) {
  const orConditions = [];
  const validTxIds = [...new Set((deletedTxIds || []).map(Number))].filter((id) => Number.isInteger(id) && id > 0);
  const validGroupIds = [...new Set((deletedTransferGroupIds || []).filter(Boolean))];

  if (validTxIds.length > 0) {
    orConditions.push({ repayment_transaction_id: { [Op.in]: validTxIds } });
  }
  if (validGroupIds.length > 0) {
    orConditions.push({ transfer_group_id: { [Op.in]: validGroupIds } });
  }

  if (orConditions.length === 0) return 0;

  const destroyed = await CreditCardStatementAllocation.destroy({
    where: {
      user_id: userId,
      [Op.or]: orConditions,
    },
    transaction: dbTransaction,
  });
  return Number(destroyed) || 0;
}

/**
 * Build currency-scoped cross-card upcoming dues, planned commitments coverage, and deterministic insights.
 */
export async function getPortfolioBillingOverview(userId, { currency_code = null, as_of = null } = {}) {
  logger.info({ userId, currency_code }, "getPortfolioBillingOverview called");

  if (!userId) throw new ApiError(400, "User ID is required");

  try {
    const effectiveAsOf = resolveDefaultAsOfDate(as_of);
    const allAccounts = await Account.findAll({
      where: { user_id: userId },
      include: [currencyInclude],
      order: [
        ["display_order", "ASC"],
        ["name", "ASC"],
      ],
    });

    const plainAccounts = (allAccounts || []).map(attachCreditCardMetrics);
    const activeCards = plainAccounts.filter(
      (a) => String(a.type || "").toLowerCase() === "credit_card" && a.is_active !== false
    );

    const cardCurrencies = [...new Set(activeCards.map((c) => String(c.currency_code || "").toUpperCase()).filter(Boolean))];
    const allCurrencies = [
      ...new Set(plainAccounts.map((a) => String(a.currency_code || "").toUpperCase()).filter(Boolean)),
    ];

    const availableCurrencies = cardCurrencies.length > 0 ? cardCurrencies : allCurrencies;
    const requestedCurrency = currency_code ? String(currency_code).trim().toUpperCase() : null;
    const activeCurrency = requestedCurrency || availableCurrencies[0] || null;

    if (!activeCurrency) {
      return {
        as_of_date: effectiveAsOf,
        currency_code: null,
        available_currencies: [],
        upcoming_due: null,
        open_statements: [],
        open_statements_count: 0,
        total_unpaid_billed_minor: 0,
        total_minimum_due_remaining_minor: 0,
        liquid_funding_balance_minor: 0,
        coverage_delta_minor: 0,
        funding_accounts_count: 0,
        insights: [],
        multi_currency_scope_active: false,
      };
    }

    const scopedCards = activeCards.filter(
      (card) => String(card.currency_code || "").toUpperCase() === activeCurrency
    );
    const scopedFundingAccounts = plainAccounts.filter(
      (acc) =>
        acc.is_active !== false &&
        VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES.includes(String(acc.type || "").toLowerCase()) &&
        String(acc.currency_code || "").toUpperCase() === activeCurrency
    );

    const liquidFundingBalanceMinor = scopedFundingAccounts.reduce(
      (sum, acc) => sum + (Number(acc.balance_minor) || 0),
      0
    );

    const openStatements = [];
    const allStatementsInCurrency = [];
    const scopedCardIds = scopedCards.map((c) => Number(c.account_id));

    if (scopedCardIds.length > 0) {
      const [allCardStatements, allCardTransactions] = await Promise.all([
        CreditCardStatement.findAll({
          where: { user_id: userId, account_id: { [Op.in]: scopedCardIds } },
          order: [
            ["period_end", "ASC"],
            ["statement_date", "ASC"],
            ["statement_id", "ASC"],
          ],
        }),
        Transaction.findAll({
          where: { user_id: userId, account_id: { [Op.in]: scopedCardIds } },
          attributes: ["transaction_id", "account_id", "type", "amount_minor", "timestamp", "accounting_date", "metadata", "deleted_at"],
          raw: true,
        }),
      ]);

      const statementIds = (allCardStatements || []).map((s) => Number(s.statement_id));
      const allAllocations =
        statementIds.length > 0
          ? await CreditCardStatementAllocation.findAll({
              where: { user_id: userId, statement_id: { [Op.in]: statementIds } },
              order: [["allocation_id", "ASC"]],
            })
          : [];

      const allocsByStmtId = new Map();
      for (const alloc of allAllocations || []) {
        const plainAlloc = plainModel(alloc);
        const sid = Number(plainAlloc.statement_id);
        if (!allocsByStmtId.has(sid)) allocsByStmtId.set(sid, []);
        allocsByStmtId.get(sid).push(plainAlloc);
      }

      const stmtsByCardId = new Map();
      for (const stmt of allCardStatements || []) {
        const aid = Number(stmt.account_id);
        if (!stmtsByCardId.has(aid)) stmtsByCardId.set(aid, []);
        stmtsByCardId.get(aid).push(stmt);
      }

      const txsByCardId = new Map();
      for (const tx of allCardTransactions || []) {
        const aid = Number(tx.account_id);
        if (!txsByCardId.has(aid)) txsByCardId.set(aid, []);
        txsByCardId.get(aid).push(tx);
      }

      for (const card of scopedCards) {
        const cardStmts = stmtsByCardId.get(Number(card.account_id)) || [];
        const cardTxs = txsByCardId.get(Number(card.account_id)) || [];
        let priorOpenRemainingMinor = 0;

        for (const rawStmt of cardStmts) {
          const enriched = enrichStatementRecord(
            rawStmt,
            allocsByStmtId.get(Number(rawStmt.statement_id)) || [],
            cardTxs,
            { asOfDate: effectiveAsOf, priorOpenRemainingMinor }
          );
          priorOpenRemainingMinor += enriched.remaining_amount_minor;

          const decorated = {
            ...enriched,
            account_name: card.name,
            account_number_last4: card.account_number_last4 ?? null,
            credit_limit_minor: card.credit_limit_minor ?? null,
          };
          allStatementsInCurrency.push(decorated);
          if (decorated.remaining_amount_minor > 0) {
            openStatements.push(decorated);
          }
        }
      }

      allStatementsInCurrency.sort((a, b) => {
        const endCmp = String(b.period_end).localeCompare(String(a.period_end));
        if (endCmp !== 0) return endCmp;
        return Number(b.statement_id) - Number(a.statement_id);
      });
    }

    openStatements.sort((a, b) => {
      const aOverdue = a.status === "overdue" ? 0 : 1;
      const bOverdue = b.status === "overdue" ? 0 : 1;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      const dueCmp = String(a.due_date).localeCompare(String(b.due_date));
      if (dueCmp !== 0) return dueCmp;
      return Number(a.statement_id) - Number(b.statement_id);
    });

    const totalUnpaidBilledMinor = openStatements.reduce((sum, s) => sum + s.remaining_amount_minor, 0);
    const totalMinimumDueRemainingMinor = openStatements.reduce(
      (sum, s) => sum + (s.minimum_due_remaining_minor || 0),
      0
    );
    const upcomingDue = openStatements[0] || null;
    const coverageDeltaMinor = liquidFundingBalanceMinor - totalUnpaidBilledMinor;

    const insights = buildBillingInsightsForOverview({
      currencyCode: activeCurrency,
      openStatements,
      allStatements: allStatementsInCurrency,
      liquidFundingBalanceMinor,
      totalUnpaidBilledMinor,
    });

    return {
      as_of_date: effectiveAsOf,
      currency_code: activeCurrency,
      available_currencies: availableCurrencies,
      multi_currency_scope_active: availableCurrencies.length > 1,
      upcoming_due: upcomingDue,
      open_statements: openStatements,
      open_statements_count: openStatements.length,
      total_unpaid_billed_minor: totalUnpaidBilledMinor,
      total_minimum_due_remaining_minor: totalMinimumDueRemainingMinor,
      liquid_funding_balance_minor: liquidFundingBalanceMinor,
      coverage_delta_minor: coverageDeltaMinor,
      funding_accounts_count: scopedFundingAccounts.length,
      insights,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error building credit card billing overview", 500);
  }
}
