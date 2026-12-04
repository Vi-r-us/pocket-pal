import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";
import ApiError from "../utils/ApiError.js";
import { Op, fn, col, where as sequelizeWhere } from "sequelize";
import { sequelize } from "../db/sequelize.js";
import {
  BUDGET_FX_AS_OF,
  TRANSACTION_TYPE_NORMALIZATION_MAP,
  VALID_TRANSACTION_TYPE_INPUTS,
} from "../constants/constants.js";
import { isPrimarySavingsContribution } from "../utils/savingsTransaction.js";
import {
  Account,
  Budget,
  BudgetPeriod,
  Category,
  Currency,
  Transaction,
  User,
} from "../models/index.js";
import { getOrFetchRate } from "./fx.service.js";
import { createLog } from "./log.service.js";

const BUDGET_SECTION_TYPES = ["expense", "income", "savings"];
const EXPENSE_TYPE_INPUTS = [
  ...VALID_TRANSACTION_TYPE_INPUTS.filter(
    (type) => TRANSACTION_TYPE_NORMALIZATION_MAP[type] === "expense"
  ),
  "refund",
];
const BUDGET_LEDGER_TYPES = [...VALID_TRANSACTION_TYPE_INPUTS, "refund"];
const DEFAULT_DRILLDOWN_LIMIT = 10;
const MAX_DRILLDOWN_LIMIT = 50;

/**
 * Normalize transaction or category type strings into canonical budget section types.
 */
function normalizeBudgetType(rawType) {
  const normalized = TRANSACTION_TYPE_NORMALIZATION_MAP[String(rawType || "").toLowerCase()];
  if (normalized === "income" || normalized === "savings" || normalized === "expense") {
    return normalized;
  }
  if (normalized === "refund" || normalized === "transfer") {
    return normalized;
  }
  return "expense";
}

function getTypeInputsForBudgetType(budgetType) {
  if (budgetType === "expense") return EXPENSE_TYPE_INPUTS;
  return VALID_TRANSACTION_TYPE_INPUTS.filter((type) => normalizeBudgetType(type) === budgetType);
}

/**
 * Emit non-critical audit logs without failing budget reads or committed writes.
 */
async function writeAuditLogSafely(params) {
  try {
    await createLog(params);
  } catch (logErr) {
    logger.warn({ err: logErr, action: params?.action }, "Non-critical budget audit log failed");
  }
}

/**
 * Resolve base currency for budget writes: user.base_currency if set and valid,
 * else oldest account's currency_code. Throws if neither is configured.
 */
async function resolveBaseCurrencyForBudget(userId, transaction = null) {
  const queryOpts = transaction ? { transaction } : {};
  const user = await User.findByPk(userId, {
    attributes: ["user_id", "base_currency"],
    ...queryOpts,
  });
  if (user?.base_currency) {
    const exists = await Currency.findByPk(user.base_currency, queryOpts);
    if (exists) return user.base_currency;
  }
  const account = await Account.findOne({
    where: { user_id: userId },
    attributes: ["currency_code"],
    order: [["account_id", "ASC"]],
    ...queryOpts,
  });
  if (account?.currency_code) return account.currency_code;
  throw new ApiError(400, "Set base currency in profile or add an account to create budgets");
}

/**
 * Resolve summary currency for read operations even when no BudgetPeriod row exists.
 */
async function resolveSummaryCurrency(userId, period, transactions) {
  if (period?.currency_code) return period.currency_code;

  const user = await User.findByPk(userId, { attributes: ["user_id", "base_currency"] });
  if (user?.base_currency) {
    const exists = await Currency.findByPk(user.base_currency);
    if (exists) return user.base_currency;
  }

  const account = await Account.findOne({
    where: { user_id: userId },
    attributes: ["currency_code"],
    order: [["account_id", "ASC"]],
  });
  if (account?.currency_code) return account.currency_code;

  const txCurrency = transactions.find((tx) => tx?.base_currency)?.base_currency;
  return txCurrency || null;
}

/**
 * Compute numeric YYYYMM for the previous calendar month.
 */
function getPreviousYyyyMm(year, monthIndex) {
  const prevDate = new Date(Date.UTC(year, monthIndex - 1, 1));
  const prevYear = prevDate.getUTCFullYear();
  const prevMonth = String(prevDate.getUTCMonth() + 1).padStart(2, "0");
  return Number(`${prevYear}${prevMonth}`);
}

/**
 * Parse yyyyMm (e.g. 202602) to start and end of month in UTC alongside calendar metadata.
 * @returns {{ startDate: Date, endDate: Date, asOfDate: string, year: number, monthIndex: number, daysInMonth: number, previousYyyyMm: number }}
 */
function parseYyyyMm(yyyyMm) {
  const str = String(yyyyMm);
  const year = parseInt(str.slice(0, 4), 10);
  const monthIndex = parseInt(str.slice(4, 6), 10) - 1;
  const startDate = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999));
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  const daysInMonth = lastDay.getUTCDate();
  const asOfDate = lastDay.toISOString().slice(0, 10);
  const previousYyyyMm = getPreviousYyyyMm(year, monthIndex);
  return { startDate, endDate, asOfDate, year, monthIndex, daysInMonth, previousYyyyMm };
}

/**
 * Resolve effective reporting Date for a transaction (`accounting_date` taking precedence over `timestamp`).
 */
function resolveEffectiveTxDate(tx, fallbackDate = null) {
  const raw = tx?.accounting_date || tx?.timestamp;
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return fallbackDate ? new Date(fallbackDate) : null;
}

/**
 * Resolve the effective FX date for a transaction following BUDGET_FX_AS_OF,
 * clamping future dates to today (UTC) so upstream FX endpoints do not reject future periods.
 */
function resolveTxFxDate(tx, periodAsOfDate) {
  const todayUtc = new Date().toISOString().slice(0, 10);
  let chosen = periodAsOfDate;
  if (BUDGET_FX_AS_OF === "transaction_date") {
    const refDate = tx?.timestamp || tx?.accounting_date;
    if (refDate) {
      chosen = new Date(refDate).toISOString().slice(0, 10);
    }
  }
  return chosen > todayUtc ? todayUtc : chosen;
}

/**
 * Convert amount from one currency to another using FX rate and minor units.
 */
function convertAmount(amountMinor, rate, fromMinorUnit, toMinorUnit) {
  const fromScale = Math.pow(10, fromMinorUnit);
  const toScale = Math.pow(10, toMinorUnit);
  return Math.round((Number(amountMinor) * Number(rate) * toScale) / fromScale);
}

function createEmptySectionSummary() {
  return {
    planned_minor: 0,
    actual_minor: 0,
    budgeted_actual_minor: 0,
    unbudgeted_actual_minor: 0,
    remaining_minor: 0,
    utilization_percent: 0,
    planned_category_count: 0,
    unbudgeted_category_count: 0,
  };
}

/**
 * Create a per-request memoized FX and minor-unit converter targeting targetCurrency.
 */
function createSummaryConverter(targetCurrency) {
  const normalizedTarget = targetCurrency ? targetCurrency.toUpperCase() : null;
  const currencyMinorUnitCache = new Map();
  const fxRateCache = new Map();

  const getMinorUnit = async (currencyCode) => {
    const code = currencyCode.toUpperCase();
    if (currencyMinorUnitCache.has(code)) {
      return currencyMinorUnitCache.get(code);
    }
    const row = await Currency.findByPk(code);
    const minorUnit = row?.minor_unit ?? 2;
    currencyMinorUnitCache.set(code, minorUnit);
    return minorUnit;
  };

  return async (fromCurrency, amountMinor, fxDate) => {
    const numericAmount = Number(amountMinor) || 0;
    if (!normalizedTarget || !fromCurrency) return numericAmount;

    const normalizedFrom = fromCurrency.toUpperCase();
    if (normalizedFrom === normalizedTarget) return numericAmount;

    const cacheKey = `${normalizedFrom}->${normalizedTarget}@${fxDate}`;
    let rateRow = fxRateCache.get(cacheKey);
    if (!rateRow) {
      rateRow = await getOrFetchRate(normalizedFrom, normalizedTarget, fxDate);
      fxRateCache.set(cacheKey, rateRow);
    }

    const fromMinorUnit = await getMinorUnit(normalizedFrom);
    const toMinorUnit = await getMinorUnit(normalizedTarget);
    return convertAmount(numericAmount, rateRow.rate, fromMinorUnit, toMinorUnit);
  };
}

/**
 * PUT budgets for a month. Atomically creates/updates category budgets (idempotent).
 */
async function putBudgetMonth(userId, yyyyMm, { categoryBudgets }) {
  logger.info({ userId, yyyyMm, count: categoryBudgets?.length }, "putBudgetMonth called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }
  if (!Array.isArray(categoryBudgets) || categoryBudgets.length === 0) {
    throw new ApiError(400, "At least one category budget is required");
  }

  const categoryIds = categoryBudgets.map((cb) => Number(cb.category_id));
  const uniqueCategoryIds = [...new Set(categoryIds)];
  if (uniqueCategoryIds.length !== categoryIds.length) {
    throw new ApiError(400, "Duplicate category_id in categoryBudgets");
  }

  try {
    await sequelize.transaction(async (transaction) => {
      const currencyCode = await resolveBaseCurrencyForBudget(userId, transaction);

      const categories = await Category.findAll({
        where: {
          category_id: { [Op.in]: uniqueCategoryIds },
          [Op.or]: [{ user_id: null }, { user_id: userId }],
        },
        attributes: ["category_id", "name", "type", "is_active"],
        transaction,
      });

      const categoryMap = new Map(categories.map((cat) => [Number(cat.category_id), cat]));
      for (const cb of categoryBudgets) {
        const cat = categoryMap.get(Number(cb.category_id));
        if (!cat) {
          throw new ApiError(404, `Category ${cb.category_id} not found`);
        }
        if (cat.is_active === false) {
          throw new ApiError(400, `Category "${cat.name || cb.category_id}" is inactive and cannot be budgeted`);
        }
      }

      const [period] = await BudgetPeriod.findOrCreate({
        where: { user_id: userId, yyyy_mm: yyyyMm },
        defaults: { user_id: userId, yyyy_mm: yyyyMm, currency_code: currencyCode },
        transaction,
      });

      for (const cb of categoryBudgets) {
        await Budget.upsert(
          {
            budget_period_id: period.budget_period_id,
            category_id: cb.category_id,
            amount_minor: cb.amount_minor,
          },
          { conflictFields: ["budget_period_id", "category_id"], transaction }
        );
      }
    });

    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "budget_set_success",
      entity: "budget",
      entity_id: String(yyyyMm),
      details: { category_count: categoryBudgets.length },
    });

    logger.info({ userId, yyyyMm, count: categoryBudgets.length }, "Budgets updated");
    return await getBudgetMonth(userId, yyyyMm);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "budget_set_fail",
      entity: "budget",
      entity_id: String(yyyyMm),
      message: err?.message?.slice(0, 200),
    });
    throw handleServerError(err, "Error setting budgets", 500);
  }
}

/**
 * GET budgets for a month.
 */
async function getBudgetMonth(userId, yyyyMm) {
  logger.info({ userId, yyyyMm }, "getBudgetMonth called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const period = await BudgetPeriod.findOne({
      where: { user_id: userId, yyyy_mm: yyyyMm },
      include: [
        {
          model: Budget,
          as: "budgets",
          include: [
            { model: Category, as: "category", attributes: ["category_id", "name", "type", "icon_key"] },
          ],
        },
      ],
    });

    if (!period) return { budgets: [], currency_code: null, yyyy_mm: yyyyMm };

    const budgets = period.budgets || [];
    return {
      budgets,
      currency_code: period.currency_code,
      yyyy_mm: period.yyyy_mm,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching budgets", 500);
  }
}

/**
 * DELETE a single category budget for a month atomically.
 * Preserves historical transactions and account balances.
 */
async function deleteBudgetCategory(userId, yyyyMm, categoryId) {
  logger.info({ userId, yyyyMm, categoryId }, "deleteBudgetCategory called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  try {
    await sequelize.transaction(async (transaction) => {
      const period = await BudgetPeriod.findOne({
        where: { user_id: userId, yyyy_mm: yyyyMm },
        attributes: ["budget_period_id"],
        transaction,
      });

      if (!period) {
        throw new ApiError(404, "No budget period found for this month");
      }

      const deletedCount = await Budget.destroy({
        where: {
          budget_period_id: period.budget_period_id,
          category_id: categoryId,
        },
        transaction,
      });

      if (!deletedCount) {
        throw new ApiError(404, "Budget category not found for this month");
      }
    });

    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "budget_delete_success",
      entity: "budget",
      entity_id: `${yyyyMm}:${categoryId}`,
    });

    return await getBudgetMonth(userId, yyyyMm);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "budget_delete_fail",
      entity: "budget",
      entity_id: `${yyyyMm}:${categoryId}`,
      message: err?.message?.slice(0, 200),
    });
    throw handleServerError(err, "Error deleting budget category", 500);
  }
}

/**
 * Build standard UTC month/window filter using COALESCE(accounting_date, timestamp).
 */
function buildTransactionDateWindowWhere(userId, startDate, endDate, extraWhere = {}) {
  return {
    user_id: userId,
    type: { [Op.in]: BUDGET_LEDGER_TYPES },
    ...extraWhere,
    [Op.and]: [
      sequelizeWhere(fn("COALESCE", col("accounting_date"), col("timestamp")), {
        [Op.between]: [startDate, endDate],
      }),
    ],
  };
}

/**
 * Load BudgetPeriod row for user + yyyyMm including budgeted categories.
 */
async function loadBudgetPeriodWithBudgets(userId, yyyyMm) {
  return BudgetPeriod.findOne({
    where: { user_id: userId, yyyy_mm: yyyyMm },
    include: [
      {
        model: Budget,
        as: "budgets",
        include: [
          { model: Category, as: "category", attributes: ["category_id", "name", "type", "icon_key"] },
        ],
      },
    ],
  });
}

/**
 * Batch-resolve category metadata for a list of category IDs.
 */
async function fetchCategoriesMap(categoryIds) {
  let categoryMap = new Map();
  if (categoryIds.length > 0 && typeof Category.findAll === "function") {
    const uniqueIds = [...new Set(categoryIds.map((id) => Number(id)))];
    const fetchedCategories = await Category.findAll({
      where: { category_id: { [Op.in]: uniqueIds } },
      attributes: ["category_id", "name", "type", "icon_key"],
      raw: true,
    });
    if (Array.isArray(fetchedCategories)) {
      categoryMap = new Map(fetchedCategories.map((cat) => [Number(cat.category_id), cat]));
    }
  }
  return categoryMap;
}

/**
 * Batch-resolve user-owned account display metadata without exposing secrets.
 */
async function fetchAccountsMap(userId, accountIds) {
  let accountMap = new Map();
  const uniqueIds = [...new Set(accountIds.filter((id) => id != null).map((id) => Number(id)))];
  if (uniqueIds.length > 0 && typeof Account.findAll === "function") {
    const fetchedAccounts = await Account.findAll({
      where: {
        user_id: userId,
        account_id: { [Op.in]: uniqueIds },
      },
      attributes: ["account_id", "name", "currency_code"],
      raw: true,
    });
    if (Array.isArray(fetchedAccounts)) {
      accountMap = new Map(fetchedAccounts.map((acc) => [Number(acc.account_id), acc]));
    }
  }
  return accountMap;
}

/**
 * Filter mirror savings legs, apply per-transaction FX conversion with memoized lookups,
 * and annotate effective UTC reporting dates.
 */
async function normalizeBudgetTransactions(
  transactions,
  { targetCurrency, periodAsOfDate, convertFn, fallbackDate = null }
) {
  const normalized = [];
  for (const tx of transactions || []) {
    const rawNormalizedType = normalizeBudgetType(tx.type);
    if (rawNormalizedType === "transfer") {
      continue;
    }
    if (rawNormalizedType === "savings" && !isPrimarySavingsContribution(tx)) {
      continue;
    }
    const curr = (tx.base_currency || targetCurrency || "").toUpperCase();
    const fxDate = resolveTxFxDate(tx, periodAsOfDate);
    const convertedBaseMinor = await convertFn(curr, Number(tx.amount_base_minor) || 0, fxDate);
    const isContraRefund = rawNormalizedType === "refund";
    const txType = isContraRefund ? "expense" : rawNormalizedType;
    const convertedMinor = isContraRefund ? -Math.abs(convertedBaseMinor) : convertedBaseMinor;
    const effectiveDate = resolveEffectiveTxDate(tx, fallbackDate);
    normalized.push({
      ...tx,
      normalizedType: txType,
      isContraRefund,
      convertedMinor,
      effectiveDate,
    });
  }
  return normalized;
}

/**
 * Compute sections, category summaries, unbudgeted categories, and totals from one normalized month ledger.
 */
async function loadAndAggregateBudgetMonth(userId, yyyyMm) {
  const period = await loadBudgetPeriodWithBudgets(userId, yyyyMm);
  const monthMeta = parseYyyyMm(yyyyMm);
  const { startDate, endDate, asOfDate } = monthMeta;

  const rawTransactions = await Transaction.findAll({
    where: buildTransactionDateWindowWhere(userId, startDate, endDate),
    attributes: [
      "category_id",
      "base_currency",
      "amount_base_minor",
      "type",
      "metadata",
      "timestamp",
      "accounting_date",
    ],
    raw: true,
  });

  const targetCurrency = await resolveSummaryCurrency(userId, period, rawTransactions);
  const convertFn = createSummaryConverter(targetCurrency);
  const normalizedTransactions = await normalizeBudgetTransactions(rawTransactions, {
    targetCurrency,
    periodAsOfDate: asOfDate,
    convertFn,
    fallbackDate: startDate,
  });

  const txBuckets = new Map();
  for (const tx of normalizedTransactions) {
    const catId = Number(tx.category_id);
    const key = `${catId}:${tx.normalizedType}`;
    let entry = txBuckets.get(key);
    if (!entry) {
      entry = {
        categoryId: catId,
        type: tx.normalizedType,
        txCount: 0,
        actualMinor: 0,
      };
      txBuckets.set(key, entry);
    }
    entry.txCount += 1;
    entry.actualMinor += tx.convertedMinor;
  }

  const sections = {
    expense: createEmptySectionSummary(),
    income: createEmptySectionSummary(),
    savings: createEmptySectionSummary(),
  };

  const summaries = [];
  const consumedKeys = new Set();

  for (const budget of period?.budgets || []) {
    const catId = Number(budget.category_id);
    const category = budget.category ?? null;
    const catType = normalizeBudgetType(category?.type);
    const bucketKey = `${catId}:${catType}`;
    consumedKeys.add(bucketKey);

    const budgetAmount = Number(budget.amount_minor) || 0;
    const actualMinor = txBuckets.get(bucketKey)?.actualMinor ?? 0;
    const utilizationPercent =
      budgetAmount > 0 ? Number(((actualMinor / budgetAmount) * 100).toFixed(2)) : 0;

    sections[catType].planned_minor += budgetAmount;
    sections[catType].budgeted_actual_minor += actualMinor;
    sections[catType].planned_category_count += 1;

    summaries.push({
      budget_id: budget.budget_id,
      category_id: catId,
      category,
      category_type: catType,
      amount_minor: budgetAmount,
      actual_minor: actualMinor,
      spent_minor: actualMinor,
      remaining_minor: budgetAmount - actualMinor,
      utilization_percent: utilizationPercent,
    });
  }

  const unbudgetedExpenseRaw = [];
  for (const [key, entry] of txBuckets.entries()) {
    if (consumedKeys.has(key)) continue;

    const section = sections[entry.type];
    section.unbudgeted_actual_minor += entry.actualMinor;
    if (entry.actualMinor > 0 || entry.txCount > 0) {
      section.unbudgeted_category_count += 1;
    }

    if (entry.type === "expense" && entry.actualMinor > 0) {
      unbudgetedExpenseRaw.push({
        category_id: entry.categoryId,
        actual_minor: entry.actualMinor,
        transaction_count: entry.txCount,
      });
    }
  }

  const unbudgetedCategoryMap = await fetchCategoriesMap(
    unbudgetedExpenseRaw.map((row) => row.category_id)
  );

  const unbudgetedExpenseCategories = unbudgetedExpenseRaw
    .map((row) => ({
      category_id: row.category_id,
      category: unbudgetedCategoryMap.get(row.category_id) ?? {
        category_id: row.category_id,
        name: "Uncategorized",
        type: "expense",
        icon_key: null,
      },
      actual_minor: row.actual_minor,
      transaction_count: row.transaction_count,
    }))
    .sort((a, b) => b.actual_minor - a.actual_minor || a.category_id - b.category_id);

  for (const type of BUDGET_SECTION_TYPES) {
    const section = sections[type];
    section.actual_minor = section.budgeted_actual_minor + section.unbudgeted_actual_minor;
    section.remaining_minor = section.planned_minor - section.actual_minor;
    section.utilization_percent =
      section.planned_minor > 0
        ? Number(((section.actual_minor / section.planned_minor) * 100).toFixed(2))
        : 0;
  }

  return {
    period,
    monthMeta,
    targetCurrency,
    convertFn,
    normalizedTransactions,
    sections,
    summaries,
    unbudgetedExpenseCategories,
    totals: {
      budget_minor: sections.expense.planned_minor,
      spent_minor: sections.expense.actual_minor,
      unbudgeted_spent_minor: sections.expense.unbudgeted_actual_minor,
      savings_minor: sections.savings.actual_minor,
      remaining_minor: sections.expense.remaining_minor,
      currency_code: targetCurrency,
    },
  };
}

function buildMonthStatus(yyyyMm, monthMeta, now = new Date()) {
  const todayUtcDateStr = now.toISOString().slice(0, 10);
  const currentUtcYyyyMm = Number(todayUtcDateStr.slice(0, 4) + todayUtcDateStr.slice(5, 7));
  const currentUtcDay = Number(todayUtcDateStr.slice(8, 10));

  if (yyyyMm < currentUtcYyyyMm) {
    return {
      monthStatus: "past",
      cutoffDay: monthMeta.daysInMonth,
      cutoffDate: monthMeta.asOfDate,
    };
  }
  if (yyyyMm === currentUtcYyyyMm) {
    const cutoffDay = Math.min(currentUtcDay, monthMeta.daysInMonth);
    return {
      monthStatus: "current",
      cutoffDay,
      cutoffDate: todayUtcDateStr,
    };
  }
  return {
    monthStatus: "future",
    cutoffDay: 0,
    cutoffDate: null,
  };
}

function buildPaceSeriesForType(type, monthMeta, cutoffInfo, sectionSummary, normalizedTransactions) {
  const { year, monthIndex, daysInMonth } = monthMeta;
  const { cutoffDay } = cutoffInfo;
  const plannedMinor = sectionSummary.planned_minor;
  const actualMinor = sectionSummary.actual_minor;
  const dailyTotals = new Array(daysInMonth).fill(0);

  let futureAttributedMinor = 0;
  let maxActiveDay = 0;

  for (const tx of normalizedTransactions) {
    if (tx.normalizedType !== type) continue;
    const effective = tx.effectiveDate;
    const rawDay = effective ? effective.getUTCDate() : 1;
    const day = Math.min(daysInMonth, Math.max(1, rawDay));
    dailyTotals[day - 1] += tx.convertedMinor;
    if (day > maxActiveDay) maxActiveDay = day;
    if (day > cutoffDay) {
      futureAttributedMinor += tx.convertedMinor;
    }
  }

  const lastPlottedDay =
    cutoffDay > 0
      ? Math.max(cutoffDay, futureAttributedMinor > 0 ? maxActiveDay : 0)
      : actualMinor > 0
        ? maxActiveDay
        : 0;

  const dailyTargetMinor = Math.round(plannedMinor / daysInMonth);
  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const days = [];
  let runningActual = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const isElapsed = day <= cutoffDay;
    const hasPlot = day <= lastPlottedDay;
    const dayActual = dailyTotals[day - 1];
    runningActual += dayActual;

    days.push({
      day,
      date: `${monthPrefix}-${String(day).padStart(2, "0")}`,
      is_elapsed: isElapsed,
      actual_daily_minor: hasPlot ? dayActual : null,
      actual_cumulative_minor: hasPlot ? runningActual : null,
      planned_daily_minor: dailyTargetMinor,
      planned_cumulative_minor: Math.round((plannedMinor * day) / daysInMonth),
    });
  }

  return {
    planned_minor: plannedMinor,
    actual_minor: actualMinor,
    daily_target_minor: dailyTargetMinor,
    future_attributed_minor: futureAttributedMinor,
    has_activity_or_plan: plannedMinor > 0 || actualMinor > 0,
    days,
  };
}

function buildDeterministicInsights(summaries, sections, unbudgetedExpenseCategories) {
  const expenseRows = summaries.filter((row) => row.category_type === "expense");
  const overRows = [];
  const nearRows = [];

  for (const row of expenseRows) {
    if (row.amount_minor <= 0) {
      if (row.actual_minor > 0) overRows.push(row);
      continue;
    }
    if (row.utilization_percent > 100) {
      overRows.push(row);
    } else if (row.utilization_percent >= 85) {
      nearRows.push(row);
    }
  }

  overRows.sort(
    (a, b) =>
      b.actual_minor - b.amount_minor - (a.actual_minor - a.amount_minor) ||
      b.utilization_percent - a.utilization_percent ||
      String(a.category?.name || "").localeCompare(String(b.category?.name || ""))
  );
  nearRows.sort(
    (a, b) =>
      b.utilization_percent - a.utilization_percent ||
      b.actual_minor - a.actual_minor ||
      String(a.category?.name || "").localeCompare(String(b.category?.name || ""))
  );

  const insights = [];

  if (overRows.length > 0) {
    const top = overRows[0];
    insights.push({
      code: "over_budget",
      severity: "over",
      count: overRows.length,
      top_category_id: top.category_id,
      top_category_name: top.category?.name || "Category",
      amount_minor: top.actual_minor - top.amount_minor,
      utilization_percent: top.utilization_percent,
      action: { kind: "filter_categories", category_type: "expense", health_filter: "over" },
    });
  }

  if (nearRows.length > 0) {
    const top = nearRows[0];
    insights.push({
      code: "near_limit",
      severity: "warn",
      count: nearRows.length,
      top_category_id: top.category_id,
      top_category_name: top.category?.name || "Category",
      amount_minor: top.remaining_minor,
      utilization_percent: top.utilization_percent,
      action: { kind: "filter_categories", category_type: "expense", health_filter: "near" },
    });
  }

  if (sections.expense.unbudgeted_actual_minor > 0) {
    const topUnbudgeted = unbudgetedExpenseCategories[0] ?? null;
    insights.push({
      code: "unbudgeted_expense",
      severity: "warn",
      count: unbudgetedExpenseCategories.length,
      top_category_id: topUnbudgeted?.category_id ?? null,
      top_category_name: topUnbudgeted?.category?.name ?? null,
      amount_minor: sections.expense.unbudgeted_actual_minor,
      utilization_percent: null,
      action: { kind: "open_unbudgeted" },
    });
  }

  if (overRows.length === 0 && nearRows.length === 0) {
    insights.push({
      code: "healthy",
      severity: "ok",
      count: expenseRows.length,
      top_category_id: null,
      top_category_name: null,
      amount_minor: null,
      utilization_percent: null,
      has_planned_expense_budgets: sections.expense.planned_category_count > 0,
      action: { kind: "filter_categories", category_type: "expense", health_filter: "all" },
    });
  }

  return insights;
}

async function buildPreviousMonthComparison(
  userId,
  monthMeta,
  cutoffInfo,
  targetCurrency,
  normalizedTransactions,
  expenseActualMinor
) {
  const { startDate, year, monthIndex, daysInMonth, previousYyyyMm } = monthMeta;
  const { monthStatus, cutoffDay } = cutoffInfo;

  if (monthStatus === "future") {
    return {
      previous_yyyy_mm: previousYyyyMm,
      comparison_mode: "none",
      currency_code: targetCurrency,
      current_window: null,
      previous_window: null,
      current_actual_minor: expenseActualMinor,
      previous_actual_minor: null,
      delta_minor: null,
      percent_change: null,
    };
  }

  const prevMeta = parseYyyyMm(previousYyyyMm);
  const currWindowDays = monthStatus === "current" ? cutoffDay : daysInMonth;
  const prevWindowDays =
    monthStatus === "current" ? Math.min(cutoffDay, prevMeta.daysInMonth) : prevMeta.daysInMonth;

  const currEnd =
    monthStatus === "current"
      ? new Date(Date.UTC(year, monthIndex, currWindowDays, 23, 59, 59, 999))
      : monthMeta.endDate;
  const prevEnd =
    monthStatus === "current"
      ? new Date(Date.UTC(prevMeta.year, prevMeta.monthIndex, prevWindowDays, 23, 59, 59, 999))
      : prevMeta.endDate;

  const currentWindowActualMinor =
    monthStatus === "current"
      ? normalizedTransactions
          .filter((tx) => {
            if (tx.normalizedType !== "expense") return false;
            const day = tx.effectiveDate ? tx.effectiveDate.getUTCDate() : 1;
            return day <= currWindowDays;
          })
          .reduce((sum, tx) => sum + tx.convertedMinor, 0)
      : expenseActualMinor;

  const prevRawTransactions = await Transaction.findAll({
    where: buildTransactionDateWindowWhere(userId, prevMeta.startDate, prevEnd, {
      type: { [Op.in]: EXPENSE_TYPE_INPUTS },
    }),
    attributes: ["base_currency", "amount_base_minor", "type", "timestamp", "accounting_date"],
    raw: true,
  });

  const comparisonCurrency =
    targetCurrency || prevRawTransactions.find((tx) => tx?.base_currency)?.base_currency || null;
  const comparisonConverter = createSummaryConverter(comparisonCurrency);

  let previousActualMinor = 0;
  for (const tx of prevRawTransactions || []) {
    const rawNormalized = normalizeBudgetType(tx.type);
    if (rawNormalized === "transfer") continue;
    const curr = (tx.base_currency || comparisonCurrency || "").toUpperCase();
    const fxDate = resolveTxFxDate(tx, prevMeta.asOfDate);
    const converted = await comparisonConverter(curr, Number(tx.amount_base_minor) || 0, fxDate);
    previousActualMinor += rawNormalized === "refund" ? -Math.abs(converted) : converted;
  }

  const deltaMinor = currentWindowActualMinor - previousActualMinor;
  const percentChange =
    previousActualMinor > 0
      ? Number(((deltaMinor / previousActualMinor) * 100).toFixed(1))
      : null;

  return {
    previous_yyyy_mm: previousYyyyMm,
    comparison_mode: monthStatus === "current" ? "elapsed_same_days" : "full_month",
    currency_code: comparisonCurrency,
    current_window: {
      from: startDate.toISOString().slice(0, 10),
      to: currEnd.toISOString().slice(0, 10),
      days: currWindowDays,
    },
    previous_window: {
      from: prevMeta.startDate.toISOString().slice(0, 10),
      to: prevEnd.toISOString().slice(0, 10),
      days: prevWindowDays,
    },
    current_actual_minor: currentWindowActualMinor,
    previous_actual_minor: previousActualMinor,
    delta_minor: deltaMinor,
    percent_change: percentChange,
  };
}

function buildSafeDrilldownContext(tx, normalizedType) {
  const context = {};
  const meta = tx?.metadata;
  if (meta && typeof meta === "object") {
    if (meta.amortization && typeof meta.amortization === "object") {
      const idx = Number(meta.amortization.index);
      const count = Number(meta.amortization.count);
      if (Number.isInteger(idx) && Number.isInteger(count) && count > 0) {
        context.amortization = {
          index: idx,
          count,
        };
      }
    }
    if (normalizedType === "savings" && typeof meta.savings_mode === "string") {
      context.savings_mode = meta.savings_mode;
    }
  }
  return Object.keys(context).length > 0 ? context : null;
}

function mapDrilldownTransactionItem(tx, { categoryInfo, accountInfo, targetCurrency }) {
  const effectiveIso = tx.effectiveDate
    ? tx.effectiveDate.toISOString()
    : tx.timestamp
      ? new Date(tx.timestamp).toISOString()
      : null;
  return {
    transaction_id: tx.transaction_id ?? null,
    description: typeof tx.description === "string" ? tx.description : "",
    effective_date: effectiveIso,
    timestamp: tx.timestamp ? new Date(tx.timestamp).toISOString() : effectiveIso,
    accounting_date: tx.accounting_date ? String(tx.accounting_date).slice(0, 10) : null,
    type: tx.normalizedType,
    source: tx.source || "manual",
    category_id: Number(tx.category_id),
    category_name: categoryInfo?.name || "Uncategorized",
    category_icon_key: categoryInfo?.icon_key ?? null,
    account_id: tx.account_id ?? null,
    account_name: accountInfo?.name ?? null,
    account_currency_code: accountInfo?.currency_code ?? null,
    original_amount_minor: Number(tx.amount_minor ?? tx.amount_base_minor ?? 0),
    original_currency: tx.currency || tx.base_currency || targetCurrency || null,
    base_amount_minor: Number(tx.amount_base_minor ?? 0),
    base_currency: tx.base_currency || targetCurrency || null,
    converted_amount_minor: tx.convertedMinor,
    summary_currency: targetCurrency || null,
    context: buildSafeDrilldownContext(tx, tx.normalizedType),
  };
}

function sortNormalizedTransactionsForDrilldown(normalizedTransactions, sortOrder = "desc") {
  const dir = String(sortOrder).toLowerCase() === "asc" ? 1 : -1;
  return [...normalizedTransactions].sort((left, right) => {
    const leftTime = left.effectiveDate ? left.effectiveDate.getTime() : 0;
    const rightTime = right.effectiveDate ? right.effectiveDate.getTime() : 0;
    if (leftTime !== rightTime) {
      return (leftTime - rightTime) * dir;
    }
    return ((Number(left.transaction_id) || 0) - (Number(right.transaction_id) || 0)) * dir;
  });
}

function normalizeDrilldownPagination(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(MAX_DRILLDOWN_LIMIT, Math.max(1, Number(query.limit) || DEFAULT_DRILLDOWN_LIMIT));
  const sortOrder = String(query.sort_order || "desc").toLowerCase() === "asc" ? "asc" : "desc";
  return { page, limit, sortOrder };
}

/**
 * GET independent Expense/Income/Savings monthly summary + backward-compatible totals.
 * Aggregates unbudgeted activity, excludes internal transfer mirror legs, handles empty periods,
 * and memoizes FX conversions per request.
 */
async function getBudgetSummary(userId, yyyyMm) {
  logger.info({ userId, yyyyMm }, "getBudgetSummary called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  await writeAuditLogSafely({
    user_id: userId,
    log_type: "audit",
    action: "budget_summary_view",
    entity: "budget",
    entity_id: String(yyyyMm),
  });

  try {
    const ledger = await loadAndAggregateBudgetMonth(userId, yyyyMm);
    return {
      yyyy_mm: yyyyMm,
      currency_code: ledger.targetCurrency,
      has_budget_period: Boolean(ledger.period),
      sections: ledger.sections,
      unbudgeted: {
        expense_minor: ledger.sections.expense.unbudgeted_actual_minor,
        expense_categories: ledger.unbudgetedExpenseCategories,
      },
      summaries: ledger.summaries,
      totals: ledger.totals,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching budget summary", 500);
  }
}

/**
 * GET daily/cumulative Spending Pace, deterministic Budget Insights, and previous-month comparison.
 */
async function getBudgetAnalytics(userId, yyyyMm, options = {}) {
  logger.info({ userId, yyyyMm }, "getBudgetAnalytics called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  await writeAuditLogSafely({
    user_id: userId,
    log_type: "audit",
    action: "budget_analytics_view",
    entity: "budget",
    entity_id: String(yyyyMm),
  });

  try {
    const ledger = await loadAndAggregateBudgetMonth(userId, yyyyMm);
    const { monthMeta, targetCurrency, normalizedTransactions, sections, summaries, unbudgetedExpenseCategories } =
      ledger;
    const cutoffInfo = buildMonthStatus(yyyyMm, monthMeta, options.now);

    const pace = {};
    for (const type of BUDGET_SECTION_TYPES) {
      pace[type] = buildPaceSeriesForType(
        type,
        monthMeta,
        cutoffInfo,
        sections[type],
        normalizedTransactions
      );
    }

    const insights = buildDeterministicInsights(summaries, sections, unbudgetedExpenseCategories);
    const comparison = await buildPreviousMonthComparison(
      userId,
      monthMeta,
      cutoffInfo,
      targetCurrency,
      normalizedTransactions,
      sections.expense.actual_minor
    );

    return {
      yyyy_mm: yyyyMm,
      currency_code: targetCurrency,
      month_status: cutoffInfo.monthStatus,
      days_in_month: monthMeta.daysInMonth,
      cutoff_day: cutoffInfo.cutoffDay,
      cutoff_date: cutoffInfo.cutoffDate,
      pace,
      insights,
      comparison,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching budget analytics", 500);
  }
}

/**
 * GET paginated, FX-normalized transactions for a single user-visible category in yyyyMm.
 */
async function getBudgetCategoryTransactions(userId, yyyyMm, categoryId, query = {}) {
  logger.info({ userId, yyyyMm, categoryId }, "getBudgetCategoryTransactions called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  await writeAuditLogSafely({
    user_id: userId,
    log_type: "audit",
    action: "budget_category_transactions_view",
    entity: "budget",
    entity_id: `${yyyyMm}:${categoryId}`,
  });

  try {
    const category = await Category.findOne({
      where: {
        category_id: Number(categoryId),
        [Op.or]: [{ user_id: null }, { user_id: userId }],
      },
      attributes: ["category_id", "name", "type", "icon_key", "user_id", "is_system"],
    });

    if (!category || (category.user_id != null && Number(category.user_id) !== Number(userId))) {
      throw new ApiError(404, "Category not found");
    }

    const { page, limit, sortOrder } = normalizeDrilldownPagination(query);
    const monthMeta = parseYyyyMm(yyyyMm);
    const categoryType = normalizeBudgetType(category.type);
    const matchingTypeInputs = getTypeInputsForBudgetType(categoryType);

    const period = await BudgetPeriod.findOne({
      where: { user_id: userId, yyyy_mm: yyyyMm },
      attributes: ["budget_period_id", "currency_code", "yyyy_mm"],
    });

    const budgetRow = period
      ? await Budget.findOne({
          where: { budget_period_id: period.budget_period_id, category_id: Number(categoryId) },
          attributes: ["budget_id", "category_id", "amount_minor"],
        })
      : null;

    const rawTransactions = await Transaction.findAll({
      where: buildTransactionDateWindowWhere(userId, monthMeta.startDate, monthMeta.endDate, {
        category_id: Number(categoryId),
        type: { [Op.in]: matchingTypeInputs },
      }),
      attributes: [
        "transaction_id",
        "account_id",
        "category_id",
        "amount_minor",
        "currency",
        "base_currency",
        "amount_base_minor",
        "type",
        "source",
        "description",
        "metadata",
        "timestamp",
        "accounting_date",
      ],
      raw: true,
    });

    const targetCurrency = await resolveSummaryCurrency(userId, period, rawTransactions);
    const convertFn = createSummaryConverter(targetCurrency);
    const normalized = await normalizeBudgetTransactions(rawTransactions, {
      targetCurrency,
      periodAsOfDate: monthMeta.asOfDate,
      convertFn,
      fallbackDate: monthMeta.startDate,
    });

    const sorted = sortNormalizedTransactionsForDrilldown(normalized, sortOrder);
    const matchedTotalMinor = sorted.reduce((sum, tx) => sum + tx.convertedMinor, 0);
    const total = sorted.length;
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;
    const offset = (page - 1) * limit;
    const pageSlice = sorted.slice(offset, offset + limit);

    const accountMap = await fetchAccountsMap(
      userId,
      pageSlice.map((tx) => tx.account_id)
    );

    const categoryInfo = {
      category_id: Number(category.category_id),
      name: category.name,
      type: categoryType,
      icon_key: category.icon_key ?? null,
    };

    const items = pageSlice.map((tx) =>
      mapDrilldownTransactionItem(tx, {
        categoryInfo,
        accountInfo: tx.account_id != null ? accountMap.get(Number(tx.account_id)) ?? null : null,
        targetCurrency,
      })
    );

    const plannedMinor = budgetRow ? Number(budgetRow.amount_minor) || 0 : 0;
    const utilizationPercent =
      plannedMinor > 0 ? Number(((matchedTotalMinor / plannedMinor) * 100).toFixed(2)) : 0;

    return {
      yyyy_mm: yyyyMm,
      currency_code: targetCurrency,
      category: categoryInfo,
      budget: budgetRow
        ? {
            budget_id: budgetRow.budget_id,
            planned_minor: plannedMinor,
            actual_minor: matchedTotalMinor,
            remaining_minor: plannedMinor - matchedTotalMinor,
            utilization_percent: utilizationPercent,
          }
        : null,
      reconciliation: {
        matched_total_minor: matchedTotalMinor,
        transaction_count: total,
      },
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching budget category transactions", 500);
  }
}

/**
 * GET paginated, FX-normalized unbudgeted expense transactions in yyyyMm.
 */
async function getUnbudgetedBudgetTransactions(userId, yyyyMm, query = {}) {
  logger.info({ userId, yyyyMm }, "getUnbudgetedBudgetTransactions called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  await writeAuditLogSafely({
    user_id: userId,
    log_type: "audit",
    action: "budget_unbudgeted_transactions_view",
    entity: "budget",
    entity_id: String(yyyyMm),
  });

  try {
    const { page, limit, sortOrder } = normalizeDrilldownPagination(query);
    const monthMeta = parseYyyyMm(yyyyMm);

    const period = await BudgetPeriod.findOne({
      where: { user_id: userId, yyyy_mm: yyyyMm },
      include: [
        {
          model: Budget,
          as: "budgets",
          attributes: ["budget_id", "category_id"],
          include: [
            { model: Category, as: "category", attributes: ["category_id", "type"] },
          ],
        },
      ],
    });

    const budgetedExpenseIds = new Set(
      (period?.budgets || [])
        .filter((b) => !b.category?.type || normalizeBudgetType(b.category.type) === "expense")
        .map((b) => Number(b.category_id))
    );

    const extraWhere =
      budgetedExpenseIds.size > 0
        ? {
            type: { [Op.in]: EXPENSE_TYPE_INPUTS },
            category_id: { [Op.notIn]: [...budgetedExpenseIds] },
          }
        : {
            type: { [Op.in]: EXPENSE_TYPE_INPUTS },
          };

    const rawTransactions = await Transaction.findAll({
      where: buildTransactionDateWindowWhere(userId, monthMeta.startDate, monthMeta.endDate, extraWhere),
      attributes: [
        "transaction_id",
        "account_id",
        "category_id",
        "amount_minor",
        "currency",
        "base_currency",
        "amount_base_minor",
        "type",
        "source",
        "description",
        "metadata",
        "timestamp",
        "accounting_date",
      ],
      raw: true,
    });

    const unbudgetedRaw = (rawTransactions || []).filter(
      (tx) => !budgetedExpenseIds.has(Number(tx.category_id))
    );

    const targetCurrency = await resolveSummaryCurrency(userId, period, unbudgetedRaw);
    const convertFn = createSummaryConverter(targetCurrency);
    const normalized = await normalizeBudgetTransactions(unbudgetedRaw, {
      targetCurrency,
      periodAsOfDate: monthMeta.asOfDate,
      convertFn,
      fallbackDate: monthMeta.startDate,
    });

    const catAggMap = new Map();
    for (const tx of normalized) {
      const catId = Number(tx.category_id);
      const existing = catAggMap.get(catId) || {
        category_id: catId,
        actual_minor: 0,
        transaction_count: 0,
      };
      existing.actual_minor += tx.convertedMinor;
      existing.transaction_count += 1;
      catAggMap.set(catId, existing);
    }

    const categoryMap = await fetchCategoriesMap([...catAggMap.keys()]);
    const expenseCategories = [...catAggMap.values()]
      .filter((row) => row.actual_minor > 0)
      .map((row) => ({
        category_id: row.category_id,
        category: categoryMap.get(row.category_id) ?? {
          category_id: row.category_id,
          name: "Uncategorized",
          type: "expense",
          icon_key: null,
        },
        actual_minor: row.actual_minor,
        transaction_count: row.transaction_count,
      }))
      .sort((a, b) => b.actual_minor - a.actual_minor || a.category_id - b.category_id);

    const sorted = sortNormalizedTransactionsForDrilldown(normalized, sortOrder);
    const matchedTotalMinor = sorted.reduce((sum, tx) => sum + tx.convertedMinor, 0);
    const total = sorted.length;
    const totalPages = total > 0 ? Math.ceil(total / limit) : 0;
    const offset = (page - 1) * limit;
    const pageSlice = sorted.slice(offset, offset + limit);

    const accountMap = await fetchAccountsMap(
      userId,
      pageSlice.map((tx) => tx.account_id)
    );

    const items = pageSlice.map((tx) => {
      const categoryInfo = categoryMap.get(Number(tx.category_id)) ?? {
        category_id: Number(tx.category_id),
        name: "Uncategorized",
        type: "expense",
        icon_key: null,
      };
      return mapDrilldownTransactionItem(tx, {
        categoryInfo,
        accountInfo: tx.account_id != null ? accountMap.get(Number(tx.account_id)) ?? null : null,
        targetCurrency,
      });
    });

    return {
      yyyy_mm: yyyyMm,
      currency_code: targetCurrency,
      unbudgeted_total_minor: matchedTotalMinor,
      expense_categories: expenseCategories,
      reconciliation: {
        matched_total_minor: matchedTotalMinor,
        transaction_count: total,
      },
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching unbudgeted budget transactions", 500);
  }
}

export {
  putBudgetMonth,
  getBudgetMonth,
  getBudgetSummary,
  getBudgetAnalytics,
  getBudgetCategoryTransactions,
  getUnbudgetedBudgetTransactions,
  deleteBudgetCategory,
};
