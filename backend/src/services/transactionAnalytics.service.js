import { Op, cast, col, fn, where as sequelizeWhere } from "sequelize";
import { BUDGET_FX_AS_OF, VALID_TRANSACTION_TYPE_INPUTS } from "../constants/constants.js";
import { Account, Category, Currency, Transaction, User } from "../models/index.js";
import ApiError from "../utils/ApiError.js";
import { normalizeTransactionType } from "../utils/accountBalance.js";
import { resolveAttributedDateKey, toUtcDateOnly } from "../utils/creditCardBilling.js";
import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";
import { getTransferLeg, isPrimarySavingsContribution } from "../utils/savingsTransaction.js";
import { getOrFetchRate } from "./fx.service.js";
import { convertAmountBigInt } from "./goal.service.js";
import { createLog } from "./log.service.js";

const LEDGER_REPORT_TYPES = [...VALID_TRANSACTION_TYPE_INPUTS, "refund"];

async function writeAnalyticsAuditLogSafely(params) {
  try {
    await createLog(params);
  } catch (err) {
    logger.warn({ err, action: params?.action }, "Non-critical transaction monthly analytics audit log failed");
  }
}

function getTodayUtcDateString(now = new Date()) {
  const parsed = now instanceof Date ? now : new Date(now);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

function parseYyyyMmMeta(yyyyMm) {
  const str = String(yyyyMm);
  const year = Number(str.slice(0, 4));
  const monthIndex = Number(str.slice(4, 6)) - 1;
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  const daysInMonth = lastDay.getUTCDate();
  const monthStr = String(monthIndex + 1).padStart(2, "0");
  const startDate = `${year}-${monthStr}-01`;
  const endDate = lastDay.toISOString().slice(0, 10);
  const labelDate = new Date(Date.UTC(year, monthIndex, 1));
  const label = labelDate.toLocaleDateString("en-US", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
  return {
    yyyyMm: Number(`${year}${monthStr}`),
    year,
    monthIndex,
    daysInMonth,
    startDate,
    endDate,
    label,
  };
}

function shiftYyyyMm(yyyyMm, deltaMonths) {
  const str = String(yyyyMm);
  const year = Number(str.slice(0, 4));
  const monthIndex = Number(str.slice(4, 6)) - 1;
  const shifted = new Date(Date.UTC(year, monthIndex + deltaMonths, 1));
  const sYear = shifted.getUTCFullYear();
  const sMonth = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  return Number(`${sYear}${sMonth}`);
}

function toBigIntSafe(value, fallback = 0n) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return fallback;
    return BigInt(Math.trunc(value));
  }
  const str = String(value).trim();
  if (!/^-?\d+$/.test(str)) {
    throw new ApiError(500, "Invalid integer monetary value encountered");
  }
  return BigInt(str);
}

function bigIntToSafeJsonValue(valueBig) {
  if (valueBig <= BigInt(Number.MAX_SAFE_INTEGER) && valueBig >= BigInt(Number.MIN_SAFE_INTEGER)) {
    return Number(valueBig);
  }
  return valueBig.toString();
}

function toPercentTenths(numeratorBig, denominatorBig) {
  if (denominatorBig <= 0n) return null;
  const absNum = numeratorBig < 0n ? -numeratorBig : numeratorBig;
  const scaled = (absNum * 1000n + denominatorBig / 2n) / denominatorBig;
  const signedTenths = numeratorBig < 0n ? -Number(scaled) : Number(scaled);
  return signedTenths / 10;
}

async function resolveReportingCurrencyCode(userId, explicitCurrencyCode) {
  if (explicitCurrencyCode) {
    const upper = String(explicitCurrencyCode).trim().toUpperCase();
    const row = await Currency.findByPk(upper);
    if (!row) {
      throw new ApiError(400, "Invalid reporting currency code");
    }
    return {
      currencyCode: upper,
      minorUnit: Number(row.minor_unit ?? 2),
    };
  }

  const user = await User.findByPk(userId, { attributes: ["user_id", "base_currency"] });
  if (user?.base_currency) {
    const code = String(user.base_currency).trim().toUpperCase();
    const row = await Currency.findByPk(code);
    if (row) {
      return { currencyCode: code, minorUnit: Number(row.minor_unit ?? 2) };
    }
  }

  const oldestAccount = await Account.findOne({
    where: { user_id: userId },
    attributes: ["currency_code"],
    order: [["account_id", "ASC"]],
  });
  if (oldestAccount?.currency_code) {
    const code = String(oldestAccount.currency_code).trim().toUpperCase();
    const row = typeof Currency.findByPk === "function" ? await Currency.findByPk(code) : null;
    return { currencyCode: code, minorUnit: Number(row?.minor_unit ?? 2) };
  }

  const fallbackRow = typeof Currency.findByPk === "function" ? await Currency.findByPk("INR") : null;
  return {
    currencyCode: "INR",
    minorUnit: Number(fallbackRow?.minor_unit ?? 2),
  };
}

async function loadMinorUnitMap(targetCurrency, transactions) {
  const map = new Map();
  const needed = new Set([targetCurrency]);

  for (const tx of transactions || []) {
    if (tx?.currency) needed.add(String(tx.currency).trim().toUpperCase());
    if (tx?.base_currency) needed.add(String(tx.base_currency).trim().toUpperCase());
  }

  const codes = [...needed].filter(Boolean);
  if (codes.length > 0 && typeof Currency.findAll === "function") {
    const rows = await Currency.findAll({
      where: { code: { [Op.in]: codes } },
      attributes: ["code", "minor_unit"],
      raw: true,
    });
    for (const row of rows || []) {
      if (row?.code) {
        map.set(String(row.code).toUpperCase(), Number(row.minor_unit ?? 2));
      }
    }
  }

  return map;
}

async function getMinorUnitCached(minorUnitMap, currencyCode) {
  const code = String(currencyCode).toUpperCase();
  if (minorUnitMap.has(code)) return minorUnitMap.get(code);
  const row = typeof Currency.findByPk === "function" ? await Currency.findByPk(code) : null;
  const unit = Number(row?.minor_unit ?? 2);
  minorUnitMap.set(code, unit);
  return unit;
}

function buildEffectiveDateBetweenWhere(startDateStr, endDateStr) {
  const effectiveDateExpr = fn(
    "COALESCE",
    col("Transaction.accounting_date"),
    cast(fn("timezone", "UTC", col("Transaction.timestamp")), "date")
  );
  return sequelizeWhere(effectiveDateExpr, {
    [Op.between]: [startDateStr, endDateStr],
  });
}

function buildMetricComparison(metricName, currentBig, previousBig, comparisonMode) {
  if (comparisonMode === "none" || previousBig === null) {
    return {
      current_minor: bigIntToSafeJsonValue(currentBig),
      previous_minor: null,
      delta_minor: null,
      percent_change: null,
      direction: null,
      favorable: null,
    };
  }

  const deltaBig = currentBig - previousBig;
  const direction = deltaBig > 0n ? "up" : deltaBig < 0n ? "down" : "flat";
  let favorable = null;
  if (deltaBig !== 0n) {
    favorable = metricName === "expense" ? deltaBig < 0n : deltaBig > 0n;
  }

  return {
    current_minor: bigIntToSafeJsonValue(currentBig),
    previous_minor: bigIntToSafeJsonValue(previousBig),
    delta_minor: bigIntToSafeJsonValue(deltaBig),
    percent_change: toPercentTenths(deltaBig, previousBig),
    direction,
    favorable,
  };
}

/**
 * Compute read-only FX-normalized monthly cash-flow analytics across 3/6/12 months,
 * fair 4-metric comparisons (income, expense, savings, surplus), and reconciled
 * anchor-month expense categories in a single batched transaction scan.
 */
async function getMonthlyTransactionAnalytics(userId, query = {}, options = {}) {
  if (userId === undefined || userId === null || userId === "") {
    throw new ApiError(400, "User ID is required");
  }

  const months = [3, 6, 12].includes(Number(query.months)) ? Number(query.months) : 6;
  const todayUtc = getTodayUtcDateString(options.now);
  const currentUtcYyyyMm = Number(`${todayUtc.slice(0, 4)}${todayUtc.slice(5, 7)}`);
  const currentUtcDay = Number(todayUtc.slice(8, 10));
  const anchorYyyyMm = query.end_yyyy_mm ? Number(query.end_yyyy_mm) : currentUtcYyyyMm;

  logger.info(
    { userId, anchorYyyyMm, months, requestedCurrency: query.currency_code ?? null },
    "getMonthlyTransactionAnalytics called"
  );

  try {
    const { currencyCode: targetCurrency, minorUnit: targetMinorUnit } = await resolveReportingCurrencyCode(
      userId,
      query.currency_code
    );

    const anchorMeta = parseYyyyMmMeta(anchorYyyyMm);
    const prevAnchorYyyyMm = shiftYyyyMm(anchorYyyyMm, -1);
    const prevMeta = parseYyyyMmMeta(prevAnchorYyyyMm);

    const seriesMetas = [];
    for (let idx = 0; idx < months; idx += 1) {
      const yyyymm = shiftYyyyMm(anchorYyyyMm, idx - (months - 1));
      seriesMetas.push(parseYyyyMmMeta(yyyymm));
    }

    const firstWindowMeta = seriesMetas[0];
    const earliestYyyyMm = prevAnchorYyyyMm < firstWindowMeta.yyyyMm ? prevAnchorYyyyMm : firstWindowMeta.yyyyMm;
    const earliestMeta = earliestYyyyMm === prevAnchorYyyyMm ? prevMeta : firstWindowMeta;

    const rawTransactions = await Transaction.findAll({
      where: {
        user_id: userId,
        type: { [Op.in]: LEDGER_REPORT_TYPES },
        [Op.and]: [buildEffectiveDateBetweenWhere(earliestMeta.startDate, anchorMeta.endDate)],
      },
      attributes: [
        "transaction_id",
        "user_id",
        "account_id",
        "category_id",
        "type",
        "amount_minor",
        "currency",
        "base_currency",
        "amount_base_minor",
        "metadata",
        "timestamp",
        "accounting_date",
        "deleted_at",
      ],
      order: [
        ["timestamp", "ASC"],
        ["transaction_id", "ASC"],
      ],
      raw: true,
    });

    const minorUnitMap = await loadMinorUnitMap(targetCurrency, rawTransactions);
    if (!minorUnitMap.has(targetCurrency)) {
      minorUnitMap.set(targetCurrency, targetMinorUnit);
    }

    const fxCache = new Map();
    const convertTxAmount = async (tx, monthAsOfDate, effectiveDateOnly) => {
      const sourceCurr = tx.currency ? String(tx.currency).trim().toUpperCase() : null;
      const baseCurr = tx.base_currency ? String(tx.base_currency).trim().toUpperCase() : null;

      if (sourceCurr === targetCurrency && tx.amount_minor != null) {
        return toBigIntSafe(tx.amount_minor);
      }
      if (baseCurr === targetCurrency && tx.amount_base_minor != null) {
        return toBigIntSafe(tx.amount_base_minor);
      }

      let fromCurr = null;
      let rawAmount = null;
      if (baseCurr && tx.amount_base_minor != null) {
        fromCurr = baseCurr;
        rawAmount = toBigIntSafe(tx.amount_base_minor);
      } else if (sourceCurr && tx.amount_minor != null) {
        fromCurr = sourceCurr;
        rawAmount = toBigIntSafe(tx.amount_minor);
      } else {
        throw new ApiError(502, "Transaction currency metadata is incomplete for FX conversion");
      }

      if (fromCurr === targetCurrency) {
        return rawAmount;
      }

      let chosenDate = BUDGET_FX_AS_OF === "transaction_date"
        ? toUtcDateOnly(tx.timestamp) || effectiveDateOnly || monthAsOfDate
        : monthAsOfDate;
      if (!chosenDate || chosenDate > todayUtc) {
        chosenDate = todayUtc;
      }

      const cacheKey = `${fromCurr}->${targetCurrency}@${chosenDate}`;
      let rateRow = fxCache.get(cacheKey);
      if (!rateRow) {
        rateRow = await getOrFetchRate(fromCurr, targetCurrency, chosenDate);
        if (!rateRow || rateRow.rate == null) {
          throw new ApiError(502, `FX rate unavailable for ${fromCurr} to ${targetCurrency}`);
        }
        fxCache.set(cacheKey, rateRow);
      }

      const fromMinorUnit = await getMinorUnitCached(minorUnitMap, fromCurr);
      const toMinorUnit = await getMinorUnitCached(minorUnitMap, targetCurrency);
      return convertAmountBigInt(rawAmount, rateRow.rate, fromMinorUnit, toMinorUnit);
    };

    const bucketByYyyyMm = new Map();
    for (const meta of seriesMetas) {
      bucketByYyyyMm.set(meta.yyyyMm, {
        meta,
        incomeBig: 0n,
        expenseBig: 0n,
        savingsBig: 0n,
        transactionCount: 0,
        currenciesSet: new Set(),
      });
    }

    const monthStatus =
      anchorYyyyMm < currentUtcYyyyMm
        ? "past"
        : anchorYyyyMm === currentUtcYyyyMm
          ? "current"
          : "future";

    const comparisonMode =
      monthStatus === "future"
        ? "none"
        : monthStatus === "current"
          ? "elapsed_same_days"
          : "full_month";

    const currWindowDays =
      monthStatus === "current"
        ? Math.max(1, Math.min(currentUtcDay, anchorMeta.daysInMonth))
        : anchorMeta.daysInMonth;
    const prevWindowDays =
      monthStatus === "current"
        ? Math.max(1, Math.min(currWindowDays, prevMeta.daysInMonth))
        : prevMeta.daysInMonth;

    const anchorWindowTotals = { incomeBig: 0n, expenseBig: 0n, savingsBig: 0n };
    const prevWindowTotals = { incomeBig: 0n, expenseBig: 0n, savingsBig: 0n };
    const anchorCategoryExpenseMap = new Map();

    for (const tx of rawTransactions || []) {
      if (!tx || tx.deleted_at != null) continue;
      if (tx.user_id != null && Number(tx.user_id) !== Number(userId)) continue;
      if (getTransferLeg(tx) === "mirror") continue;

      const normalizedType = normalizeTransactionType(tx.type);
      if (normalizedType === "transfer") continue;
      if (normalizedType === "savings" && !isPrimarySavingsContribution(tx)) continue;
      if (!["income", "expense", "refund", "savings"].includes(normalizedType)) continue;

      const effectiveDateOnly = resolveAttributedDateKey(tx);
      if (!effectiveDateOnly) continue;
      if (effectiveDateOnly < earliestMeta.startDate || effectiveDateOnly > anchorMeta.endDate) continue;

      const txYyyyMm = Number(`${effectiveDateOnly.slice(0, 4)}${effectiveDateOnly.slice(5, 7)}`);
      const txDay = Number(effectiveDateOnly.slice(8, 10));
      const txMonthMeta = bucketByYyyyMm.get(txYyyyMm)?.meta || parseYyyyMmMeta(txYyyyMm);

      const convertedAbsBig = await convertTxAmount(tx, txMonthMeta.endDate, effectiveDateOnly);
      const bucket = bucketByYyyyMm.get(txYyyyMm);

      if (bucket) {
        bucket.transactionCount += 1;
        const reportedCurrency = tx.currency || tx.base_currency || targetCurrency;
        bucket.currenciesSet.add(String(reportedCurrency).toUpperCase());

        if (normalizedType === "income") {
          bucket.incomeBig += convertedAbsBig;
        } else if (normalizedType === "expense") {
          bucket.expenseBig += convertedAbsBig;
        } else if (normalizedType === "refund") {
          bucket.expenseBig -= convertedAbsBig < 0n ? -convertedAbsBig : convertedAbsBig;
        } else if (normalizedType === "savings") {
          bucket.savingsBig += convertedAbsBig;
        }
      }

      if (txYyyyMm === anchorYyyyMm) {
        if (normalizedType === "expense") {
          const key = tx.category_id != null ? Number(tx.category_id) : 0;
          const prev = anchorCategoryExpenseMap.get(key) || {
            categoryId: tx.category_id != null ? Number(tx.category_id) : null,
            amountBig: 0n,
            txCount: 0,
          };
          prev.amountBig += convertedAbsBig;
          prev.txCount += 1;
          anchorCategoryExpenseMap.set(key, prev);
        } else if (normalizedType === "refund") {
          const key = tx.category_id != null ? Number(tx.category_id) : 0;
          const prev = anchorCategoryExpenseMap.get(key) || {
            categoryId: tx.category_id != null ? Number(tx.category_id) : null,
            amountBig: 0n,
            txCount: 0,
          };
          prev.amountBig -= convertedAbsBig < 0n ? -convertedAbsBig : convertedAbsBig;
          prev.txCount += 1;
          anchorCategoryExpenseMap.set(key, prev);
        }

        if (comparisonMode !== "none" && txDay <= currWindowDays) {
          if (normalizedType === "income") anchorWindowTotals.incomeBig += convertedAbsBig;
          else if (normalizedType === "expense") anchorWindowTotals.expenseBig += convertedAbsBig;
          else if (normalizedType === "refund") {
            anchorWindowTotals.expenseBig -= convertedAbsBig < 0n ? -convertedAbsBig : convertedAbsBig;
          } else if (normalizedType === "savings") anchorWindowTotals.savingsBig += convertedAbsBig;
        }
      } else if (comparisonMode !== "none" && txYyyyMm === prevAnchorYyyyMm && txDay <= prevWindowDays) {
        if (normalizedType === "income") prevWindowTotals.incomeBig += convertedAbsBig;
        else if (normalizedType === "expense") prevWindowTotals.expenseBig += convertedAbsBig;
        else if (normalizedType === "refund") {
          prevWindowTotals.expenseBig -= convertedAbsBig < 0n ? -convertedAbsBig : convertedAbsBig;
        } else if (normalizedType === "savings") prevWindowTotals.savingsBig += convertedAbsBig;
      }
    }

    const series = seriesMetas.map((meta) => {
      const bucket = bucketByYyyyMm.get(meta.yyyyMm);
      const surplusBig = bucket.incomeBig - bucket.expenseBig;
      return {
        yyyy_mm: meta.yyyyMm,
        label: meta.label,
        period_start: meta.startDate,
        period_end: meta.endDate,
        is_incomplete: meta.yyyyMm === currentUtcYyyyMm,
        income_minor: bigIntToSafeJsonValue(bucket.incomeBig),
        expense_minor: bigIntToSafeJsonValue(bucket.expenseBig),
        savings_minor: bigIntToSafeJsonValue(bucket.savingsBig),
        surplus_minor: bigIntToSafeJsonValue(surplusBig),
        transaction_count: bucket.transactionCount,
        currencies_present: [...bucket.currenciesSet].sort(),
      };
    });

    const anchorBucket = bucketByYyyyMm.get(anchorYyyyMm);
    const anchorSurplusBig = anchorBucket.incomeBig - anchorBucket.expenseBig;
    const anchorWindowSurplusBig = anchorWindowTotals.incomeBig - anchorWindowTotals.expenseBig;
    const prevWindowSurplusBig = prevWindowTotals.incomeBig - prevWindowTotals.expenseBig;

    const categoryIds = [...anchorCategoryExpenseMap.values()]
      .map((entry) => entry.categoryId)
      .filter((id) => id != null);
    let categoryById = new Map();
    if (categoryIds.length > 0 && typeof Category.findAll === "function") {
      const rows = await Category.findAll({
        where: { category_id: { [Op.in]: [...new Set(categoryIds)] } },
        attributes: ["category_id", "name", "type", "icon_key"],
        raw: true,
      });
      categoryById = new Map((rows || []).map((row) => [Number(row.category_id), row]));
    }

    const positiveCategories = [];
    let positiveExpenseTotalBig = 0n;
    let netRefundOffsetBig = 0n;

    for (const entry of anchorCategoryExpenseMap.values()) {
      if (entry.amountBig > 0n) {
        positiveCategories.push(entry);
        positiveExpenseTotalBig += entry.amountBig;
      } else if (entry.amountBig < 0n) {
        netRefundOffsetBig += entry.amountBig;
      }
    }

    positiveCategories.sort((a, b) => {
      if (b.amountBig > a.amountBig) return 1;
      if (b.amountBig < a.amountBig) return -1;
      const aId = a.categoryId ?? Number.MAX_SAFE_INTEGER;
      const bId = b.categoryId ?? Number.MAX_SAFE_INTEGER;
      return aId - bId;
    });

    const categoryItems = positiveCategories.map((entry) => {
      const cat = entry.categoryId != null ? categoryById.get(entry.categoryId) : null;
      return {
        category_id: entry.categoryId,
        category_name: cat?.name || (entry.categoryId == null ? "Uncategorized" : "Category"),
        icon_key: cat?.icon_key ?? null,
        amount_minor: bigIntToSafeJsonValue(entry.amountBig),
        share_percent:
          positiveExpenseTotalBig > 0n
            ? Number((entry.amountBig * 1000n + positiveExpenseTotalBig / 2n) / positiveExpenseTotalBig) / 10
            : 0,
        transaction_count: entry.txCount,
      };
    });

    const currWindowRange =
      comparisonMode === "none"
        ? null
        : {
            from: anchorMeta.startDate,
            to: `${anchorMeta.startDate.slice(0, 8)}${String(currWindowDays).padStart(2, "0")}`,
            days: currWindowDays,
          };
    const prevWindowRange =
      comparisonMode === "none"
        ? null
        : {
            from: prevMeta.startDate,
            to: `${prevMeta.startDate.slice(0, 8)}${String(prevWindowDays).padStart(2, "0")}`,
            days: prevWindowDays,
          };

    await writeAnalyticsAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "transaction_monthly_analytics_read",
      entity: "transaction",
      entity_id: String(anchorYyyyMm),
      details: {
        months,
        currency_code: targetCurrency,
        month_status: monthStatus,
      },
    });

    return {
      currency_code: targetCurrency,
      minor_unit: targetMinorUnit,
      anchor_yyyy_mm: anchorYyyyMm,
      months,
      as_of_date: todayUtc,
      month_status: monthStatus,
      reporting_basis: "attributed_date",
      series,
      selected_month: {
        yyyy_mm: anchorYyyyMm,
        period_start: anchorMeta.startDate,
        period_end: anchorMeta.endDate,
        is_incomplete: monthStatus === "current",
        income_minor: bigIntToSafeJsonValue(anchorBucket.incomeBig),
        expense_minor: bigIntToSafeJsonValue(anchorBucket.expenseBig),
        savings_minor: bigIntToSafeJsonValue(anchorBucket.savingsBig),
        surplus_minor: bigIntToSafeJsonValue(anchorSurplusBig),
        comparison_mode: comparisonMode,
        previous_yyyy_mm: prevAnchorYyyyMm,
        comparison_windows: {
          current: currWindowRange,
          previous: prevWindowRange,
        },
        comparisons: {
          income: buildMetricComparison(
            "income",
            anchorWindowTotals.incomeBig,
            comparisonMode === "none" ? null : prevWindowTotals.incomeBig,
            comparisonMode
          ),
          expense: buildMetricComparison(
            "expense",
            anchorWindowTotals.expenseBig,
            comparisonMode === "none" ? null : prevWindowTotals.expenseBig,
            comparisonMode
          ),
          savings: buildMetricComparison(
            "savings",
            anchorWindowTotals.savingsBig,
            comparisonMode === "none" ? null : prevWindowTotals.savingsBig,
            comparisonMode
          ),
          surplus: buildMetricComparison(
            "surplus",
            anchorWindowSurplusBig,
            comparisonMode === "none" ? null : prevWindowSurplusBig,
            comparisonMode
          ),
        },
      },
      expense_categories: {
        currency_code: targetCurrency,
        total_expense_minor: bigIntToSafeJsonValue(anchorBucket.expenseBig),
        positive_categories_total_minor: bigIntToSafeJsonValue(positiveExpenseTotalBig),
        net_refund_offset_minor: bigIntToSafeJsonValue(netRefundOffsetBig),
        items: categoryItems,
      },
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching monthly transaction analytics", 500);
  }
}

export { getMonthlyTransactionAnalytics, parseYyyyMmMeta, shiftYyyyMm };
