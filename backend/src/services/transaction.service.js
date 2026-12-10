import { randomUUID } from "node:crypto";
import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";
import ApiError from "../utils/ApiError.js";
import { Op, cast, fn, col, literal, where as sequelizeWhere } from "sequelize";
import { sequelize } from "../db/sequelize.js";
import {
  Account,
  Category,
  CategoryGroup,
  CreditCardStatementAllocation,
  Currency,
  FXRate,
  Transaction,
  User,
  UserHiddenCategory,
} from "../models/index.js";
import { createLog } from "./log.service.js";
import { serializeTransactionsToCsv } from "../utils/transactionCsv.js";
import { getOrFetchRate } from "./fx.service.js";
import { sanitizeDate } from "../utils/sanitize.js";
import {
  RESERVED_INTERNAL_METADATA_KEYS,
  TRANSACTION_TYPE_NORMALIZATION_MAP,
} from "../constants/constants.js";
import { getBalanceDelta, getBalanceDeltaFromTransaction } from "../utils/accountBalance.js";
import {
  isCreditCardRepaymentTransaction,
  isRefundTransaction,
} from "../utils/creditCardTransaction.js";
import {
  buildAllocateMetadata,
  buildExternalTransferMetadata,
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
  isInternalTransferSavings,
  getSavingsMode,
  getTransactionMetadata,
  getTransferLeg,
  isPrimarySavingsContribution,
} from "../utils/savingsTransaction.js";
import { buildAmortizationMetadata, getAmortizationGroupId } from "../utils/amortizationTransaction.js";
import {
  normalizeAndValidateTransactionNotes,
  redactTransactionLogData,
} from "../utils/transactionNotes.js";

function resolveValidatedNotes(rawNotes) {
  if (rawNotes === undefined) return undefined;
  const { canonical, error } = normalizeAndValidateTransactionNotes(rawNotes);
  if (error) {
    throw new ApiError(400, error);
  }
  return canonical;
}

async function cleanupRepaymentStatementAllocations(userId, legs, dbTransaction) {
  const repaymentLegs = (legs || []).filter((leg) => isCreditCardRepaymentTransaction(leg));
  if (repaymentLegs.length === 0) return 0;

  const txIds = [...new Set(repaymentLegs.map((leg) => Number(leg.transaction_id)).filter((id) => id > 0))];
  const groupIds = [
    ...new Set(
      repaymentLegs
        .map((leg) => leg.transfer_group_id || getTransactionMetadata(leg)?.transfer_group_id || null)
        .filter(Boolean)
    ),
  ];

  const orConditions = [];
  if (txIds.length > 0) orConditions.push({ repayment_transaction_id: { [Op.in]: txIds } });
  if (groupIds.length > 0) orConditions.push({ transfer_group_id: { [Op.in]: groupIds } });
  if (orConditions.length === 0) return 0;

  const removed = await CreditCardStatementAllocation.destroy({
    where: {
      user_id: userId,
      [Op.or]: orConditions,
    },
    transaction: dbTransaction,
  });
  return Number(removed) || 0;
}

/**
 * Resolve base currency for a user: user.base_currency if set and valid, else account.currency_code.
 */
async function resolveBaseCurrency(userId, accountCurrencyCode) {
  const user = await User.findByPk(userId, { attributes: ["user_id", "base_currency"] });
  if (user?.base_currency) {
    const exists = await Currency.findByPk(user.base_currency);
    if (exists) return user.base_currency;
  }
  return accountCurrencyCode;
}

/**
 * Compute amount in base currency minor units: amount_minor (in from currency) * rate, with minor_unit scaling.
 */
function computeAmountBaseMinor(amountMinor, rate, fromMinorUnit, baseMinorUnit) {
  const fromScale = Math.pow(10, fromMinorUnit);
  const baseScale = Math.pow(10, baseMinorUnit);
  return Math.round((Number(amountMinor) * Number(rate) * baseScale) / fromScale);
}

function normalizeTransactionType(type) {
  const normalized = TRANSACTION_TYPE_NORMALIZATION_MAP[String(type || "").toLowerCase()];
  return normalized || type;
}

function getExpenseLikeTypes() {
  return ["expense", "withdrawal"];
}

function getTypeWhereClause(type) {
  const normalizedType = normalizeTransactionType(type);
  if (!normalizedType) return undefined;
  if (normalizedType === "income") return { [Op.in]: ["income", "deposit"] };
  if (normalizedType === "expense") return { [Op.in]: getExpenseLikeTypes() };
  return normalizedType;
}

function buildTransactionsWhere(userId, params = {}) {
  const { account_id, category_id, type, source, date_from, date_to, amount_min, amount_max, q, exclude_mirrors = false } =
    params || {};

  const where = { user_id: userId };
  if (account_id != null) where.account_id = account_id;
  if (category_id != null) where.category_id = category_id;
  if (type != null && type !== "") {
    where.type = getTypeWhereClause(type);
  }
  if (source != null && source !== "") where.source = source;

  if (amount_min != null || amount_max != null) {
    where.amount_minor = {};
    if (amount_min != null) where.amount_minor[Op.gte] = amount_min;
    if (amount_max != null) where.amount_minor[Op.lte] = amount_max;
  }

  if (q && q.trim()) {
    const pattern = `%${q.trim()}%`;
    where[Op.or] = [
      { description: { [Op.iLike]: pattern } },
      { notes: { [Op.iLike]: pattern } },
    ];
  }

  const andConditions = [];
  if (date_from != null || date_to != null) {
    // Filter by the effective reporting date so income (or any transaction) attributed
    // to a different month via accounting_date lands in that month's list and metrics.
    const effectiveDate = fn("COALESCE", col("Transaction.accounting_date"), col("Transaction.timestamp"));
    if (date_from != null) {
      const startOfDay = new Date(date_from);
      startOfDay.setUTCHours(0, 0, 0, 0);
      andConditions.push(sequelizeWhere(effectiveDate, { [Op.gte]: sanitizeDate(startOfDay) }));
    }
    if (date_to != null) {
      const endOfDay = new Date(date_to);
      endOfDay.setUTCHours(23, 59, 59, 999);
      andConditions.push(sequelizeWhere(effectiveDate, { [Op.lte]: sanitizeDate(endOfDay) }));
    }
  }

  if (exclude_mirrors === true) {
    andConditions.push(literal(`COALESCE("Transaction"."metadata"->>'transfer_leg', '') <> 'mirror'`));
  }

  if (andConditions.length > 0) {
    where[Op.and] = andConditions;
  }

  return where;
}

function assertNoReservedInternalMetadata(rawMetadata) {
  if (rawMetadata == null) return;
  if (typeof rawMetadata !== "object" || Array.isArray(rawMetadata)) {
    throw new ApiError(400, "metadata must be a JSON object");
  }
  const present = RESERVED_INTERNAL_METADATA_KEYS.filter((key) =>
    Object.prototype.hasOwnProperty.call(rawMetadata, key)
  );
  if (present.length > 0) {
    throw new ApiError(
      400,
      `Reserved internal metadata keys cannot be set directly: ${present.join(", ")}`
    );
  }
}

async function lockAccountsForUpdate(userId, accountIds, dbTransaction) {
  const uniqueSortedIds = [
    ...new Set((accountIds || []).map(Number).filter((id) => Number.isInteger(id) && id > 0)),
  ].sort((left, right) => left - right);

  const lockOpt = dbTransaction?.LOCK?.UPDATE ? { lock: dbTransaction.LOCK.UPDATE } : {};
  const lockedAccounts = new Map();

  for (const accountId of uniqueSortedIds) {
    const account = await Account.findOne({
      where: { account_id: accountId, user_id: userId },
      ...(dbTransaction ? { transaction: dbTransaction } : {}),
      ...lockOpt,
    });
    if (!account) {
      throw new ApiError(404, "Account not found");
    }
    lockedAccounts.set(accountId, account);
  }

  return lockedAccounts;
}

async function resolveCategory(userId, categoryId, dbTransaction = null) {
  const category = await Category.findOne({
    where: {
      category_id: categoryId,
      [Op.or]: [{ user_id: null }, { user_id: userId }],
    },
    ...(dbTransaction ? { transaction: dbTransaction } : {}),
  });
  if (!category) {
    throw new ApiError(404, "Category not found");
  }
  return category;
}

async function resolveAccount(userId, accountId) {
  const account = await Account.findOne({
    where: { account_id: accountId, user_id: userId },
  });
  if (!account) {
    throw new ApiError(404, "Account not found");
  }
  return account;
}

async function computeFxSnapshot(userId, { amountMinor, currency, account, timestamp }) {
  const baseCurrency = await resolveBaseCurrency(userId, account.currency_code);
  const asOfDate = timestamp
    ? new Date(timestamp).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const fxRate = await getOrFetchRate(currency, baseCurrency, asOfDate);
  const fromCurrencyRow = await Currency.findByPk(currency);
  const baseCurrencyRow = await Currency.findByPk(baseCurrency);
  const amountBaseMinor = computeAmountBaseMinor(
    amountMinor,
    fxRate.rate,
    fromCurrencyRow.minor_unit,
    baseCurrencyRow.minor_unit
  );
  return { baseCurrency, amountBaseMinor, fxRate };
}

async function validateSavingsTransferAccounts(userId, sourceAccount, destinationAccountId) {
  if (destinationAccountId == null) {
    throw new ApiError(400, "destination_account_id is required for transfer savings");
  }
  if (Number(destinationAccountId) === Number(sourceAccount.account_id)) {
    throw new ApiError(400, "Source and destination accounts must be different");
  }

  const destinationAccount = await resolveAccount(userId, destinationAccountId);
  if (!destinationAccount.is_active) {
    throw new ApiError(400, "Destination account is not active");
  }
  if (String(destinationAccount.type || "").toLowerCase() === "credit_card") {
    throw new ApiError(400, "Use credit-card repayments instead of savings transfers for credit card accounts");
  }
  if (destinationAccount.currency_code !== sourceAccount.currency_code) {
    throw new ApiError(400, "Destination account must use the same currency as the source account");
  }
  return destinationAccount;
}

async function applyBalanceDelta(account, delta, dbTransaction) {
  if (!account || delta === 0) return;
  await account.increment("balance_minor", { by: delta, transaction: dbTransaction });
}

async function findLinkedTransferTransactions(userId, transaction, dbTransaction = null) {
  const metadata = getTransactionMetadata(transaction);
  const groupId = transaction.transfer_group_id || metadata.transfer_group_id;
  if (!groupId) return [transaction];

  return Transaction.findAll({
    where: {
      user_id: userId,
      [Op.or]: [
        { transaction_id: transaction.transaction_id },
        { transfer_group_id: groupId },
        { metadata: { [Op.contains]: { transfer_group_id: groupId } } },
      ],
    },
    ...(dbTransaction ? { transaction: dbTransaction } : {}),
  });
}

/**
 * Resolve all transactions that should be acted on together with the given one:
 * transfer-group legs or amortization-group slices. Falls back to the single transaction.
 */
async function findLinkedTransactions(userId, transaction, dbTransaction = null) {
  const metadata = getTransactionMetadata(transaction);

  if (transaction.transfer_group_id || metadata.transfer_group_id) {
    return findLinkedTransferTransactions(userId, transaction, dbTransaction);
  }

  const amortizationGroupId = getAmortizationGroupId(transaction);
  if (amortizationGroupId) {
    return Transaction.findAll({
      where: {
        user_id: userId,
        [Op.or]: [
          { transaction_id: transaction.transaction_id },
          { metadata: { [Op.contains]: { amortization: { group_id: amortizationGroupId } } } },
        ],
      },
      ...(dbTransaction ? { transaction: dbTransaction } : {}),
    });
  }

  return [transaction];
}

async function createSavingsAllocateTransaction(userId, data, account, category, normalizedType) {
  const currency = (data.currency || account.currency_code).toString().toUpperCase();
  const currencyExists = await Currency.findByPk(currency);
  if (!currencyExists) {
    throw new ApiError(400, "Invalid currency code");
  }

  const timestamp = data.timestamp || new Date();
  const { baseCurrency, amountBaseMinor, fxRate } = await computeFxSnapshot(userId, {
    amountMinor: data.amount_minor,
    currency,
    account,
    timestamp,
  });

  const metadata = {
    ...(data.metadata && typeof data.metadata === "object" ? data.metadata : {}),
    ...buildAllocateMetadata(),
  };

  const notes = resolveValidatedNotes(data.notes) ?? null;

  const transaction = await Transaction.create({
    user_id: userId,
    account_id: data.account_id,
    category_id: data.category_id,
    amount_minor: data.amount_minor,
    currency,
    base_currency: baseCurrency,
    amount_base_minor: amountBaseMinor,
    fx_rate_id: fxRate.fx_rate_id,
    type: normalizedType,
    source: data.source || "manual",
    description: data.description ?? "",
    notes,
    metadata,
    timestamp,
    accounting_date: data.accounting_date ?? null,
  });

  return transaction;
}

async function createSavingsExternalTransfer(userId, data, account, category, normalizedType) {
  const currency = (data.currency || account.currency_code).toString().toUpperCase();
  const currencyExists = await Currency.findByPk(currency);
  if (!currencyExists) {
    throw new ApiError(400, "Invalid currency code");
  }

  const timestamp = data.timestamp || new Date();
  const { baseCurrency, amountBaseMinor, fxRate } = await computeFxSnapshot(userId, {
    amountMinor: data.amount_minor,
    currency,
    account,
    timestamp,
  });

  const metadata = {
    ...(data.metadata && typeof data.metadata === "object" ? data.metadata : {}),
    ...buildExternalTransferMetadata(),
  };

  const notes = resolveValidatedNotes(data.notes) ?? null;

  return sequelize.transaction(async (dbTransaction) => {
    const transaction = await Transaction.create(
      {
        user_id: userId,
        account_id: data.account_id,
        category_id: data.category_id,
        amount_minor: data.amount_minor,
        currency,
        base_currency: baseCurrency,
        amount_base_minor: amountBaseMinor,
        fx_rate_id: fxRate.fx_rate_id,
        type: normalizedType,
        source: data.source || "manual",
        description: data.description ?? "",
        notes,
        metadata,
        timestamp,
        accounting_date: data.accounting_date ?? null,
      },
      { transaction: dbTransaction }
    );

    const delta = getBalanceDelta(normalizedType, data.amount_minor, {
      savings_mode: "transfer",
      transfer_leg: "primary",
    });
    await applyBalanceDelta(account, delta, dbTransaction);

    return transaction;
  });
}

async function createSavingsTransferPair(userId, data, account, category, normalizedType) {
  const destinationAccount = await validateSavingsTransferAccounts(
    userId,
    account,
    data.destination_account_id
  );

  const currency = (data.currency || account.currency_code).toString().toUpperCase();
  const currencyExists = await Currency.findByPk(currency);
  if (!currencyExists) {
    throw new ApiError(400, "Invalid currency code");
  }

  const timestamp = data.timestamp || new Date();
  const transferGroupId = randomUUID();
  const notes = resolveValidatedNotes(data.notes) ?? null;

  const { baseCurrency, amountBaseMinor, fxRate } = await computeFxSnapshot(userId, {
    amountMinor: data.amount_minor,
    currency,
    account,
    timestamp,
  });
  const destBaseCurrency = await resolveBaseCurrency(userId, destinationAccount.currency_code);
  const destFxRate = await getOrFetchRate(currency, destBaseCurrency, new Date(timestamp).toISOString().slice(0, 10));
  const fromCurrencyRow = await Currency.findByPk(currency);
  const destBaseCurrencyRow = await Currency.findByPk(destBaseCurrency);
  const destAmountBaseMinor = computeAmountBaseMinor(
    data.amount_minor,
    destFxRate.rate,
    fromCurrencyRow.minor_unit,
    destBaseCurrencyRow.minor_unit
  );

  return sequelize.transaction(async (dbTransaction) => {
    const lockedAccounts = await lockAccountsForUpdate(
      userId,
      [data.account_id, destinationAccount.account_id],
      dbTransaction
    );
    const lockedSource = lockedAccounts.get(Number(data.account_id));
    const lockedDest = lockedAccounts.get(Number(destinationAccount.account_id));
    if (!lockedSource.is_active || !lockedDest.is_active) {
      throw new ApiError(400, "Account is not active");
    }

    const primaryMetadata = {
      ...(data.metadata && typeof data.metadata === "object" ? data.metadata : {}),
      ...buildPrimaryTransferMetadata({
        transferGroupId,
        destinationAccountId: lockedDest.account_id,
      }),
    };

    const primary = await Transaction.create(
      {
        user_id: userId,
        account_id: data.account_id,
        category_id: data.category_id,
        transfer_group_id: transferGroupId,
        amount_minor: data.amount_minor,
        currency,
        base_currency: baseCurrency,
        amount_base_minor: amountBaseMinor,
        fx_rate_id: fxRate.fx_rate_id,
        type: normalizedType,
        source: data.source || "manual",
        description: data.description ?? "",
        notes,
        metadata: primaryMetadata,
        timestamp,
        accounting_date: data.accounting_date ?? null,
      },
      { transaction: dbTransaction }
    );

    await Transaction.create(
      {
        user_id: userId,
        account_id: lockedDest.account_id,
        category_id: data.category_id,
        transfer_group_id: transferGroupId,
        amount_minor: data.amount_minor,
        currency,
        base_currency: destBaseCurrency,
        amount_base_minor: destAmountBaseMinor,
        fx_rate_id: destFxRate.fx_rate_id,
        type: normalizedType,
        source: "transfer",
        description: `Transfer from ${lockedSource.name}`,
        notes: null,
        metadata: buildMirrorTransferMetadata({
          transferGroupId,
          primaryTransactionId: primary.transaction_id,
        }),
        timestamp,
      },
      { transaction: dbTransaction }
    );

    const primaryDelta = getBalanceDelta(normalizedType, data.amount_minor, {
      savings_mode: "transfer",
      transfer_leg: "primary",
    });
    const mirrorDelta = getBalanceDelta(normalizedType, data.amount_minor, {
      savings_mode: "transfer",
      transfer_leg: "mirror",
    });

    await applyBalanceDelta(lockedSource, primaryDelta, dbTransaction);
    await applyBalanceDelta(lockedDest, mirrorDelta, dbTransaction);

    return primary;
  });
}

/**
 * Create an amortized (spread) expense: expand into N expense slices, one attributed to each month
 * via accounting_date. The full amount leaves the account now (sum of per-slice balance deltas).
 */
async function createAmortizedTransaction(userId, data, account, normalizedType) {
  const currency = (data.currency || account.currency_code).toString().toUpperCase();
  const currencyExists = await Currency.findByPk(currency);
  if (!currencyExists) {
    throw new ApiError(400, "Invalid currency code");
  }

  const months = Number(data.amortization_months);
  const total = Number(data.amount_minor);
  const baseSlice = Math.floor(total / months);
  const remainder = total - baseSlice * months;

  const timestamp = data.timestamp || new Date();
  const ts = new Date(timestamp);
  const year = ts.getUTCFullYear();
  const month = ts.getUTCMonth();
  const startMonth = `${year}-${String(month + 1).padStart(2, "0")}`;
  const groupId = randomUUID();

  const { baseCurrency, fxRate } = await computeFxSnapshot(userId, {
    amountMinor: total,
    currency,
    account,
    timestamp,
  });
  const fromCurrencyRow = await Currency.findByPk(currency);
  const baseCurrencyRow = await Currency.findByPk(baseCurrency);
  const notes = resolveValidatedNotes(data.notes) ?? null;

  return sequelize.transaction(async (dbTransaction) => {
    const lockedAccounts = await lockAccountsForUpdate(userId, [data.account_id], dbTransaction);
    const lockedAccount = lockedAccounts.get(Number(data.account_id));
    if (!lockedAccount.is_active) {
      throw new ApiError(400, "Account is not active");
    }

    let firstSlice = null;
    for (let index = 0; index < months; index += 1) {
      const sliceAmount = baseSlice + (index === 0 ? remainder : 0);
      const accountingDate = new Date(Date.UTC(year, month + index, 1)).toISOString().slice(0, 10);
      const sliceBaseMinor = computeAmountBaseMinor(
        sliceAmount,
        fxRate.rate,
        fromCurrencyRow.minor_unit,
        baseCurrencyRow.minor_unit
      );

      const metadata = {
        ...(data.metadata && typeof data.metadata === "object" ? data.metadata : {}),
        ...buildAmortizationMetadata({ groupId, index, count: months, totalMinor: total, startMonth }),
      };

      const slice = await Transaction.create(
        {
          user_id: userId,
          account_id: data.account_id,
          category_id: data.category_id,
          amount_minor: sliceAmount,
          currency,
          base_currency: baseCurrency,
          amount_base_minor: sliceBaseMinor,
          fx_rate_id: fxRate.fx_rate_id,
          type: normalizedType,
          source: data.source || "manual",
          description: data.description ?? "",
          notes,
          metadata,
          timestamp,
          accounting_date: accountingDate,
        },
        { transaction: dbTransaction }
      );

      const delta = getBalanceDelta(normalizedType, sliceAmount);
      await applyBalanceDelta(lockedAccount, delta, dbTransaction);

      if (index === 0) firstSlice = slice;
    }
    return firstSlice;
  });
}

/**
 * Create a transaction and store snapshot (base_currency, amount_base_minor, fx_rate_id). Updates account balance.
 */
async function createTransaction(userId, data) {
  logger.info({ userId, data: redactTransactionLogData(data) }, "createTransaction called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    assertNoReservedInternalMetadata(data.metadata);

    const normalizedType = normalizeTransactionType(data.type);
    if (normalizedType === "transfer" || normalizedType === "refund") {
      throw new ApiError(400, "Use dedicated credit-card repayment or refund endpoints for this operation");
    }

    const parsedAmount = Number(data.amount_minor);
    if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
      throw new ApiError(400, "Amount (minor units) must be a positive integer");
    }

    const account = await resolveAccount(userId, data.account_id);
    if (!account.is_active) {
      throw new ApiError(400, "Account is not active");
    }

    if (String(account.type || "").toLowerCase() === "credit_card" && normalizedType !== "expense") {
      throw new ApiError(
        400,
        "Credit card accounts only support expenses here; use the dedicated repayment or refund endpoints"
      );
    }

    const category = await resolveCategory(userId, data.category_id);

    if (category.type && normalizeTransactionType(category.type) !== normalizedType) {
      throw new ApiError(400, "Selected category type does not match transaction type");
    }

    if (normalizedType === "savings") {
      const savingsMode = data.savings_mode === "transfer" ? "transfer" : "allocate";
      if (savingsMode === "transfer") {
        const transaction = data.destination_account_id
          ? await createSavingsTransferPair(userId, data, account, category, normalizedType)
          : await createSavingsExternalTransfer(userId, data, account, category, normalizedType);
        logger.info({ userId, transactionId: transaction.transaction_id }, "Transfer savings created");
        return transaction;
      }

      const transaction = await createSavingsAllocateTransaction(userId, data, account, category, normalizedType);
      logger.info({ userId, transactionId: transaction.transaction_id }, "Allocate savings created");
      return transaction;
    }

    if (normalizedType === "expense" && Number(data.amortization_months) > 1) {
      const transaction = await createAmortizedTransaction(userId, data, account, normalizedType);
      logger.info(
        { userId, transactionId: transaction.transaction_id, months: Number(data.amortization_months) },
        "Amortized expense created"
      );
      return transaction;
    }

    const currency = (data.currency || account.currency_code).toString().toUpperCase();
    const currencyExists = await Currency.findByPk(currency);
    if (!currencyExists) {
      throw new ApiError(400, "Invalid currency code");
    }

    const timestamp = data.timestamp || new Date();
    const { baseCurrency, amountBaseMinor, fxRate } = await computeFxSnapshot(userId, {
      amountMinor: data.amount_minor,
      currency,
      account,
      timestamp,
    });

    const notes = resolveValidatedNotes(data.notes) ?? null;

    const transaction = await sequelize.transaction(async (dbTransaction) => {
      const lockedAccounts = await lockAccountsForUpdate(userId, [data.account_id], dbTransaction);
      const lockedAccount = lockedAccounts.get(Number(data.account_id));
      if (!lockedAccount.is_active) {
        throw new ApiError(400, "Account is not active");
      }

      const created = await Transaction.create(
        {
          user_id: userId,
          account_id: data.account_id,
          category_id: data.category_id,
          amount_minor: data.amount_minor,
          currency,
          base_currency: baseCurrency,
          amount_base_minor: amountBaseMinor,
          fx_rate_id: fxRate.fx_rate_id,
          type: normalizedType,
          source: data.source || "manual",
          description: data.description ?? "",
          notes,
          metadata: data.metadata ?? null,
          timestamp,
          accounting_date: data.accounting_date ?? null,
        },
        { transaction: dbTransaction }
      );

      const balanceDelta = getBalanceDelta(normalizedType, data.amount_minor);
      await applyBalanceDelta(lockedAccount, balanceDelta, dbTransaction);
      return created;
    });

    logger.info({ userId, transactionId: transaction.transaction_id }, "Transaction created");
    return transaction;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error creating transaction", 500);
  }
}

const accountInclude = { model: Account, as: "account", attributes: ["account_id", "name", "type", "currency_code"] };
const fxRateInclude = { model: FXRate, as: "fxRate", attributes: ["fx_rate_id", "rate", "as_of_date", "source"] };
const categoryGroupInclude = {
  model: CategoryGroup,
  as: "group",
  attributes: ["group_id", "name", "type", "icon_key"],
};
const categoryInclude = {
  model: Category,
  as: "category",
  attributes: ["category_id", "group_id", "name", "type", "icon_key"],
  include: [categoryGroupInclude],
};

const mapTransactionListDTO = (transaction) => {
  const tx = transaction?.get ? transaction.get({ plain: true }) : transaction;
  return {
    transaction_id: tx.transaction_id,
    amount_minor: tx.amount_minor,
    currency: tx.currency,
    type: normalizeTransactionType(tx.type),
    source: tx.source,
    description: tx.description,
    notes: tx.notes ?? null,
    metadata: tx.metadata,
    timestamp: tx.timestamp,
    accounting_date: tx.accounting_date ?? null,
    account: tx.account || null,
    category: tx.category || null,
  };
};

const mapTransactionDetailDTO = (transaction) => {
  const tx = transaction?.get ? transaction.get({ plain: true }) : transaction;
  return {
    transaction_id: tx.transaction_id,
    account_id: tx.account_id,
    category_id: tx.category_id,
    amount_minor: tx.amount_minor,
    currency: tx.currency,
    base_currency: tx.base_currency,
    amount_base_minor: tx.amount_base_minor,
    type: normalizeTransactionType(tx.type),
    source: tx.source,
    description: tx.description,
    notes: tx.notes ?? null,
    metadata: tx.metadata,
    timestamp: tx.timestamp,
    accounting_date: tx.accounting_date ?? null,
    created_at: tx.created_at ?? tx.createdAt ?? null,
    updated_at: tx.updated_at ?? tx.updatedAt ?? null,
    account: tx.account || null,
    category: tx.category || null,
    fxRate: tx.fxRate || null,
  };
};

/**
 * List transactions for the user with optional filters. Order by timestamp DESC.
 */
async function fetchTransactions(userId, params = {}) {
  const {
    account_id,
    category_id,
    type,
    source,
    date_from,
    date_to,
    amount_min,
    amount_max,
    q,
    exclude_mirrors = false,
    page = 1,
    limit = 20,
    sort_by = "timestamp",
    sort_order = "desc",
  } = params || {};
  logger.info({ userId, params }, "fetchTransactions called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const where = buildTransactionsWhere(userId, {
      account_id,
      category_id,
      type,
      source,
      date_from,
      date_to,
      amount_min,
      amount_max,
      q,
      exclude_mirrors,
    });

    const sortableColumns = {
      timestamp: "timestamp",
      amount_minor: "amount_minor",
    };
    const sortDirection = String(sort_order).toUpperCase() === "ASC" ? "ASC" : "DESC";
    let orderClause;
    if (sort_by === "effective_date") {
      orderClause = [
        [
          fn("COALESCE", col("Transaction.accounting_date"), cast(fn("timezone", "UTC", col("Transaction.timestamp")), "date")),
          sortDirection,
        ],
        ["timestamp", sortDirection],
        ["transaction_id", sortDirection],
      ];
    } else {
      const sortColumn = sortableColumns[sort_by] || "timestamp";
      orderClause = [[sortColumn, sortDirection]];
    }
    const normalizedPage = Math.max(Number(page) || 1, 1);
    const normalizedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const offset = (normalizedPage - 1) * normalizedLimit;

    const { rows, count } = await Transaction.findAndCountAll({
      where,
      include: [accountInclude, categoryInclude],
      order: orderClause,
      offset,
      limit: normalizedLimit,
      distinct: true,
    });

    const totalPages = count > 0 ? Math.ceil(count / normalizedLimit) : 0;
    const items = (rows || []).map(mapTransactionListDTO);
    logger.info({ userId, count: rows.length, total: count }, "Transactions fetched");
    return {
      items,
      page: normalizedPage,
      limit: normalizedLimit,
      total: count,
      totalPages,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching transactions", 500);
  }
}

async function fetchTransactionSummary(userId, params = {}) {
  logger.info({ userId, params }, "fetchTransactionSummary called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const where = buildTransactionsWhere(userId, params);
    const rows = await Transaction.findAll({
      where,
      attributes: ["type", "amount_base_minor", "base_currency", "metadata"],
      raw: true,
    });

    const breakdownMap = {};
    for (const row of rows) {
      const currencyCode = row.base_currency || "UNKNOWN";
      if (!breakdownMap[currencyCode]) {
        breakdownMap[currencyCode] = {
          currency_code: currencyCode,
          income_minor: 0,
          expense_minor: 0,
          savings_minor: 0,
          transaction_count: 0,
        };
      }

      const bucket = breakdownMap[currencyCode];
      const normalizedType = normalizeTransactionType(row.type);
      const amountMinor = Number(row.amount_base_minor) || 0;
      bucket.transaction_count += 1;

      if (normalizedType === "income") {
        bucket.income_minor += amountMinor;
      } else if (normalizedType === "expense") {
        bucket.expense_minor += amountMinor;
      } else if (normalizedType === "refund") {
        // Refunds act strictly as contra-expense reductions, never income.
        bucket.expense_minor -= amountMinor;
      } else if (normalizedType === "savings" && isPrimarySavingsContribution(row)) {
        bucket.savings_minor += amountMinor;
      }
    }

    const currencyBreakdown = Object.values(breakdownMap).map((bucket) => ({
      ...bucket,
      net_cash_flow_minor: bucket.income_minor - bucket.expense_minor,
    }));

    const totals = currencyBreakdown.reduce(
      (acc, bucket) => ({
        income_minor: acc.income_minor + bucket.income_minor,
        expense_minor: acc.expense_minor + bucket.expense_minor,
        savings_minor: acc.savings_minor + bucket.savings_minor,
        net_cash_flow_minor: acc.net_cash_flow_minor + bucket.net_cash_flow_minor,
        transaction_count: acc.transaction_count + bucket.transaction_count,
      }),
      {
        income_minor: 0,
        expense_minor: 0,
        savings_minor: 0,
        net_cash_flow_minor: 0,
        transaction_count: 0,
      }
    );

    const currencyCode = currencyBreakdown.length === 1 ? currencyBreakdown[0].currency_code : null;

    return {
      totals: {
        ...totals,
        currency_code: currencyCode,
      },
      currency_breakdown: currencyBreakdown,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching transaction summary", 500);
  }
}

/**
 * Get one transaction by id (must belong to user).
 */
async function fetchTransaction(userId, transactionId) {
  logger.info({ userId, transactionId }, "fetchTransaction called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }
  if (transactionId === undefined || transactionId === null || transactionId === "") {
    throw new ApiError(400, "Transaction ID is required");
  }

  try {
    const transaction = await Transaction.findOne({
      where: { transaction_id: transactionId, user_id: userId },
      include: [accountInclude, fxRateInclude, categoryInclude],
    });
    if (!transaction) {
      throw new ApiError(404, "Transaction not found");
    }
    return mapTransactionDetailDTO(transaction);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching transaction", 500);
  }
}

function isTransferSavingsTransaction(transaction) {
  const metadata = getTransactionMetadata(transaction);
  return normalizeTransactionType(transaction.type) === "savings" && getSavingsMode(metadata) === "transfer";
}

function assertTransferEditableFields(transaction, data) {
  if (normalizeTransactionType(transaction.type) === "transfer" || isCreditCardRepaymentTransaction(transaction)) {
    const blockedFields = ["account_id", "amount_minor", "currency", "type", "category_id"];
    const attempted = blockedFields.filter((field) => data[field] !== undefined);
    if (attempted.length > 0) {
      throw new ApiError(
        400,
        "Credit card repayments cannot change amount, account, category, or type. Delete and recreate instead."
      );
    }
    return;
  }

  if (!isTransferSavingsTransaction(transaction) || !isInternalTransferSavings(transaction)) return;

  const blockedFields = ["account_id", "amount_minor", "currency", "type", "category_id"];
  const attempted = blockedFields.filter((field) => data[field] !== undefined);
  if (attempted.length > 0) {
    throw new ApiError(
      400,
      "Transfer savings cannot change amount, account, category, or type. Delete and recreate instead."
    );
  }
}

function assertAmortizationEditableFields(transaction, data) {
  if (!getAmortizationGroupId(transaction)) return;

  const blockedFields = ["account_id", "amount_minor", "currency", "type", "category_id", "amortization_months"];
  const attempted = blockedFields.filter((field) => data[field] !== undefined);
  if (attempted.length > 0) {
    throw new ApiError(
      400,
      "Spread expenses cannot change amount, account, category, type, or months. Delete and recreate instead."
    );
  }
}

/**
 * Update transaction (only safe fields). Only owner can update.
 */
async function updateTransaction(userId, transactionId, data) {
  logger.info({ userId, transactionId, data: redactTransactionLogData(data) }, "updateTransaction called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }
  if (transactionId === undefined || transactionId === null || transactionId === "") {
    throw new ApiError(400, "Transaction ID is required");
  }

  try {
    if (data.metadata !== undefined) {
      assertNoReservedInternalMetadata(data.metadata);
    }

    const transaction = await Transaction.findOne({
      where: { transaction_id: transactionId, user_id: userId },
    });
    if (!transaction) {
      throw new ApiError(404, "Transaction not found");
    }

    const metadata = getTransactionMetadata(transaction);
    if (metadata.transfer_leg === "mirror") {
      throw new ApiError(400, "Transfer mirror transactions cannot be edited directly");
    }

    assertTransferEditableFields(transaction, data);
    assertAmortizationEditableFields(transaction, data);

    const existingNormalizedType = normalizeTransactionType(transaction.type);
    const requestedNormalizedType =
      data.type !== undefined ? normalizeTransactionType(data.type) : existingNormalizedType;

    if (
      data.type !== undefined &&
      requestedNormalizedType !== existingNormalizedType &&
      (existingNormalizedType === "refund" ||
        existingNormalizedType === "transfer" ||
        requestedNormalizedType === "refund" ||
        requestedNormalizedType === "transfer")
    ) {
      throw new ApiError(400, "Cannot convert between standard transactions and refund or transfer records");
    }

    if (data.amount_minor !== undefined) {
      const parsedAmount = Number(data.amount_minor);
      if (!Number.isInteger(parsedAmount) || parsedAmount <= 0) {
        throw new ApiError(400, "Amount (minor units) must be a positive integer");
      }
    }

    const currentAccount = await resolveAccount(userId, transaction.account_id);

    const nextAccountId = data.account_id ?? transaction.account_id;
    const nextAccount =
      Number(nextAccountId) === Number(currentAccount.account_id)
        ? currentAccount
        : await resolveAccount(userId, nextAccountId);

    if (data.account_id !== undefined && nextAccount.is_active === false) {
      throw new ApiError(400, "Account is not active");
    }

    const nextType = requestedNormalizedType;
    if (
      String(nextAccount.type || "").toLowerCase() === "credit_card" &&
      nextType !== "expense" &&
      nextType !== "refund" &&
      nextType !== "transfer"
    ) {
      throw new ApiError(
        400,
        "Credit card accounts only support expense, refund, or repayment transfer transactions"
      );
    }

    const nextCategoryId = data.category_id ?? transaction.category_id;
    if (nextType !== "transfer") {
      const nextCategory = await resolveCategory(userId, nextCategoryId);
      const expectedCategoryType = nextType === "refund" ? "expense" : nextType;
      if (nextCategory.type && normalizeTransactionType(nextCategory.type) !== expectedCategoryType) {
        throw new ApiError(400, "Selected category type does not match transaction type");
      }
    }

    const nextAmountMinor = data.amount_minor ?? transaction.amount_minor;
    const nextTimestamp = data.timestamp ?? transaction.timestamp;
    const nextCurrency = (
      data.currency ??
      (data.account_id !== undefined ? nextAccount.currency_code : transaction.currency)
    )
      .toString()
      .toUpperCase();
    const currencyExists = await Currency.findByPk(nextCurrency);
    if (!currencyExists) {
      throw new ApiError(400, "Invalid currency code");
    }

    const shouldReprice =
      data.amount_minor !== undefined ||
      data.currency !== undefined ||
      data.account_id !== undefined ||
      data.type !== undefined ||
      data.timestamp !== undefined;

    const allowed = {};
    if (data.description !== undefined) allowed.description = data.description;
    if (data.notes !== undefined) allowed.notes = resolveValidatedNotes(data.notes) ?? null;
    if (data.metadata !== undefined) {
      allowed.metadata =
        isRefundTransaction(transaction)
          ? { ...metadata, ...data.metadata }
          : data.metadata;
    }
    if (data.source !== undefined) allowed.source = data.source;
    if (data.timestamp !== undefined) allowed.timestamp = data.timestamp;
    if (data.accounting_date !== undefined) allowed.accounting_date = data.accounting_date;

    if (data.account_id !== undefined) allowed.account_id = nextAccountId;
    if (data.category_id !== undefined) allowed.category_id = nextCategoryId;
    if (data.amount_minor !== undefined) allowed.amount_minor = nextAmountMinor;
    if (data.type !== undefined) allowed.type = nextType;
    if (data.currency !== undefined || data.account_id !== undefined) allowed.currency = nextCurrency;

    if (shouldReprice) {
      const { baseCurrency, amountBaseMinor, fxRate } = await computeFxSnapshot(userId, {
        amountMinor: nextAmountMinor,
        currency: nextCurrency,
        account: nextAccount,
        timestamp: nextTimestamp,
      });

      allowed.account_id = nextAccountId;
      allowed.category_id = nextCategoryId;
      allowed.amount_minor = nextAmountMinor;
      allowed.currency = nextCurrency;
      allowed.base_currency = baseCurrency;
      allowed.amount_base_minor = amountBaseMinor;
      allowed.fx_rate_id = fxRate.fx_rate_id;
      allowed.type = nextType;
      allowed.timestamp = nextTimestamp;
    }

    await sequelize.transaction(async (dbTransaction) => {
      const lockedAccounts = await lockAccountsForUpdate(
        userId,
        [currentAccount.account_id, nextAccount.account_id],
        dbTransaction
      );
      const lockedCurrentAccount = lockedAccounts.get(Number(currentAccount.account_id));
      const lockedNextAccount = lockedAccounts.get(Number(nextAccount.account_id));

      const freshTx =
        (await Transaction.findOne({
          where: { transaction_id: transactionId, user_id: userId },
          transaction: dbTransaction,
        })) || transaction;

      const oldDelta = getBalanceDeltaFromTransaction(freshTx);
      const newDelta = shouldReprice
        ? getBalanceDelta(nextType, nextAmountMinor, {
            savings_mode: getSavingsMode(metadata),
            transfer_leg: getTransferLeg(metadata),
            transfer_role: metadata.transfer_role ?? null,
            metadata,
          })
        : oldDelta;

      if (lockedCurrentAccount.account_id === lockedNextAccount.account_id) {
        const deltaDiff = newDelta - oldDelta;
        if (deltaDiff !== 0) {
          await applyBalanceDelta(lockedCurrentAccount, deltaDiff, dbTransaction);
        }
      } else {
        await applyBalanceDelta(lockedCurrentAccount, -oldDelta, dbTransaction);
        await applyBalanceDelta(lockedNextAccount, newDelta, dbTransaction);
      }

      await freshTx.update(allowed, { transaction: dbTransaction });

      if (
        ((isTransferSavingsTransaction(freshTx) && isInternalTransferSavings(freshTx)) ||
          isCreditCardRepaymentTransaction(freshTx)) &&
        data.timestamp !== undefined
      ) {
        const groupId = freshTx.transfer_group_id || metadata.transfer_group_id;
        if (groupId) {
          await Transaction.update(
            { timestamp: data.timestamp },
            {
              where: {
                user_id: userId,
                metadata: { [Op.contains]: { transfer_group_id: groupId, transfer_leg: "mirror" } },
              },
              transaction: dbTransaction,
            }
          );
        }
      }
    });

    const updatedTransaction = await Transaction.findOne({
      where: { transaction_id: transactionId, user_id: userId },
      include: [accountInclude, fxRateInclude, categoryInclude],
    });

    logger.info({ userId, transactionId }, "Transaction updated");
    return mapTransactionDetailDTO(updatedTransaction);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error updating transaction", 500);
  }
}

/**
 * Soft-delete transaction and reverse account balance.
 */
async function deleteTransaction(userId, transactionId) {
  logger.info({ userId, transactionId }, "deleteTransaction called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }
  if (transactionId === undefined || transactionId === null || transactionId === "") {
    throw new ApiError(400, "Transaction ID is required");
  }

  try {
    let deletedCount = 0;

    await sequelize.transaction(async (dbTransaction) => {
      const transaction = await Transaction.findOne({
        where: { transaction_id: transactionId, user_id: userId },
        transaction: dbTransaction,
      });
      if (!transaction) {
        throw new ApiError(404, "Transaction not found");
      }

      const linked = await findLinkedTransactions(userId, transaction, dbTransaction);
      const dedupedLinkedMap = new Map();
      for (const leg of linked || []) {
        dedupedLinkedMap.set(Number(leg.transaction_id), leg);
      }
      const dedupedLinked = Array.from(dedupedLinkedMap.values()).sort(
        (left, right) =>
          Number(left.account_id) - Number(right.account_id) ||
          Number(left.transaction_id) - Number(right.transaction_id)
      );

      const lockOpt = dbTransaction?.LOCK?.UPDATE ? { lock: dbTransaction.LOCK.UPDATE } : {};
      const reversalsByAccountId = new Map();
      for (const leg of dedupedLinked) {
        const reverseDelta = -getBalanceDeltaFromTransaction(leg);
        if (reverseDelta !== 0) {
          const accountId = Number(leg.account_id);
          reversalsByAccountId.set(accountId, (reversalsByAccountId.get(accountId) || 0) + reverseDelta);
        }
      }

      const sortedAccountIds = Array.from(reversalsByAccountId.keys()).sort((a, b) => a - b);
      for (const accountId of sortedAccountIds) {
        const account = await Account.findOne({
          where: { account_id: accountId, user_id: userId },
          transaction: dbTransaction,
          ...lockOpt,
        });
        if (account) {
          const delta = reversalsByAccountId.get(accountId) || 0;
          await applyBalanceDelta(account, delta, dbTransaction);
        }
      }

      await cleanupRepaymentStatementAllocations(userId, dedupedLinked, dbTransaction);

      for (const leg of dedupedLinked) {
        await leg.destroy({ transaction: dbTransaction });
      }
      deletedCount = dedupedLinked.length;
    });

    logger.info({ userId, transactionId, deletedCount }, "Transaction deleted");
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error deleting transaction", 500);
  }
}

async function resolveScopedTransactions(
  userId,
  scope,
  { dbTransaction = null, include = [], order = [["transaction_id", "ASC"]], checkExpectedTotal = false } = {}
) {
  if (!scope || (scope.mode !== "ids" && scope.mode !== "filter")) {
    throw new ApiError(400, "Invalid bulk selection scope");
  }

  const txOpts = dbTransaction ? { transaction: dbTransaction } : {};

  if (scope.mode === "ids") {
    const uniqueIds = [...new Set((scope.transaction_ids || []).map((id) => Number(id)))].filter(
      (id) => Number.isInteger(id) && id > 0
    );
    if (uniqueIds.length === 0) {
      throw new ApiError(400, "Select at least 1 transaction");
    }

    const rows = await Transaction.findAll({
      where: {
        user_id: userId,
        transaction_id: { [Op.in]: uniqueIds },
      },
      include,
      order,
      ...txOpts,
    });

    if (rows.length !== uniqueIds.length) {
      throw new ApiError(404, "One or more selected transactions could not be found");
    }

    return { rows, matchedTotal: rows.length };
  }

  const where = buildTransactionsWhere(userId, scope.filters || {});
  const totalMatching = await Transaction.count({ where, ...txOpts });

  if (checkExpectedTotal && scope.expected_total != null && Number(totalMatching) !== Number(scope.expected_total)) {
    throw new ApiError(
      409,
      `Matching transactions changed (${scope.expected_total} expected, ${totalMatching} found). Refresh and review your selection before continuing.`
    );
  }

  const uniqueExcluded = [...new Set((scope.exclude_ids || []).map((id) => Number(id)))].filter(
    (id) => Number.isInteger(id) && id > 0
  );
  const selectionWhere =
    uniqueExcluded.length > 0 ? { ...where, transaction_id: { [Op.notIn]: uniqueExcluded } } : where;

  const rows = await Transaction.findAll({
    where: selectionWhere,
    include,
    order,
    ...txOpts,
  });

  if (!rows || rows.length === 0) {
    throw new ApiError(400, "No matching transactions selected");
  }

  return { rows, matchedTotal: totalMatching };
}

async function collectLinkedTransactionGroup(userId, selectedRows, dbTransaction = null) {
  const byId = new Map();
  const transferGroupIds = new Set();
  const amortizationGroupIds = new Set();

  for (const tx of selectedRows) {
    byId.set(Number(tx.transaction_id), tx);
    const meta = getTransactionMetadata(tx);
    const groupId = tx.transfer_group_id || meta.transfer_group_id;
    if (groupId) {
      transferGroupIds.add(String(groupId));
    }
    const amortGroupId = getAmortizationGroupId(meta);
    if (amortGroupId) {
      amortizationGroupIds.add(String(amortGroupId));
    }
  }

  const groupConditions = [];
  for (const groupId of transferGroupIds) {
    groupConditions.push({ transfer_group_id: groupId });
    groupConditions.push({ metadata: { [Op.contains]: { transfer_group_id: groupId } } });
  }
  for (const groupId of amortizationGroupIds) {
    groupConditions.push({ metadata: { [Op.contains]: { amortization: { group_id: groupId } } } });
  }

  if (groupConditions.length > 0) {
    const linkedRows = await Transaction.findAll({
      where: {
        user_id: userId,
        [Op.or]: groupConditions,
      },
      ...(dbTransaction ? { transaction: dbTransaction } : {}),
    });
    for (const linkedTx of linkedRows || []) {
      byId.set(Number(linkedTx.transaction_id), linkedTx);
    }
  }

  const allAffectedRows = Array.from(byId.values()).sort(
    (left, right) =>
      Number(left.account_id) - Number(right.account_id) ||
      Number(left.transaction_id) - Number(right.transaction_id)
  );
  const linkedExtraCount = Math.max(0, allAffectedRows.length - selectedRows.length);
  return { allAffectedRows, linkedExtraCount };
}

function inspectBulkSelectionMetadata(rows, { effectiveDeleteCount, linkedExtraCount }) {
  const distinctTypes = [...new Set(rows.map((tx) => normalizeTransactionType(tx.type)))];
  const hasMixedTypes = distinctTypes.length > 1;
  const hasMirrorLeg = rows.some((tx) => getTransactionMetadata(tx).transfer_leg === "mirror");
  const hasInternalTransfer = rows.some((tx) => {
    return (
      (isTransferSavingsTransaction(tx) && isInternalTransferSavings(tx)) ||
      normalizeTransactionType(tx.type) === "transfer" ||
      isCreditCardRepaymentTransaction(tx)
    );
  });
  const hasAmortizedSlice = rows.some((tx) => Boolean(getAmortizationGroupId(tx)));

  let recategorizeBlockReason = null;
  if (hasMixedTypes) {
    recategorizeBlockReason = "mixed_types";
  } else if (hasMirrorLeg || hasInternalTransfer || hasAmortizedSlice) {
    recategorizeBlockReason = "linked_transactions";
  }

  const firstCategoryId = rows[0]?.category_id != null ? Number(rows[0].category_id) : null;
  const commonCategoryId =
    firstCategoryId != null && rows.every((tx) => Number(tx.category_id) === firstCategoryId)
      ? firstCategoryId
      : null;

  return {
    matched_count: rows.length,
    effective_delete_count: effectiveDeleteCount,
    linked_extra_count: linkedExtraCount,
    distinct_types: distinctTypes,
    has_mixed_types: hasMixedTypes,
    has_internal_transfer: hasInternalTransfer,
    has_mirror_leg: hasMirrorLeg,
    has_amortized_slice: hasAmortizedSlice,
    can_bulk_recategorize: !hasMixedTypes && distinctTypes.length === 1 && !recategorizeBlockReason,
    recategorize_block_reason: recategorizeBlockReason,
    common_category_id: commonCategoryId,
  };
}

/**
 * Preview bulk selection scope before destructive delete or category reassignment.
 */
async function previewBulkTransactions(userId, { scope }) {
  logger.info({ userId, scopeMode: scope?.mode }, "previewBulkTransactions called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const { rows } = await resolveScopedTransactions(userId, scope, { checkExpectedTotal: false });
    const { allAffectedRows, linkedExtraCount } = await collectLinkedTransactionGroup(userId, rows);
    return inspectBulkSelectionMetadata(rows, {
      effectiveDeleteCount: allAffectedRows.length,
      linkedExtraCount,
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error previewing bulk transaction selection", 500);
  }
}

/**
 * Atomically update category_id for eligible compatible transactions.
 * Rejects mixed types, internal transfers, mirror legs, and spread expense slices.
 */
async function bulkUpdateTransactionCategory(userId, { scope, category_id }) {
  logger.info({ userId, scopeMode: scope?.mode, categoryId: category_id }, "bulkUpdateTransactionCategory called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const result = await sequelize.transaction(async (dbTransaction) => {
      const { rows } = await resolveScopedTransactions(userId, scope, {
        dbTransaction,
        checkExpectedTotal: true,
      });

      const distinctTypes = [...new Set(rows.map((tx) => normalizeTransactionType(tx.type)))];
      if (distinctTypes.length !== 1) {
        throw new ApiError(400, "Bulk category changes require transactions of a single type");
      }
      const singleType = distinctTypes[0];

      for (const tx of rows) {
        const meta = getTransactionMetadata(tx);
        if (meta.transfer_leg === "mirror") {
          throw new ApiError(400, "Transfer mirror transactions cannot be edited directly");
        }
        assertTransferEditableFields(tx, { category_id });
        assertAmortizationEditableFields(tx, { category_id });
      }

      const category = await resolveCategory(userId, category_id, dbTransaction);
      if (category.is_active === false) {
        throw new ApiError(400, "Selected category is not active");
      }

      const hiddenCategory = await UserHiddenCategory.findOne({
        where: { user_id: userId, category_id },
        transaction: dbTransaction,
      });
      if (hiddenCategory) {
        throw new ApiError(400, "Selected category is hidden");
      }

      if (category.type && normalizeTransactionType(category.type) !== (singleType === "refund" ? "expense" : singleType)) {
        throw new ApiError(400, "Selected category type does not match transaction type");
      }

      const targetIds = rows.map((tx) => Number(tx.transaction_id));
      await Transaction.update(
        { category_id },
        {
          where: {
            user_id: userId,
            transaction_id: { [Op.in]: targetIds },
          },
          transaction: dbTransaction,
        }
      );

      return {
        updated_count: targetIds.length,
        category_id,
        transaction_type: singleType,
      };
    });

    try {
      void createLog({
        user_id: userId,
        log_type: "audit",
        action: "transaction_bulk_category",
        entity: "transactions",
        details: {
          updated_count: result.updated_count,
          category_id: result.category_id,
          transaction_type: result.transaction_type,
          scope_mode: scope.mode,
        },
      });
    } catch {
      // Non-blocking audit log failure must not break committed mutation
    }

    logger.info({ userId, ...result }, "Bulk category update committed");
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error updating transaction categories", 500);
  }
}

/**
 * Atomically soft-delete selected transactions and linked transfer/amortization groups,
 * reversing each affected account balance deterministically in a single DB transaction.
 */
async function bulkDeleteTransactions(userId, { scope }) {
  logger.info({ userId, scopeMode: scope?.mode }, "bulkDeleteTransactions called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const result = await sequelize.transaction(async (dbTransaction) => {
      const { rows } = await resolveScopedTransactions(userId, scope, {
        dbTransaction,
        checkExpectedTotal: true,
      });

      const { allAffectedRows, linkedExtraCount } = await collectLinkedTransactionGroup(userId, rows, dbTransaction);
      const reversalsByAccountId = new Map();
      const affectedIds = [];

      for (const leg of allAffectedRows) {
        affectedIds.push(Number(leg.transaction_id));
        const reverseDelta = -getBalanceDeltaFromTransaction(leg);
        if (reverseDelta !== 0) {
          const accountId = Number(leg.account_id);
          reversalsByAccountId.set(accountId, (reversalsByAccountId.get(accountId) || 0) + reverseDelta);
        }
      }

      const sortedAccountIds = Array.from(reversalsByAccountId.keys()).sort((left, right) => left - right);
      if (sortedAccountIds.length > 0) {
        const lockOpt = dbTransaction?.LOCK?.UPDATE ? { lock: dbTransaction.LOCK.UPDATE } : {};
        const accounts = await Account.findAll({
          where: {
            user_id: userId,
            account_id: { [Op.in]: sortedAccountIds },
          },
          order: [["account_id", "ASC"]],
          transaction: dbTransaction,
          ...lockOpt,
        });

        const accountById = new Map((accounts || []).map((acc) => [Number(acc.account_id), acc]));
        for (const accountId of sortedAccountIds) {
          const delta = reversalsByAccountId.get(accountId) || 0;
          const account = accountById.get(accountId);
          if (account && delta !== 0) {
            await applyBalanceDelta(account, delta, dbTransaction);
          }
        }
      }

      await cleanupRepaymentStatementAllocations(userId, allAffectedRows, dbTransaction);

      await Transaction.destroy({
        where: {
          user_id: userId,
          transaction_id: { [Op.in]: affectedIds },
        },
        transaction: dbTransaction,
      });

      return {
        requested_count: rows.length,
        deleted_count: affectedIds.length,
        linked_extra_count: linkedExtraCount,
        affected_account_ids: sortedAccountIds,
      };
    });

    try {
      void createLog({
        user_id: userId,
        log_type: "audit",
        action: "transaction_bulk_delete",
        entity: "transactions",
        details: {
          requested_count: result.requested_count,
          deleted_count: result.deleted_count,
          linked_extra_count: result.linked_extra_count,
          scope_mode: scope.mode,
        },
      });
    } catch {
      // Non-blocking audit log failure must not break committed mutation
    }

    logger.info({ userId, ...result }, "Bulk transactions deleted");
    return result;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error deleting selected transactions", 500);
  }
}

/**
 * Export user-owned transactions in the active selection scope to RFC 4180 CSV.
 */
async function exportTransactionsCsv(userId, { scope, sort_by = "timestamp", sort_order = "desc" }) {
  logger.info({ userId, scopeMode: scope?.mode }, "exportTransactionsCsv called");

  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const sortColumn = sort_by === "amount_minor" ? "amount_minor" : "timestamp";
    const sortDirection = String(sort_order).toUpperCase() === "ASC" ? "ASC" : "DESC";

    const { rows } = await resolveScopedTransactions(userId, scope, {
      include: [accountInclude, categoryInclude],
      order: [
        [sortColumn, sortDirection],
        ["transaction_id", sortDirection],
      ],
      checkExpectedTotal: false,
    });

    const currencyCodes = [
      ...new Set(
        rows
          .map((tx) => String(tx.currency || "").trim().toUpperCase())
          .filter(Boolean)
      ),
    ];

    const minorUnitByCurrency = new Map();
    if (currencyCodes.length > 0) {
      const currencyRows = await Currency.findAll({
        where: { code: { [Op.in]: currencyCodes } },
        attributes: ["code", "minor_unit"],
        raw: true,
      });
      for (const cur of currencyRows || []) {
        minorUnitByCurrency.set(String(cur.code).toUpperCase(), Number(cur.minor_unit ?? 2));
      }
    }

    const destAccountIds = [
      ...new Set(
        rows
          .flatMap((tx) => {
            const meta = getTransactionMetadata(tx);
            return [meta.destination_account_id, meta.source_account_id];
          })
          .filter((id) => id != null)
          .map(Number)
      ),
    ];

    const accountNameMap = new Map();
    if (destAccountIds.length > 0) {
      const destAccounts = await Account.findAll({
        where: {
          user_id: userId,
          account_id: { [Op.in]: destAccountIds },
        },
        attributes: ["account_id", "name"],
        raw: true,
      });
      for (const acc of destAccounts || []) {
        accountNameMap.set(Number(acc.account_id), acc.name);
      }
    }

    const csv = serializeTransactionsToCsv(rows, {
      minorUnitByCurrency,
      accountNameMap,
    });

    try {
      void createLog({
        user_id: userId,
        log_type: "audit",
        action: "transaction_export",
        entity: "transactions",
        details: { count: rows.length, scope_mode: scope.mode },
      });
    } catch {
      // Non-blocking audit log failure
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    return {
      csv,
      count: rows.length,
      filename: `pocketpal-transactions-${dateStamp}.csv`,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error exporting transactions", 500);
  }
}

export {
  createTransaction,
  fetchTransactions,
  fetchTransactionSummary,
  fetchTransaction,
  updateTransaction,
  deleteTransaction,
  previewBulkTransactions,
  bulkUpdateTransactionCategory,
  bulkDeleteTransactions,
  exportTransactionsCsv,
  resolveBaseCurrency,
  computeAmountBaseMinor,
  isPrimarySavingsContribution,
  lockAccountsForUpdate,
  resolveCategory,
  resolveValidatedNotes,
  computeFxSnapshot,
  applyBalanceDelta,
  normalizeTransactionType,
};
