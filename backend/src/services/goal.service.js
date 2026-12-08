import { Op, cast, col, fn, where as sequelizeWhere } from "sequelize";
import { sequelize } from "../db/sequelize.js";
import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";
import ApiError from "../utils/ApiError.js";
import {
  isPrimarySavingsContribution,
  getSavingsMode,
  getTransactionMetadata,
  resolveExplicitSavingsMode,
} from "../utils/savingsTransaction.js";
import { Account, Category, Currency, Goal, Transaction } from "../models/index.js";
import { getOrFetchRate } from "./fx.service.js";
import { createLog } from "./log.service.js";
import { capitalizeTitleCase } from "../utils/sanitize.js";
import { isAllowedGoalIconKey } from "../constants/goalIconKeys.js";
import { parseStrictDateOnly } from "../validators/goal.validation.js";

const DAY_MS = 86400000;
const AVG_MONTH_MS = DAY_MS * 30.4375;
const FX_RATE_SCALE_DIGITS = 12;
const FX_RATE_SCALE = 10n ** BigInt(FX_RATE_SCALE_DIGITS);
const MAX_ESTIMATE_MONTHS = 12000;
const MAX_CREATE_CONCURRENCY_ATTEMPTS = 3;

const GOAL_TX_ATTRIBUTES = [
  "transaction_id",
  "user_id",
  "account_id",
  "category_id",
  "amount_minor",
  "currency",
  "base_currency",
  "amount_base_minor",
  "type",
  "timestamp",
  "accounting_date",
  "description",
  "metadata",
];

/**
 * Safely emit audit log entries without interrupting committed goal operations.
 */
async function writeAuditLogSafely(params) {
  try {
    await createLog(params);
  } catch (logErr) {
    logger.warn({ err: logErr, action: params?.action }, "Non-critical goal audit log failed");
  }
}

function normalizeDateOnlyString(value) {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const str = String(value).trim();
  const parsed = parseStrictDateOnly(str);
  if (parsed) return parsed;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  return null;
}

function getTodayUtcDateString(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  return d.toISOString().slice(0, 10);
}

function parseUtcDateMs(dateStr) {
  const [year, month, day] = String(dateStr).split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function addUtcMonths(dateStr, monthsToAdd) {
  const [year, month, day] = String(dateStr).split("-").map(Number);
  const targetZeroMonth = month - 1 + monthsToAdd;
  const targetYear = year + Math.floor(targetZeroMonth / 12);
  const targetMonth = ((targetZeroMonth % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);
  const result = new Date(Date.UTC(targetYear, targetMonth, clampedDay));
  return result.toISOString().slice(0, 10);
}

function resolveEffectiveTxDateOnly(tx) {
  if (tx?.accounting_date != null) {
    return normalizeDateOnlyString(tx.accounting_date);
  }
  if (tx?.timestamp != null) {
    const dt = tx.timestamp instanceof Date ? tx.timestamp : new Date(tx.timestamp);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
  }
  return null;
}

function buildEffectiveDateMinWhere(minStartDate) {
  const effectiveDateExpr = fn(
    "COALESCE",
    col("accounting_date"),
    cast(fn("timezone", "UTC", col("timestamp")), "date")
  );
  return sequelizeWhere(effectiveDateExpr, { [Op.gte]: minStartDate });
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

function parseDecimalToScaledBigInt(value, scaleDigits = FX_RATE_SCALE_DIGITS) {
  if (value == null) return null;
  let str = typeof value === "number" ? value.toString() : String(value).trim();
  if (/e/i.test(str)) {
    const num = Number(str);
    if (!Number.isFinite(num) || num <= 0) return null;
    str = num.toFixed(scaleDigits);
  }
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) return null;
  const sign = match[1] === "-" ? -1n : 1n;
  const whole = match[2];
  const frac = (match[3] || "").slice(0, scaleDigits).padEnd(scaleDigits, "0");
  return sign * BigInt(`${whole}${frac}`);
}

/**
 * Convert monetary minor units deterministically using BigInt scaled integer arithmetic and half-up rounding.
 */
function convertAmountBigInt(amountMinor, rate, fromMinorUnit, toMinorUnit) {
  const amt = toBigIntSafe(amountMinor);
  const scaledRate = parseDecimalToScaledBigInt(rate, FX_RATE_SCALE_DIGITS);
  if (scaledRate === null || scaledRate <= 0n) {
    throw new ApiError(502, "FX rate unavailable for goal currency conversion");
  }
  const fromScale = 10n ** BigInt(fromMinorUnit);
  const toScale = 10n ** BigInt(toMinorUnit);
  const numerator = amt * scaledRate * toScale;
  const denominator = FX_RATE_SCALE * fromScale;
  const absNum = numerator < 0n ? -numerator : numerator;
  const roundedAbs = (absNum + denominator / 2n) / denominator;
  return numerator < 0n ? -roundedAbs : roundedAbs;
}

/**
 * Batch-load Currency metadata into a Map<code, minor_unit> seeded from already-included Goal currency rows.
 */
async function buildCurrencyMinorUnitMap(goals, transactions) {
  const map = new Map();
  const needed = new Set();

  for (const goal of goals || []) {
    const code = goal?.target_currency ? String(goal.target_currency).toUpperCase() : null;
    if (code) {
      if (goal.currency?.minor_unit != null) {
        map.set(code, Number(goal.currency.minor_unit));
      } else {
        needed.add(code);
      }
    }
  }

  for (const tx of transactions || []) {
    if (tx?.currency) needed.add(String(tx.currency).toUpperCase());
    if (tx?.base_currency) needed.add(String(tx.base_currency).toUpperCase());
  }

  const missingCodes = [...needed].filter((code) => !map.has(code));
  if (missingCodes.length > 0 && typeof Currency.findAll === "function") {
    const rows = await Currency.findAll({
      where: { code: { [Op.in]: missingCodes } },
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

async function getMinorUnit(currencyMap, code) {
  const upper = String(code).toUpperCase();
  if (currencyMap.has(upper)) {
    return currencyMap.get(upper);
  }
  const row = await Currency.findByPk(upper);
  const minorUnit = Number(row?.minor_unit ?? 2);
  currencyMap.set(upper, minorUnit);
  return minorUnit;
}

/**
 * Create a per-request memoized converter into targetCurrency using exact direct-currency short-circuiting.
 */
function createGoalContributionConverter(currencyMap, fxCache, todayUtc) {
  return async (tx, targetCurrency) => {
    const normalizedTarget = String(targetCurrency).toUpperCase();

    if (tx.currency != null && String(tx.currency).toUpperCase() === normalizedTarget && tx.amount_minor != null) {
      return toBigIntSafe(tx.amount_minor);
    }

    if (
      tx.base_currency != null &&
      String(tx.base_currency).toUpperCase() === normalizedTarget &&
      tx.amount_base_minor != null
    ) {
      return toBigIntSafe(tx.amount_base_minor);
    }

    const useBase = tx.base_currency != null && tx.amount_base_minor != null;
    const fromCurrency = String(useBase ? tx.base_currency : tx.currency || "").toUpperCase();
    const rawAmount = useBase ? tx.amount_base_minor : tx.amount_minor;

    if (!fromCurrency || rawAmount == null) {
      throw new ApiError(500, "Contributing transaction is missing currency metadata");
    }

    const effectiveDate = resolveEffectiveTxDateOnly(tx) || todayUtc;
    const fxDate = effectiveDate > todayUtc ? todayUtc : effectiveDate;
    const cacheKey = `${fromCurrency}->${normalizedTarget}@${fxDate}`;

    let fxRate = fxCache.get(cacheKey);
    if (!fxRate) {
      fxRate = await getOrFetchRate(fromCurrency, normalizedTarget, fxDate);
      if (!fxRate || fxRate.rate == null) {
        throw new ApiError(502, "FX rate unavailable for goal currency conversion");
      }
      fxCache.set(cacheKey, fxRate);
    }

    const fromMinorUnit = await getMinorUnit(currencyMap, fromCurrency);
    const toMinorUnit = await getMinorUnit(currencyMap, normalizedTarget);
    return convertAmountBigInt(rawAmount, fxRate.rate, fromMinorUnit, toMinorUnit);
  };
}

function isEligibleGoalTransaction(tx, { userId, categoryId, startDate }) {
  if (categoryId == null) return false;
  if (tx == null) return false;
  if (tx.deleted_at != null) return false;
  if (tx.user_id != null && Number(tx.user_id) !== Number(userId)) return false;
  if (tx.category_id != null && Number(tx.category_id) !== Number(categoryId)) return false;
  if (tx.type != null && String(tx.type).toLowerCase() !== "savings") return false;
  if (!isPrimarySavingsContribution(tx)) return false;

  const effectiveDate = resolveEffectiveTxDateOnly(tx);
  if (!effectiveDate || (startDate && effectiveDate < startDate)) return false;
  return true;
}

function resolveTransferDestination(metadata, savingsMode) {
  if (savingsMode !== "transfer") return null;
  if (metadata.transfer_destination === "external") return "external";
  if (metadata.transfer_destination === "internal" || metadata.destination_account_id != null) return "internal";
  return null;
}

function computeDerivedGoalMetrics({
  targetMinor,
  progressMinor,
  allocatedMinor,
  transferredMinor,
  onTimeMinor,
  postDeadlineMinor,
  monthlyPlanMinor,
  startDate,
  endDate,
  status,
  todayUtc,
}) {
  const remainingBig = progressMinor >= targetMinor ? 0n : targetMinor - progressMinor;
  const isCompleted = targetMinor > 0n ? progressMinor >= targetMinor : progressMinor > 0n;

  let completionPercent = 0;
  if (targetMinor > 0n) {
    const basisPoints = (progressMinor * 10000n + targetMinor / 2n) / targetMinor;
    completionPercent = Number(basisPoints) / 100;
  } else if (progressMinor > 0n) {
    completionPercent = 100;
  }

  const isOverdue = Boolean(status !== "archived" && !isCompleted && endDate != null && todayUtc > endDate);

  let monthsRemaining = null;
  if (isCompleted || isOverdue) {
    monthsRemaining = 0;
  } else if (endDate != null) {
    const diffMs = parseUtcDateMs(endDate) - parseUtcDateMs(todayUtc);
    monthsRemaining = Math.max(1, Math.ceil(diffMs / AVG_MONTH_MS));
  }

  let requiredMonthlyBig = null;
  if (remainingBig === 0n) {
    requiredMonthlyBig = 0n;
  } else if (endDate != null) {
    if (isOverdue) {
      requiredMonthlyBig = remainingBig;
    } else {
      const m = BigInt(monthsRemaining);
      requiredMonthlyBig = (remainingBig + m - 1n) / m;
    }
  }

  let estimatedMonthsToGoal = null;
  let estimatedCompletionDate = null;
  if (isCompleted) {
    estimatedMonthsToGoal = 0;
  } else if (monthlyPlanMinor != null && monthlyPlanMinor > 0n) {
    const estBig = (remainingBig + monthlyPlanMinor - 1n) / monthlyPlanMinor;
    estimatedMonthsToGoal = bigIntToSafeJsonValue(estBig);
    if (estBig <= BigInt(MAX_ESTIMATE_MONTHS)) {
      estimatedCompletionDate = addUtcMonths(todayUtc, Number(estBig));
    }
  }

  let healthStatus = "on_track";
  if (status === "archived") {
    healthStatus = "archived";
  } else if (isCompleted) {
    healthStatus = "completed";
  } else if (isOverdue) {
    healthStatus = "needs_attention";
  } else if (progressMinor === 0n) {
    healthStatus = "not_started";
  } else if (endDate != null) {
    if (monthlyPlanMinor != null) {
      healthStatus = monthlyPlanMinor < requiredMonthlyBig ? "needs_attention" : "on_track";
    } else {
      const startMs = parseUtcDateMs(startDate);
      const endMs = parseUtcDateMs(endDate);
      const todayMs = parseUtcDateMs(todayUtc);
      const totalDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS));
      const elapsedDays = Math.max(0, Math.min(totalDays, Math.round((todayMs - startMs) / DAY_MS)));
      const expectedStraightLine = (targetMinor * BigInt(elapsedDays)) / BigInt(totalDays);
      healthStatus = progressMinor < expectedStraightLine ? "needs_attention" : "on_track";
    }
  }

  return {
    progress_minor: bigIntToSafeJsonValue(progressMinor),
    allocated_minor: bigIntToSafeJsonValue(allocatedMinor),
    transferred_minor: bigIntToSafeJsonValue(transferredMinor),
    on_time_progress_minor: bigIntToSafeJsonValue(onTimeMinor),
    post_deadline_minor: bigIntToSafeJsonValue(postDeadlineMinor),
    remaining_minor: bigIntToSafeJsonValue(remainingBig),
    completion_percent: completionPercent,
    required_monthly_minor: requiredMonthlyBig !== null ? bigIntToSafeJsonValue(requiredMonthlyBig) : null,
    months_remaining: monthsRemaining,
    estimated_months_to_goal: estimatedMonthsToGoal,
    estimated_completion_date: estimatedCompletionDate,
    is_completed: isCompleted,
    is_overdue: isOverdue,
    health_status: healthStatus,
  };
}

function buildAttributionWarning({ goal, userId, sharedCategoryCount }) {
  if (goal.category_id == null) {
    return {
      code: "missing_category",
      message: "Goal has no linked savings category; progress is reported as 0.",
    };
  }
  if (sharedCategoryCount > 1) {
    return {
      code: "shared_category",
      message:
        "Multiple goals share this savings category. Re-link or archive duplicate goals to prevent overlapping progress attribution.",
    };
  }
  if (goal.category && (goal.category.user_id == null || goal.category.is_system === true)) {
    return {
      code: "system_category",
      message: "Goal is linked to a shared system category instead of a dedicated personal savings category.",
    };
  }
  if (goal.category && goal.category.user_id !== undefined && Number(goal.category.user_id) !== Number(userId)) {
    return {
      code: "foreign_category",
      message: "Goal is linked to a category not owned by this user.",
    };
  }
  return null;
}

function formatCategoryDTO(category) {
  if (!category) return null;
  const plain = category.get ? category.get({ plain: true }) : category;
  return {
    category_id: plain.category_id,
    name: plain.name,
    type: plain.type,
    icon_key: plain.icon_key ?? null,
    is_active: plain.is_active ?? true,
  };
}

/**
 * Evaluate a single goal against candidate transactions using shared eligibility, FX, and health logic.
 */
async function evaluateGoal(
  goal,
  candidateTransactions,
  { userId, convertContribution, todayUtc, includeTransactions = false, accountMap = null, sharedCategoryCount = 1 }
) {
  const plainGoal = goal.get ? goal.get({ plain: true }) : goal;
  const startDate = normalizeDateOnlyString(plainGoal.start_date);
  const endDate = normalizeDateOnlyString(plainGoal.end_date);
  const targetCurrency = String(plainGoal.target_currency).toUpperCase();
  const targetMinor = toBigIntSafe(plainGoal.target_amount_minor);
  const monthlyPlanMinor = plainGoal.monthly_plan_minor != null ? toBigIntSafe(plainGoal.monthly_plan_minor) : null;

  let progressMinor = 0n;
  let allocatedMinor = 0n;
  let transferredMinor = 0n;
  let onTimeMinor = 0n;
  const contributing = [];

  for (const tx of candidateTransactions || []) {
    if (
      !isEligibleGoalTransaction(tx, {
        userId,
        categoryId: plainGoal.category_id,
        startDate,
      })
    ) {
      continue;
    }

    const amountInTarget = await convertContribution(tx, targetCurrency);
    const metadata = getTransactionMetadata(tx);
    const savingsMode = getSavingsMode(metadata, "allocate");
    const effectiveDate = resolveEffectiveTxDateOnly(tx);

    progressMinor += amountInTarget;
    if (savingsMode === "transfer") {
      transferredMinor += amountInTarget;
    } else {
      allocatedMinor += amountInTarget;
    }

    if (!endDate || effectiveDate <= endDate) {
      onTimeMinor += amountInTarget;
    }

    if (includeTransactions) {
      contributing.push({
        transaction_id: tx.transaction_id,
        account_id: tx.account_id ?? null,
        account_name: accountMap?.get(Number(tx.account_id))?.name ?? null,
        amount_minor: tx.amount_minor != null ? bigIntToSafeJsonValue(toBigIntSafe(tx.amount_minor)) : null,
        currency: tx.currency ?? tx.base_currency ?? null,
        amount_base_minor:
          tx.amount_base_minor != null ? bigIntToSafeJsonValue(toBigIntSafe(tx.amount_base_minor)) : null,
        base_currency: tx.base_currency ?? null,
        amount_in_target_minor: bigIntToSafeJsonValue(amountInTarget),
        savings_mode: savingsMode,
        transfer_destination: resolveTransferDestination(metadata, savingsMode),
        timestamp: tx.timestamp,
        accounting_date: tx.accounting_date ? normalizeDateOnlyString(tx.accounting_date) : null,
        effective_date: effectiveDate,
        description: tx.description ?? "",
      });
    }
  }

  const postDeadlineMinor = progressMinor - onTimeMinor;
  const derived = computeDerivedGoalMetrics({
    targetMinor,
    progressMinor,
    allocatedMinor,
    transferredMinor,
    onTimeMinor,
    postDeadlineMinor,
    monthlyPlanMinor,
    startDate,
    endDate,
    status: plainGoal.status,
    todayUtc,
  });

  const attributionWarning = buildAttributionWarning({
    goal: plainGoal,
    userId,
    sharedCategoryCount,
  });

  const response = {
    public_id: plainGoal.public_id,
    name: plainGoal.name,
    target_amount_minor: bigIntToSafeJsonValue(targetMinor),
    target_currency: targetCurrency,
    category_id: plainGoal.category_id,
    category: formatCategoryDTO(plainGoal.category),
    start_date: startDate,
    end_date: endDate,
    priority: plainGoal.priority ?? "medium",
    monthly_plan_minor: monthlyPlanMinor !== null ? bigIntToSafeJsonValue(monthlyPlanMinor) : null,
    icon_key: plainGoal.icon_key ?? null,
    status: plainGoal.status,
    ...derived,
    attribution_warning: attributionWarning,
    created_at: plainGoal.created_at,
    updated_at: plainGoal.updated_at,
  };

  if (includeTransactions) {
    response.contributing_transactions = contributing;
  }

  return response;
}

function buildUniqueGoalCategoryName(goalName, existingLowerNames) {
  const cleaned = (goalName || "Savings").trim();
  const baseCandidate = capitalizeTitleCase(`Goal: ${cleaned.slice(0, 64)}`);
  if (!existingLowerNames.has(baseCandidate.toLowerCase())) {
    return baseCandidate;
  }

  for (let suffix = 2; suffix <= 1000; suffix += 1) {
    const suffixTag = ` (${suffix})`;
    const maxRawLen = Math.max(1, 74 - suffixTag.length);
    const candidate = capitalizeTitleCase(`Goal: ${cleaned.slice(0, maxRawLen)}${suffixTag}`);
    if (!existingLowerNames.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  throw new ApiError(409, "Unable to allocate a unique category name for this goal");
}

function isUniqueConstraintError(err, constraintName = null) {
  if (!err) return false;
  const nameMatches =
    err.name === "SequelizeUniqueConstraintError" || err.parent?.code === "23505" || err.original?.code === "23505";
  if (!nameMatches) return false;
  if (!constraintName) return true;
  const target = err.parent?.constraint || err.original?.constraint || err.constraint || "";
  return target === constraintName;
}

async function resolveOrCreateGoalCategory(userId, data, dbTransaction) {
  const hasBothIds = data.category_id != null && data.categoryId != null;
  if (hasBothIds && Number(data.category_id) !== Number(data.categoryId)) {
    throw new ApiError(400, "category_id and categoryId must match when both are provided");
  }

  const requestedCategoryId = data.category_id ?? data.categoryId ?? null;
  const lockOpt = dbTransaction?.LOCK?.UPDATE ? { lock: dbTransaction.LOCK.UPDATE } : {};

  if (requestedCategoryId != null) {
    const category = await Category.findOne({
      where: { category_id: requestedCategoryId },
      transaction: dbTransaction,
      ...lockOpt,
    });

    if (!category) {
      throw new ApiError(400, "Category not found or not eligible for a goal");
    }
    if (category.user_id === null || category.is_system === true) {
      throw new ApiError(
        400,
        "System categories cannot be linked to a goal; choose or auto-create a dedicated personal savings category"
      );
    }
    if (Number(category.user_id) !== Number(userId)) {
      throw new ApiError(400, "Category not found or not owned by user");
    }
    if (String(category.type).toLowerCase() !== "savings") {
      throw new ApiError(400, "Category must be a savings category");
    }
    if (category.is_active === false) {
      throw new ApiError(400, "Inactive category cannot be linked to a goal");
    }

    const existingGoal = await Goal.findOne({
      where: { category_id: category.category_id },
      attributes: ["goal_id"],
      transaction: dbTransaction,
      ...lockOpt,
    });
    if (existingGoal) {
      throw new ApiError(409, "Selected savings category is already linked to another goal");
    }

    return Number(category.category_id);
  }

  const existingUserCategories = await Category.findAll({
    where: { user_id: userId, type: "savings" },
    attributes: ["name"],
    transaction: dbTransaction,
    raw: true,
  });
  const existingLowerNames = new Set(
    (existingUserCategories || []).map((row) =>
      String(row.name || "")
        .trim()
        .toLowerCase()
    )
  );
  const categoryName = buildUniqueGoalCategoryName(data.name, existingLowerNames);

  const createdCategory = await Category.create(
    {
      name: categoryName,
      type: "savings",
      group_id: null,
      is_system: false,
      is_active: true,
      user_id: userId,
    },
    { transaction: dbTransaction }
  );

  return Number(createdCategory.category_id);
}

/**
 * POST create goal. Atomically provisions a dedicated user savings category when category_id is omitted.
 */
async function createGoal(userId, data) {
  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  logger.info(
    {
      userId,
      targetCurrency: data?.target_currency ? String(data.target_currency).toUpperCase() : null,
      hasCategoryId: data?.category_id != null || data?.categoryId != null,
      hasEndDate: data?.end_date != null,
    },
    "createGoal called"
  );

  try {
    const targetCurrency = (data.target_currency || "").toString().trim().toUpperCase();
    const currencyExists = await Currency.findByPk(targetCurrency);
    if (!currencyExists) {
      throw new ApiError(400, "Invalid target_currency");
    }

    const startDate = normalizeDateOnlyString(data.start_date);
    const endDate = data.end_date != null ? normalizeDateOnlyString(data.end_date) : null;
    if (!startDate) {
      throw new ApiError(400, "start_date must be a valid YYYY-MM-DD date");
    }
    if (endDate != null && endDate <= startDate) {
      throw new ApiError(400, "end_date must be after start_date");
    }

    if (data.icon_key !== undefined && !isAllowedGoalIconKey(data.icon_key)) {
      throw new ApiError(400, "icon_key must be a valid approved icon key or null");
    }

    let createdGoal = null;
    for (let attempt = 1; attempt <= MAX_CREATE_CONCURRENCY_ATTEMPTS; attempt += 1) {
      try {
        createdGoal = await sequelize.transaction(async (dbTransaction) => {
          const categoryId = await resolveOrCreateGoalCategory(userId, data, dbTransaction);

          return Goal.create(
            {
              user_id: userId,
              name: (data.name || "Goal").trim(),
              target_amount_minor: data.target_amount_minor,
              target_currency: targetCurrency,
              category_id: categoryId,
              start_date: startDate,
              end_date: endDate,
              priority: data.priority ?? "medium",
              monthly_plan_minor: data.monthly_plan_minor ?? null,
              icon_key: data.icon_key ?? null,
              status: "active",
            },
            { transaction: dbTransaction }
          );
        });
        break;
      } catch (txErr) {
        if (isUniqueConstraintError(txErr, "uq_goals_category_id")) {
          throw new ApiError(409, "Selected savings category is already linked to another goal");
        }
        const canRetryAutoName =
          data.category_id == null &&
          data.categoryId == null &&
          isUniqueConstraintError(txErr, "uq_categories_user_type_name") &&
          attempt < MAX_CREATE_CONCURRENCY_ATTEMPTS;
        if (!canRetryAutoName) {
          throw txErr;
        }
      }
    }

    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "goal_create",
      entity: "goal",
      entity_id: createdGoal.public_id,
      details: { goal_id: createdGoal.goal_id },
    });

    logger.info({ userId, goalId: createdGoal.goal_id, publicId: createdGoal.public_id }, "Goal created");
    return await getGoalDetail(userId, createdGoal.public_id);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error creating goal", 500);
  }
}

/**
 * GET list goals with progress, derived health metrics, and batched queries.
 */
async function listGoals(userId, options = {}) {
  logger.info({ userId }, "listGoals called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const goals = await Goal.findAll({
      where: { user_id: userId },
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["category_id", "user_id", "name", "type", "icon_key", "is_active", "is_system"],
        },
        { model: Currency, as: "currency", attributes: ["code", "symbol", "minor_unit"] },
      ],
      order: [["created_at", "DESC"]],
    });

    if (!goals || goals.length === 0) {
      return [];
    }

    const categoryGoalCounts = new Map();
    const uniqueCategoryIds = [];
    const startDates = [];

    for (const goal of goals) {
      if (goal.category_id != null) {
        const catId = Number(goal.category_id);
        categoryGoalCounts.set(catId, (categoryGoalCounts.get(catId) || 0) + 1);
        if (categoryGoalCounts.get(catId) === 1) {
          uniqueCategoryIds.push(catId);
        }
        const startStr = normalizeDateOnlyString(goal.start_date);
        if (startStr) startDates.push(startStr);
      }
    }

    let transactions = [];
    if (uniqueCategoryIds.length > 0) {
      const minStartDate = startDates.sort()[0];
      const whereClause = {
        user_id: userId,
        category_id: { [Op.in]: uniqueCategoryIds },
        type: "savings",
      };
      if (minStartDate) {
        whereClause[Op.and] = [buildEffectiveDateMinWhere(minStartDate)];
      }
      transactions = await Transaction.findAll({
        where: whereClause,
        attributes: GOAL_TX_ATTRIBUTES,
        order: [
          ["timestamp", "ASC"],
          ["transaction_id", "ASC"],
        ],
        raw: true,
      });
    }

    const transactionsByCategory = new Map();
    for (const tx of transactions || []) {
      const catId = Number(tx.category_id);
      if (!transactionsByCategory.has(catId)) {
        transactionsByCategory.set(catId, []);
      }
      transactionsByCategory.get(catId).push(tx);
    }

    const todayUtc = getTodayUtcDateString(options.now);
    const currencyMap = await buildCurrencyMinorUnitMap(goals, transactions);
    const fxCache = new Map();
    const convertContribution = createGoalContributionConverter(currencyMap, fxCache, todayUtc);

    const results = [];
    for (const goal of goals) {
      const catId = goal.category_id != null ? Number(goal.category_id) : null;
      const categoryTransactions = catId != null ? transactionsByCategory.get(catId) || [] : [];
      const sharedCategoryCount = catId != null ? categoryGoalCounts.get(catId) || 1 : 0;

      const evaluated = await evaluateGoal(goal, categoryTransactions, {
        userId,
        convertContribution,
        todayUtc,
        includeTransactions: false,
        sharedCategoryCount,
      });
      results.push(evaluated);
    }

    return results;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error listing goals", 500);
  }
}

/**
 * GET goal detail + contributing transactions.
 */
async function getGoalDetail(userId, publicId, options = {}) {
  logger.info({ userId, publicId }, "getGoalDetail called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const goal = await Goal.findOne({
      where: { user_id: userId, public_id: publicId },
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["category_id", "user_id", "name", "type", "icon_key", "is_active", "is_system"],
        },
        { model: Currency, as: "currency", attributes: ["code", "symbol", "minor_unit"] },
      ],
    });

    if (!goal) {
      throw new ApiError(404, "Goal not found");
    }

    let sharedCategoryCount = 0;
    let transactions = [];
    if (goal.category_id != null) {
      if (typeof Goal.count === "function") {
        sharedCategoryCount = await Goal.count({ where: { category_id: goal.category_id } });
      } else {
        sharedCategoryCount = 1;
      }

      const startDate = normalizeDateOnlyString(goal.start_date);
      const whereClause = {
        user_id: userId,
        category_id: goal.category_id,
        type: "savings",
      };
      if (startDate) {
        whereClause[Op.and] = [buildEffectiveDateMinWhere(startDate)];
      }

      transactions = await Transaction.findAll({
        where: whereClause,
        attributes: GOAL_TX_ATTRIBUTES,
        order: [
          ["timestamp", "ASC"],
          ["transaction_id", "ASC"],
        ],
        raw: true,
      });
    }

    const accountIds = [
      ...new Set(
        (transactions || [])
          .map((tx) => tx.account_id)
          .filter((id) => id != null)
          .map(Number)
      ),
    ];
    const accountMap = new Map();
    if (accountIds.length > 0 && typeof Account.findAll === "function") {
      const accounts = await Account.findAll({
        where: { user_id: userId, account_id: { [Op.in]: accountIds } },
        attributes: ["account_id", "name"],
        raw: true,
      });
      for (const acc of accounts || []) {
        accountMap.set(Number(acc.account_id), acc);
      }
    }

    const todayUtc = getTodayUtcDateString(options.now);
    const currencyMap = await buildCurrencyMinorUnitMap([goal], transactions);
    const fxCache = new Map();
    const convertContribution = createGoalContributionConverter(currencyMap, fxCache, todayUtc);

    return await evaluateGoal(goal, transactions, {
      userId,
      convertContribution,
      todayUtc,
      includeTransactions: true,
      accountMap,
      sharedCategoryCount,
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching goal", 500);
  }
}

/**
 * PATCH update goal metadata. Never modifies account balances or transaction history.
 */
async function updateGoal(userId, publicId, data) {
  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  logger.info(
    { userId, publicId, updatedFields: data && typeof data === "object" ? Object.keys(data) : [] },
    "updateGoal called"
  );

  try {
    const goal = await Goal.findOne({
      where: { user_id: userId, public_id: publicId },
    });

    if (!goal) {
      throw new ApiError(404, "Goal not found");
    }

    const updates = {};
    if (data.name !== undefined) updates.name = String(data.name).trim();
    if (data.target_amount_minor !== undefined) updates.target_amount_minor = data.target_amount_minor;
    if (data.target_currency !== undefined) {
      const curr = (data.target_currency || "").toString().trim().toUpperCase();
      const exists = await Currency.findByPk(curr);
      if (!exists) throw new ApiError(400, "Invalid target_currency");
      updates.target_currency = curr;
    }
    if (data.end_date !== undefined) {
      if (data.end_date === null) {
        updates.end_date = null;
      } else {
        const normalizedEnd = normalizeDateOnlyString(data.end_date);
        const startDateStr = normalizeDateOnlyString(goal.start_date);
        if (!normalizedEnd) {
          throw new ApiError(400, "end_date must be a valid YYYY-MM-DD date");
        }
        if (startDateStr && normalizedEnd <= startDateStr) {
          throw new ApiError(400, "end_date must be after start_date");
        }
        updates.end_date = normalizedEnd;
      }
    }
    if (data.priority !== undefined) updates.priority = data.priority;
    if (data.monthly_plan_minor !== undefined) updates.monthly_plan_minor = data.monthly_plan_minor;
    if (data.icon_key !== undefined) {
      if (!isAllowedGoalIconKey(data.icon_key)) {
        throw new ApiError(400, "icon_key must be a valid approved icon key or null");
      }
      updates.icon_key = data.icon_key;
    }
    if (data.status !== undefined) updates.status = data.status;

    await goal.update(updates);

    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "goal_update",
      entity: "goal",
      entity_id: publicId,
      details: { updated_fields: Object.keys(updates) },
    });

    logger.info({ userId, goalId: goal.goal_id, publicId }, "Goal updated");
    return await getGoalDetail(userId, publicId);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error updating goal", 500);
  }
}

/**
 * DELETE goal (soft: set status=archived). Preserves category reservation and transaction history.
 */
async function deleteGoal(userId, publicId) {
  logger.info({ userId, publicId }, "deleteGoal called");

  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  try {
    const goal = await Goal.findOne({
      where: { user_id: userId, public_id: publicId },
    });

    if (!goal) {
      throw new ApiError(404, "Goal not found");
    }

    await goal.update({ status: "archived" });

    await writeAuditLogSafely({
      user_id: userId,
      log_type: "audit",
      action: "goal_delete",
      entity: "goal",
      entity_id: publicId,
      details: { goal_id: goal.goal_id },
    });

    logger.info({ userId, goalId: goal.goal_id, publicId }, "Goal archived");
    return null;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error deleting goal", 500);
  }
}

const MAX_PACE_MONTH_CHECKPOINTS = 24;
const SHORT_MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseMonthKey(monthKey) {
  const [yearStr, monthStr] = String(monthKey).split("-");
  return { year: Number(yearStr), month: Number(monthStr) };
}

function shiftUtcMonthKey(monthKey, deltaMonths) {
  const { year, month } = parseMonthKey(monthKey);
  const zeroBased = month - 1 + deltaMonths;
  const shiftedYear = year + Math.floor(zeroBased / 12);
  const shiftedMonth = ((zeroBased % 12) + 12) % 12;
  return `${String(shiftedYear).padStart(4, "0")}-${String(shiftedMonth + 1).padStart(2, "0")}`;
}

function computeMonthKeyDiff(startMonthKey, endMonthKey) {
  const start = parseMonthKey(startMonthKey);
  const end = parseMonthKey(endMonthKey);
  return (end.year - start.year) * 12 + (end.month - start.month);
}

function getMonthEndUtcDateString(monthKey) {
  const { year, month } = parseMonthKey(monthKey);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function formatAnalyticsMonthLabel(monthKey) {
  const { year, month } = parseMonthKey(monthKey);
  const name = SHORT_MONTH_NAMES[month - 1] || monthKey;
  return `${name} '${String(year).slice(-2)}`;
}

function toBasisTenthsPercent(partBig, totalBig) {
  if (totalBig <= 0n || partBig <= 0n) return 0;
  const tenths = (partBig * 1000n + totalBig / 2n) / totalBig;
  return Number(tenths) / 10;
}

/**
 * GET /goals/analytics
 * Batched historical Savings Pace, 6M/12M Monthly Contributions, and Funding Mix analytics.
 */
async function getGoalAnalytics(userId, query = {}, options = {}) {
  if (userId == null) {
    throw new ApiError(400, "User ID is required");
  }

  const requestedGoalId = query.goal_id ? String(query.goal_id).trim() : null;
  const windowMonths = Number(query.months) === 12 ? 12 : 6;
  const requestedCurrency = query.currency ? String(query.currency).trim().toUpperCase() : null;
  const currencyOnly = Boolean(query.currency_only);

  logger.info(
    { userId, hasGoalId: Boolean(requestedGoalId), windowMonths, requestedCurrency, currencyOnly },
    "getGoalAnalytics called"
  );

  try {
    if (requestedCurrency) {
      const currencyExists = await Currency.findByPk(requestedCurrency);
      if (!currencyExists) {
        throw new ApiError(400, "Invalid reporting currency code");
      }
    }

    const goals = await Goal.findAll({
      where: { user_id: userId },
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["category_id", "user_id", "name", "type", "icon_key", "is_active", "is_system"],
        },
        { model: Currency, as: "currency", attributes: ["code", "symbol", "minor_unit"] },
      ],
      order: [["created_at", "DESC"]],
    });

    const todayUtc = getTodayUtcDateString(options.now);
    const currentMonthKey = todayUtc.slice(0, 7);
    const windowStartKey = shiftUtcMonthKey(currentMonthKey, -(windowMonths - 1));
    const windowStartDate = `${windowStartKey}-01`;

    const allGoals = goals || [];
    const activeGoals = allGoals.filter((goal) => goal.status === "active");

    let focusGoal = null;
    if (requestedGoalId) {
      focusGoal = allGoals.find((goal) => goal.public_id === requestedGoalId) || null;
      if (!focusGoal) {
        throw new ApiError(404, "Goal not found");
      }
    } else {
      focusGoal = activeGoals[0] ?? null;
    }

    const availableCurrencies = [
      ...new Set(activeGoals.map((goal) => String(goal.target_currency || "").toUpperCase()).filter(Boolean)),
    ].sort();

    const reportingCurrency =
      requestedCurrency ||
      (focusGoal ? String(focusGoal.target_currency).toUpperCase() : null) ||
      availableCurrencies[0] ||
      "INR";

    const portfolioGoals = currencyOnly
      ? activeGoals.filter((goal) => String(goal.target_currency).toUpperCase() === reportingCurrency)
      : activeGoals;

    const categoryIdsSet = new Set();
    const minStartCandidates = [windowStartDate];

    if (focusGoal?.category_id != null) {
      categoryIdsSet.add(Number(focusGoal.category_id));
      const focusStart = normalizeDateOnlyString(focusGoal.start_date);
      if (focusStart) minStartCandidates.push(focusStart);
    }

    const portfolioMinStartByCategory = new Map();
    for (const goal of portfolioGoals) {
      if (goal.category_id == null) continue;
      const catId = Number(goal.category_id);
      categoryIdsSet.add(catId);
      const goalStart = normalizeDateOnlyString(goal.start_date);
      if (goalStart) {
        minStartCandidates.push(goalStart);
        const existingMin = portfolioMinStartByCategory.get(catId);
        if (!existingMin || goalStart < existingMin) {
          portfolioMinStartByCategory.set(catId, goalStart);
        }
      } else if (!portfolioMinStartByCategory.has(catId)) {
        portfolioMinStartByCategory.set(catId, null);
      }
    }

    const categoryIds = [...categoryIdsSet];
    let transactions = [];
    if (categoryIds.length > 0) {
      const earliestMinDate = minStartCandidates.sort()[0];
      const whereClause = {
        user_id: userId,
        category_id: { [Op.in]: categoryIds },
        type: "savings",
      };
      if (earliestMinDate) {
        whereClause[Op.and] = [buildEffectiveDateMinWhere(earliestMinDate)];
      }
      transactions = await Transaction.findAll({
        where: whereClause,
        attributes: GOAL_TX_ATTRIBUTES,
        order: [
          ["timestamp", "ASC"],
          ["transaction_id", "ASC"],
        ],
        raw: true,
      });
    }

    const currencyMap = await buildCurrencyMinorUnitMap(allGoals, transactions);
    if (!currencyMap.has(reportingCurrency) && typeof Currency.findByPk === "function") {
      await getMinorUnit(currencyMap, reportingCurrency);
    }
    const fxCache = new Map();
    const convertContribution = createGoalContributionConverter(currencyMap, fxCache, todayUtc);

    // 1. Reconstruct cumulative Savings Pace for focusGoal
    let pace = null;
    if (focusGoal) {
      const plainFocus = focusGoal.get ? focusGoal.get({ plain: true }) : focusGoal;
      const focusStartDate = normalizeDateOnlyString(plainFocus.start_date) || todayUtc;
      const focusEndDate = normalizeDateOnlyString(plainFocus.end_date);
      const focusTargetCurrency = String(plainFocus.target_currency).toUpperCase();
      const focusTargetMinor = toBigIntSafe(plainFocus.target_amount_minor);
      const focusCatId = plainFocus.category_id != null ? Number(plainFocus.category_id) : null;

      const datedContributions = [];
      let futureAttributedBig = 0n;

      for (const tx of transactions || []) {
        if (
          !isEligibleGoalTransaction(tx, {
            userId,
            categoryId: focusCatId,
            startDate: focusStartDate,
          })
        ) {
          continue;
        }
        const effectiveDate = resolveEffectiveTxDateOnly(tx);
        const converted = await convertContribution(tx, focusTargetCurrency);
        if (effectiveDate > todayUtc) {
          futureAttributedBig += converted;
        } else {
          datedContributions.push({ effectiveDate, amountBig: converted });
        }
      }

      datedContributions.sort((left, right) => left.effectiveDate.localeCompare(right.effectiveDate));

      const focusStartMonth = focusStartDate.slice(0, 7);
      const totalDaysBig =
        focusEndDate != null
          ? BigInt(Math.max(1, Math.round((parseUtcDateMs(focusEndDate) - parseUtcDateMs(focusStartDate)) / DAY_MS)))
          : null;

      const computeEvenTargetAt = (cutoffDate) => {
        if (!focusEndDate || totalDaysBig == null) return null;
        const startMs = parseUtcDateMs(focusStartDate);
        const cutoffMs = parseUtcDateMs(cutoffDate);
        if (cutoffMs <= startMs) return 0n;
        const endMs = parseUtcDateMs(focusEndDate);
        const cappedMs = Math.min(cutoffMs, endMs);
        const elapsedDays = BigInt(
          Math.max(0, Math.min(Number(totalDaysBig), Math.round((cappedMs - startMs) / DAY_MS)))
        );
        return (focusTargetMinor * elapsedDays) / totalDaysBig;
      };

      const points = [];
      if (focusStartMonth > currentMonthKey) {
        points.push({
          month_key: currentMonthKey,
          label: formatAnalyticsMonthLabel(currentMonthKey),
          cutoff_date: todayUtc,
          is_current_period: true,
          actual_saved_minor: 0,
          even_target_pace_minor: computeEvenTargetAt(todayUtc) != null ? 0 : null,
        });
      } else {
        const spanMonths = computeMonthKeyDiff(focusStartMonth, currentMonthKey) + 1;
        const pointCount = Math.min(MAX_PACE_MONTH_CHECKPOINTS, Math.max(1, spanMonths));
        const firstPointMonthKey = shiftUtcMonthKey(currentMonthKey, -(pointCount - 1));
        const firstPointStartDate = `${firstPointMonthKey}-01`;

        let runningActualBig = 0n;
        let txCursor = 0;
        while (
          txCursor < datedContributions.length &&
          datedContributions[txCursor].effectiveDate < firstPointStartDate
        ) {
          runningActualBig += datedContributions[txCursor].amountBig;
          txCursor += 1;
        }

        for (let offset = 0; offset < pointCount; offset += 1) {
          const monthKey = shiftUtcMonthKey(firstPointMonthKey, offset);
          const isCurrentPeriod = monthKey === currentMonthKey;
          const cutoffDate = isCurrentPeriod ? todayUtc : getMonthEndUtcDateString(monthKey);

          while (
            txCursor < datedContributions.length &&
            datedContributions[txCursor].effectiveDate <= cutoffDate
          ) {
            runningActualBig += datedContributions[txCursor].amountBig;
            txCursor += 1;
          }

          const evenTargetBig = computeEvenTargetAt(cutoffDate);
          points.push({
            month_key: monthKey,
            label: formatAnalyticsMonthLabel(monthKey),
            cutoff_date: cutoffDate,
            is_current_period: isCurrentPeriod,
            actual_saved_minor: bigIntToSafeJsonValue(runningActualBig),
            even_target_pace_minor: evenTargetBig !== null ? bigIntToSafeJsonValue(evenTargetBig) : null,
          });
        }

        // If goal started within the current month before todayUtc, prepend a true 0-baseline start anchor
        // so the chart plots progression from start_date to today rather than a lone dot.
        if (pointCount === 1 && focusStartDate < todayUtc && points.length === 1) {
          points.unshift({
            month_key: focusStartMonth,
            label: "Start",
            cutoff_date: focusStartDate,
            is_current_period: false,
            actual_saved_minor: 0,
            even_target_pace_minor: focusEndDate != null ? 0 : null,
          });
        }
      }

      const lastPoint = points[points.length - 1];
      const latestActualBig = toBigIntSafe(lastPoint?.actual_saved_minor ?? 0);
      const latestEvenBig =
        lastPoint?.even_target_pace_minor != null ? toBigIntSafe(lastPoint.even_target_pace_minor) : null;

      pace = {
        goal_public_id: plainFocus.public_id,
        goal_name: plainFocus.name,
        goal_status: plainFocus.status,
        target_currency: focusTargetCurrency,
        target_amount_minor: bigIntToSafeJsonValue(focusTargetMinor),
        start_date: focusStartDate,
        end_date: focusEndDate,
        actual_saved_minor: bigIntToSafeJsonValue(latestActualBig),
        future_attributed_minor: bigIntToSafeJsonValue(futureAttributedBig),
        total_goal_progress_minor: bigIntToSafeJsonValue(latestActualBig + futureAttributedBig),
        even_target_pace_minor: latestEvenBig !== null ? bigIntToSafeJsonValue(latestEvenBig) : null,
        variance_minor:
          latestEvenBig !== null ? bigIntToSafeJsonValue(latestActualBig - latestEvenBig) : null,
        reconstruction_note:
          "Cumulative pace reconstructs eligible posted savings against this goal's current target, currency, and start date.",
        points,
      };
    }

    // 2. Aggregate 6M/12M Monthly Contributions & Funding Mix (strictly deduplicated across goals)
    const monthBuckets = [];
    const bucketByKey = new Map();
    for (let idx = 0; idx < windowMonths; idx += 1) {
      const monthKey = shiftUtcMonthKey(windowStartKey, idx);
      const bucket = {
        month_key: monthKey,
        label: formatAnalyticsMonthLabel(monthKey),
        is_incomplete: monthKey === currentMonthKey,
        allocatedBig: 0n,
        transferredBig: 0n,
        unclassifiedBig: 0n,
      };
      monthBuckets.push(bucket);
      bucketByKey.set(monthKey, bucket);
    }

    const seenContributionTxIds = new Set();
    const includedCurrenciesSet = new Set();

    for (const tx of transactions || []) {
      if (tx == null || tx.deleted_at != null) continue;
      if (tx.user_id != null && Number(tx.user_id) !== Number(userId)) continue;
      if (tx.type != null && String(tx.type).toLowerCase() !== "savings") continue;
      if (!isPrimarySavingsContribution(tx)) continue;

      const catId = tx.category_id != null ? Number(tx.category_id) : null;
      if (catId == null || !portfolioMinStartByCategory.has(catId)) continue;

      if (tx.transaction_id != null && seenContributionTxIds.has(Number(tx.transaction_id))) {
        continue;
      }

      const effectiveDate = resolveEffectiveTxDateOnly(tx);
      if (!effectiveDate || effectiveDate < windowStartDate || effectiveDate > todayUtc) continue;

      const minCategoryStart = portfolioMinStartByCategory.get(catId);
      if (minCategoryStart && effectiveDate < minCategoryStart) continue;

      const monthKey = effectiveDate.slice(0, 7);
      const bucket = bucketByKey.get(monthKey);
      if (!bucket) continue;

      if (tx.transaction_id != null) {
        seenContributionTxIds.add(Number(tx.transaction_id));
      }

      const sourceCurrency = String(tx.currency || tx.base_currency || reportingCurrency).toUpperCase();
      includedCurrenciesSet.add(sourceCurrency);

      const convertedBig = await convertContribution(tx, reportingCurrency);
      const mode = resolveExplicitSavingsMode(tx);

      if (mode === "transfer") {
        bucket.transferredBig += convertedBig;
      } else if (mode === "allocate") {
        bucket.allocatedBig += convertedBig;
      } else {
        bucket.unclassifiedBig += convertedBig;
      }
    }

    let totalAllocatedBig = 0n;
    let totalTransferredBig = 0n;
    let totalUnclassifiedBig = 0n;

    const series = monthBuckets.map((bucket) => {
      totalAllocatedBig += bucket.allocatedBig;
      totalTransferredBig += bucket.transferredBig;
      totalUnclassifiedBig += bucket.unclassifiedBig;
      const monthTotalBig = bucket.allocatedBig + bucket.transferredBig + bucket.unclassifiedBig;

      return {
        month_key: bucket.month_key,
        label: bucket.label,
        is_incomplete: bucket.is_incomplete,
        allocated_minor: bigIntToSafeJsonValue(bucket.allocatedBig),
        transferred_minor: bigIntToSafeJsonValue(bucket.transferredBig),
        unclassified_minor: bigIntToSafeJsonValue(bucket.unclassifiedBig),
        total_minor: bigIntToSafeJsonValue(monthTotalBig),
      };
    });

    const grandTotalBig = totalAllocatedBig + totalTransferredBig + totalUnclassifiedBig;
    const includedCurrencies = [...includedCurrenciesSet].sort();
    const hasFxConversion = includedCurrencies.some((code) => code !== reportingCurrency);
    const reportingScope = currencyOnly
      ? "filtered_currency"
      : availableCurrencies.length > 1 || hasFxConversion
        ? "fx_converted"
        : "single_currency";

    const totals = {
      allocated_minor: bigIntToSafeJsonValue(totalAllocatedBig),
      transferred_minor: bigIntToSafeJsonValue(totalTransferredBig),
      unclassified_minor: bigIntToSafeJsonValue(totalUnclassifiedBig),
      total_minor: bigIntToSafeJsonValue(grandTotalBig),
    };

    return {
      generated_at: todayUtc,
      focus_goal_id: focusGoal?.public_id ?? null,
      available_currencies: availableCurrencies,
      pace,
      contributions: {
        months: windowMonths,
        reporting_currency: reportingCurrency,
        reporting_scope: reportingScope,
        currency_only: currencyOnly,
        included_currencies: includedCurrencies,
        series,
        totals,
      },
      funding_mix: {
        window_months: windowMonths,
        reporting_currency: reportingCurrency,
        reporting_scope: reportingScope,
        total_minor: totals.total_minor,
        allocated_minor: totals.allocated_minor,
        transferred_minor: totals.transferred_minor,
        unclassified_minor: totals.unclassified_minor,
        allocated_percent: toBasisTenthsPercent(totalAllocatedBig, grandTotalBig),
        transferred_percent: toBasisTenthsPercent(totalTransferredBig, grandTotalBig),
        unclassified_percent: toBasisTenthsPercent(totalUnclassifiedBig, grandTotalBig),
      },
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error fetching goal analytics", 500);
  }
}

export {
  createGoal,
  listGoals,
  getGoalDetail,
  getGoalAnalytics,
  updateGoal,
  deleteGoal,
  convertAmountBigInt,
  computeDerivedGoalMetrics,
};
