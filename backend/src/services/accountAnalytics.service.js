import { Op } from "sequelize";
import { VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES } from "../constants/constants.js";
import { Account, Currency, Transaction } from "../models/index.js";
import ApiError from "../utils/ApiError.js";
import {
  computeBalanceFromTransactions,
  getBalanceDeltaFromTransaction,
  normalizeTransactionType,
} from "../utils/accountBalance.js";
import {
  resolveAttributedDateKey,
  resolveMovementDateKey,
  toUtcDateOnly,
} from "../utils/creditCardBilling.js";
import { attachCreditCardMetrics } from "../utils/creditCardMetrics.js";
import {
  isCreditCardRepaymentTransaction,
  isRefundTransaction,
  isRepaymentInflow,
  isRepaymentOutflow,
} from "../utils/creditCardTransaction.js";
import { getSavingsMode, getTransferLeg } from "../utils/savingsTransaction.js";
import handleServerError from "../utils/handleServerError.js";
import logger from "../utils/logger.js";

const currencyInclude = { model: Currency, as: "currency", attributes: ["code", "name", "symbol", "minor_unit"] };

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shiftMonthKey(monthKey, deltaMonths) {
  const [yStr, mStr] = String(monthKey).split("-");
  const baseDate = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + deltaMonths, 1));
  const y = baseDate.getUTCFullYear();
  const m = String(baseDate.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function getMonthEndDateKey(monthKey) {
  const [yStr, mStr] = String(monthKey).split("-");
  const end = new Date(Date.UTC(Number(yStr), Number(mStr), 0));
  return end.toISOString().slice(0, 10);
}

function formatMonthLabel(monthKey) {
  const [yStr, mStr] = String(monthKey).split("-");
  const mIdx = Number(mStr) - 1;
  const shortYear = String(yStr).slice(-2);
  return `${SHORT_MONTHS[mIdx] || mStr} '${shortYear}`;
}

function addDaysUtc(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function shiftRangeStartDate(endDateKey, range) {
  const [y, m, d] = endDateKey.split("-").map(Number);
  if (range === "1m") {
    return new Date(Date.UTC(y, m - 2, d)).toISOString().slice(0, 10);
  }
  if (range === "3m") {
    return new Date(Date.UTC(y, m - 4, d)).toISOString().slice(0, 10);
  }
  if (range === "6m") {
    return new Date(Date.UTC(y, m - 7, d)).toISOString().slice(0, 10);
  }
  if (range === "1y") {
    return new Date(Date.UTC(y - 1, m - 1, d)).toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Resolve currency-scoped monthly credit-card spending vs repayments alongside bank cash movements
 * and point-in-time net financial position snapshots.
 */
export async function getSpendingVsRepaymentAnalytics(
  userId,
  { currency_code = null, months = 6, account_id = null, end_month = null } = {}
) {
  logger.info({ userId, currency_code, months, account_id, end_month }, "getSpendingVsRepaymentAnalytics called");

  if (!userId) throw new ApiError(400, "User ID is required");

  try {
    const allAccounts = await Account.findAll({
      where: { user_id: userId },
      include: [currencyInclude],
      order: [
        ["display_order", "ASC"],
        ["name", "ASC"],
      ],
    });
    const plainAccounts = (allAccounts || []).map(attachCreditCardMetrics);

    let scopedFilterCard = null;
    if (account_id != null) {
      scopedFilterCard = plainAccounts.find((a) => Number(a.account_id) === Number(account_id));
      if (!scopedFilterCard) {
        throw new ApiError(404, "Account not found");
      }
      if (String(scopedFilterCard.type || "").toLowerCase() !== "credit_card") {
        throw new ApiError(400, "Selected account must be a credit card");
      }
    }

    const creditCards = plainAccounts.filter((a) => String(a.type || "").toLowerCase() === "credit_card");
    const activeCards = creditCards.filter((a) => a.is_active !== false);

    const availableCurrencies = [
      ...new Set(
        (activeCards.length > 0 ? activeCards : creditCards.length > 0 ? creditCards : plainAccounts)
          .map((a) => String(a.currency_code || "").toUpperCase())
          .filter(Boolean)
      ),
    ];

    const resolvedCurrency = scopedFilterCard
      ? String(scopedFilterCard.currency_code || "").toUpperCase()
      : currency_code
        ? String(currency_code).trim().toUpperCase()
        : availableCurrencies[0] || null;

    const targetEndMonth = end_month || toUtcDateOnly(new Date()).slice(0, 7);
    const windowMonths = Number(months) || 6;
    const monthKeys = [];
    for (let i = -(windowMonths - 1); i <= 0; i += 1) {
      monthKeys.push(shiftMonthKey(targetEndMonth, i));
    }

    if (!resolvedCurrency) {
      return {
        currency_code: null,
        available_currencies: [],
        months: windowMonths,
        account_id: account_id ?? null,
        items: monthKeys.map((month) => ({
          month,
          label: formatMonthLabel(month),
          card_purchases_minor: 0,
          card_refunds_minor: 0,
          net_card_spending_minor: 0,
          attributed_expense_minor: 0,
          repayments_minor: 0,
          variance_minor: 0,
          bank_inflows_minor: 0,
          bank_outflows_minor: 0,
          bank_non_repayment_outflows_minor: 0,
          internal_transfers_minor: 0,
          month_end_card_debt_minor: 0,
          month_end_funding_balance_minor: 0,
          month_end_net_position_minor: 0,
          purchase_count: 0,
          refund_count: 0,
          repayment_count: 0,
        })),
        totals: {
          card_purchases_minor: 0,
          card_refunds_minor: 0,
          net_card_spending_minor: 0,
          attributed_expense_minor: 0,
          repayments_minor: 0,
          variance_minor: 0,
          bank_inflows_minor: 0,
          bank_outflows_minor: 0,
          bank_non_repayment_outflows_minor: 0,
          internal_transfers_minor: 0,
        },
      };
    }

    const currencyAccounts = plainAccounts.filter(
      (a) => String(a.currency_code || "").toUpperCase() === resolvedCurrency
    );
    const scopedCards = scopedFilterCard
      ? [scopedFilterCard]
      : currencyAccounts.filter((a) => String(a.type || "").toLowerCase() === "credit_card");
    const scopedCardIdSet = new Set(scopedCards.map((c) => Number(c.account_id)));

    const fundingAccounts = currencyAccounts.filter((a) =>
      VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES.includes(String(a.type || "").toLowerCase())
    );
    const fundingAccountIdSet = new Set(fundingAccounts.map((a) => Number(a.account_id)));

    const netWorthAssetAccounts = currencyAccounts.filter(
      (a) =>
        String(a.type || "").toLowerCase() !== "credit_card" &&
        a.include_in_net_worth !== false
    );
    const netWorthCardAccounts = scopedFilterCard
      ? scopedCards
      : currencyAccounts.filter(
          (a) =>
            String(a.type || "").toLowerCase() === "credit_card" &&
            a.include_in_net_worth !== false
        );

    const queryAccountIds = [
      ...new Set(currencyAccounts.map((a) => Number(a.account_id))),
    ];

    const allTxs =
      queryAccountIds.length > 0
        ? await Transaction.findAll({
            where: {
              user_id: userId,
              account_id: { [Op.in]: queryAccountIds },
            },
            attributes: [
              "transaction_id",
              "account_id",
              "type",
              "amount_minor",
              "timestamp",
              "accounting_date",
              "metadata",
              "deleted_at",
            ],
            order: [
              ["timestamp", "ASC"],
              ["transaction_id", "ASC"],
            ],
            raw: true,
          })
        : [];

    const buckets = new Map();
    for (const month of monthKeys) {
      buckets.set(month, {
        month,
        label: formatMonthLabel(month),
        card_purchases_minor: 0,
        card_refunds_minor: 0,
        net_card_spending_minor: 0,
        attributed_expense_minor: 0,
        repayments_minor: 0,
        variance_minor: 0,
        bank_inflows_minor: 0,
        bank_outflows_minor: 0,
        bank_non_repayment_outflows_minor: 0,
        internal_transfers_minor: 0,
        month_end_card_debt_minor: 0,
        month_end_funding_balance_minor: 0,
        month_end_net_position_minor: 0,
        purchase_count: 0,
        refund_count: 0,
        repayment_count: 0,
      });
    }

    const txsByAccountId = new Map();
    for (const tx of allTxs || []) {
      if (tx?.deleted_at) continue;
      const accId = Number(tx.account_id);
      if (!txsByAccountId.has(accId)) txsByAccountId.set(accId, []);
      txsByAccountId.get(accId).push(tx);

      const moveDateKey = resolveMovementDateKey(tx);
      const attrDateKey = resolveAttributedDateKey(tx);
      const moveMonth = moveDateKey ? moveDateKey.slice(0, 7) : null;
      const attrMonth = attrDateKey ? attrDateKey.slice(0, 7) : null;

      const amountMinor = Number(tx.amount_minor) || 0;
      const normalizedType = normalizeTransactionType(tx.type);

      if (scopedCardIdSet.has(accId)) {
        if (moveMonth && buckets.has(moveMonth)) {
          const b = buckets.get(moveMonth);
          if (normalizedType === "expense") {
            b.card_purchases_minor += amountMinor;
            b.purchase_count += 1;
          } else if (isRefundTransaction(tx)) {
            b.card_refunds_minor += amountMinor;
            b.refund_count += 1;
          } else if (isRepaymentInflow(tx)) {
            b.repayments_minor += amountMinor;
            b.repayment_count += 1;
          }
        }

        if (attrMonth && buckets.has(attrMonth)) {
          const ab = buckets.get(attrMonth);
          if (normalizedType === "expense") {
            ab.attributed_expense_minor += amountMinor;
          } else if (isRefundTransaction(tx)) {
            ab.attributed_expense_minor -= amountMinor;
          }
        }
      }

      if (fundingAccountIdSet.has(accId) && moveMonth && buckets.has(moveMonth)) {
        const fb = buckets.get(moveMonth);
        const delta = getBalanceDeltaFromTransaction(tx);

        if (isRepaymentOutflow(tx)) {
          fb.bank_outflows_minor += amountMinor;
          // If card filter is off and funding outflow wasn't counted via card inflow (always paired),
          // repayments_minor still totals strictly from card repayment inflows so inflows/outflows never double count.
        } else if (normalizedType === "transfer" && !isCreditCardRepaymentTransaction(tx)) {
          if (getTransferLeg(tx.metadata) !== "mirror") {
            fb.internal_transfers_minor += Math.abs(delta);
          }
        } else if (normalizedType === "savings") {
          const savingsMode = getSavingsMode(tx.metadata);
          const leg = getTransferLeg(tx.metadata);
          if (savingsMode === "transfer") {
            // Count internal savings transfers once on the primary leg rather than double-counting mirror legs.
            if (leg === "primary" && !fundingAccountIdSet.has(Number(tx.metadata?.destination_account_id))) {
              fb.bank_outflows_minor += amountMinor;
              fb.bank_non_repayment_outflows_minor += amountMinor;
            } else if (leg === "mirror" && !fundingAccountIdSet.has(Number(tx.metadata?.source_account_id))) {
              fb.bank_inflows_minor += amountMinor;
            } else if (leg === "primary") {
              fb.internal_transfers_minor += amountMinor;
            }
          }
        } else if (delta > 0) {
          fb.bank_inflows_minor += delta;
        } else if (delta < 0) {
          fb.bank_outflows_minor += -delta;
          fb.bank_non_repayment_outflows_minor += -delta;
        }
      }
    }

    // Reconstruct accurate month-end balances using opening balances + movement deltas <= monthEndDate.
    for (const month of monthKeys) {
      const monthEndDate = getMonthEndDateKey(month);
      const b = buckets.get(month);

      b.net_card_spending_minor = b.card_purchases_minor - b.card_refunds_minor;
      b.variance_minor = b.net_card_spending_minor - b.repayments_minor;

      let cardBalanceSum = 0;
      for (const card of scopedCards) {
        const txs = (txsByAccountId.get(Number(card.account_id)) || []).filter((t) => {
          const d = resolveMovementDateKey(t);
          return d && d <= monthEndDate;
        });
        cardBalanceSum += computeBalanceFromTransactions(card.opening_balance_minor, txs);
      }
      b.month_end_card_debt_minor = Math.max(0, -cardBalanceSum);

      let fundingSum = 0;
      for (const acc of fundingAccounts) {
        const txs = (txsByAccountId.get(Number(acc.account_id)) || []).filter((t) => {
          const d = resolveMovementDateKey(t);
          return d && d <= monthEndDate;
        });
        fundingSum += computeBalanceFromTransactions(acc.opening_balance_minor, txs);
      }
      b.month_end_funding_balance_minor = fundingSum;

      let assetNetWorthSum = 0;
      for (const acc of netWorthAssetAccounts) {
        const txs = (txsByAccountId.get(Number(acc.account_id)) || []).filter((t) => {
          const d = resolveMovementDateKey(t);
          return d && d <= monthEndDate;
        });
        assetNetWorthSum += computeBalanceFromTransactions(acc.opening_balance_minor, txs);
      }
      let nwCardBalanceSum = 0;
      for (const card of netWorthCardAccounts) {
        const txs = (txsByAccountId.get(Number(card.account_id)) || []).filter((t) => {
          const d = resolveMovementDateKey(t);
          return d && d <= monthEndDate;
        });
        nwCardBalanceSum += computeBalanceFromTransactions(card.opening_balance_minor, txs);
      }
      b.month_end_net_position_minor = assetNetWorthSum + nwCardBalanceSum;
    }

    const items = monthKeys.map((m) => buckets.get(m));
    const totals = items.reduce(
      (acc, row) => ({
        card_purchases_minor: acc.card_purchases_minor + row.card_purchases_minor,
        card_refunds_minor: acc.card_refunds_minor + row.card_refunds_minor,
        net_card_spending_minor: acc.net_card_spending_minor + row.net_card_spending_minor,
        attributed_expense_minor: acc.attributed_expense_minor + row.attributed_expense_minor,
        repayments_minor: acc.repayments_minor + row.repayments_minor,
        variance_minor: acc.variance_minor + row.variance_minor,
        bank_inflows_minor: acc.bank_inflows_minor + row.bank_inflows_minor,
        bank_outflows_minor: acc.bank_outflows_minor + row.bank_outflows_minor,
        bank_non_repayment_outflows_minor:
          acc.bank_non_repayment_outflows_minor + row.bank_non_repayment_outflows_minor,
        internal_transfers_minor: acc.internal_transfers_minor + row.internal_transfers_minor,
      }),
      {
        card_purchases_minor: 0,
        card_refunds_minor: 0,
        net_card_spending_minor: 0,
        attributed_expense_minor: 0,
        repayments_minor: 0,
        variance_minor: 0,
        bank_inflows_minor: 0,
        bank_outflows_minor: 0,
        bank_non_repayment_outflows_minor: 0,
        internal_transfers_minor: 0,
      }
    );

    return {
      currency_code: resolvedCurrency,
      available_currencies: availableCurrencies,
      multi_currency_scope_active: availableCurrencies.length > 1,
      months: windowMonths,
      account_id: account_id ?? null,
      items,
      totals,
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error computing spending vs repayment analytics", 500);
  }
}

/**
 * Reconstruct chronological EOD balance curves strictly from opening balances and ledger movements.
 */
export async function getAccountBalanceHistoryAnalytics(
  userId,
  {
    scope = "portfolio",
    account_id = null,
    currency_code = null,
    range = "3m",
    include_inactive = true,
    net_worth_only = false,
    as_of = null,
  } = {}
) {
  logger.info(
    { userId, scope, account_id, currency_code, range, include_inactive, net_worth_only },
    "getAccountBalanceHistoryAnalytics called"
  );

  if (!userId) throw new ApiError(400, "User ID is required");

  try {
    const effectiveAsOf = toUtcDateOnly(as_of) || toUtcDateOnly(new Date());
    const allAccounts = await Account.findAll({
      where: { user_id: userId },
      include: [currencyInclude],
      order: [
        ["display_order", "ASC"],
        ["name", "ASC"],
      ],
    });
    const plainAccounts = (allAccounts || []).map(attachCreditCardMetrics);

    let scopedAccounts = [];
    let resolvedCurrency = null;
    const currencyCandidateAccounts =
      scope === "portfolio"
        ? plainAccounts.filter((acc) => {
            if ((!include_inactive || net_worth_only) && acc.is_active === false) return false;
            if (net_worth_only && acc.include_in_net_worth === false) return false;
            return true;
          })
        : plainAccounts;
    let availableCurrencies = [
      ...new Set(currencyCandidateAccounts.map((a) => String(a.currency_code || "").toUpperCase()).filter(Boolean)),
    ];

    if (scope === "account") {
      const target = plainAccounts.find((a) => Number(a.account_id) === Number(account_id));
      if (!target) {
        throw new ApiError(404, "Account not found");
      }
      scopedAccounts = [target];
      resolvedCurrency = String(target.currency_code || "").toUpperCase();
      availableCurrencies = [resolvedCurrency];
    } else {
      resolvedCurrency = currency_code
        ? String(currency_code).trim().toUpperCase()
        : availableCurrencies[0] || null;

      if (resolvedCurrency) {
        scopedAccounts = plainAccounts.filter((acc) => {
          if (String(acc.currency_code || "").toUpperCase() !== resolvedCurrency) return false;
          if ((!include_inactive || net_worth_only) && acc.is_active === false) return false;
          if (net_worth_only && acc.include_in_net_worth === false) return false;
          return true;
        });
      }
    }

    if (!resolvedCurrency || scopedAccounts.length === 0) {
      return {
        scope,
        account_id: account_id ?? null,
        currency_code: resolvedCurrency,
        available_currencies: availableCurrencies,
        multi_currency_scope_active: availableCurrencies.length > 1,
        range,
        as_of_date: effectiveAsOf,
        history_status: "empty_accounts",
        is_reconciled_to_current_balance: true,
        drift_minor: 0,
        points: [],
        summary: {
          start_balance_minor: 0,
          end_balance_minor: 0,
          net_change_minor: 0,
          high_balance_minor: 0,
          low_balance_minor: 0,
        },
      };
    }

    const scopedIds = scopedAccounts.map((a) => Number(a.account_id));
    const txs = await Transaction.findAll({
      where: {
        user_id: userId,
        account_id: { [Op.in]: scopedIds },
      },
      attributes: [
        "transaction_id",
        "account_id",
        "type",
        "amount_minor",
        "timestamp",
        "accounting_date",
        "metadata",
        "deleted_at",
      ],
      order: [
        ["timestamp", "ASC"],
        ["transaction_id", "ASC"],
      ],
      raw: true,
    });

    const activeTxs = (txs || []).filter((tx) => !tx?.deleted_at);
    const txsByAccountId = new Map();
    for (const tx of activeTxs) {
      const aid = Number(tx.account_id);
      if (!txsByAccountId.has(aid)) txsByAccountId.set(aid, []);
      txsByAccountId.get(aid).push(tx);
    }

    let totalStoredBalanceMinor = 0;
    let totalComputedAsOfMinor = 0;
    const openingTotalMinor = scopedAccounts.reduce((sum, acc) => sum + (Number(acc.opening_balance_minor) || 0), 0);

    for (const acc of scopedAccounts) {
      totalStoredBalanceMinor += Number(acc.balance_minor) || 0;
      totalComputedAsOfMinor += computeBalanceFromTransactions(
        acc.opening_balance_minor,
        txsByAccountId.get(Number(acc.account_id)) || []
      );
    }

    const driftMinor = totalStoredBalanceMinor - totalComputedAsOfMinor;
    const isReconciled = driftMinor === 0;

    // Group net daily deltas strictly by movement date (`timestamp`).
    const accountTypeById = new Map(
      scopedAccounts.map((a) => [Number(a.account_id), String(a.type || "").toLowerCase()])
    );
    const dailyDeltas = new Map();
    let earliestMovementDate = null;

    for (const tx of activeTxs) {
      const moveDate = resolveMovementDateKey(tx);
      if (!moveDate) continue;
      if (!earliestMovementDate || moveDate < earliestMovementDate) {
        earliestMovementDate = moveDate;
      }
      if (!dailyDeltas.has(moveDate)) {
        dailyDeltas.set(moveDate, { total: 0, assets: 0, creditCard: 0, txCount: 0 });
      }
      const bucket = dailyDeltas.get(moveDate);
      const delta = getBalanceDeltaFromTransaction(tx);
      bucket.total += delta;
      bucket.txCount += 1;
      if (accountTypeById.get(Number(tx.account_id)) === "credit_card") {
        bucket.creditCard += delta;
      } else {
        bucket.assets += delta;
      }
    }

    let rangeStartDate = shiftRangeStartDate(effectiveAsOf, range);
    if (!rangeStartDate) {
      rangeStartDate = earliestMovementDate || addDaysUtc(effectiveAsOf, -30);
    }
    if (rangeStartDate > effectiveAsOf) {
      rangeStartDate = effectiveAsOf;
    }

    const assetsOpeningMinor = scopedAccounts
      .filter((a) => String(a.type || "").toLowerCase() !== "credit_card")
      .reduce((sum, a) => sum + (Number(a.opening_balance_minor) || 0), 0);
    const cardsOpeningMinor = scopedAccounts
      .filter((a) => String(a.type || "").toLowerCase() === "credit_card")
      .reduce((sum, a) => sum + (Number(a.opening_balance_minor) || 0), 0);

    let runningTotal = openingTotalMinor;
    let runningAssets = assetsOpeningMinor;
    let runningCreditCards = cardsOpeningMinor;

    const sortedDates = Array.from(dailyDeltas.keys()).sort();
    for (const dateKey of sortedDates) {
      if (dateKey >= rangeStartDate) break;
      const d = dailyDeltas.get(dateKey);
      runningTotal += d.total;
      runningAssets += d.assets;
      runningCreditCards += d.creditCard;
    }

    // Build chronological EOD daily array across [rangeStartDate .. effectiveAsOf].
    const rawDailyPoints = [];
    let cursorDate = rangeStartDate;
    let safetyDays = 0;
    const MAX_DAILY_ITERATIONS = 3660;
    while (cursorDate <= effectiveAsOf && safetyDays < MAX_DAILY_ITERATIONS) {
      const dayEntry = dailyDeltas.get(cursorDate);
      const dayDelta = dayEntry?.total || 0;
      runningTotal += dayDelta;
      runningAssets += dayEntry?.assets || 0;
      runningCreditCards += dayEntry?.creditCard || 0;

      rawDailyPoints.push({
        date: cursorDate,
        balance_minor: runningTotal,
        assets_balance_minor: runningAssets,
        credit_card_debt_minor: Math.max(0, -runningCreditCards),
        daily_delta_minor: dayDelta,
        tx_count: dayEntry?.txCount || 0,
      });
      cursorDate = addDaysUtc(cursorDate, 1);
      safetyDays += 1;
    }

    // Downsample evenly only when window spans > 95 days while retaining start, tx-active spikes, and exact end point.
    let points = rawDailyPoints;
    if (rawDailyPoints.length > 95) {
      const step = Math.ceil(rawDailyPoints.length / 80);
      points = rawDailyPoints.filter(
        (pt, idx) => idx === 0 || idx === rawDailyPoints.length - 1 || pt.tx_count > 0 || idx % step === 0
      );
      if (points.length > 140) {
        const secondStep = Math.ceil(points.length / 100);
        points = points.filter((_pt, idx) => idx === 0 || idx === points.length - 1 || idx % secondStep === 0);
      }
    }

    const startBalanceMinor = points[0]?.balance_minor ?? runningTotal;
    const endBalanceMinor = points[points.length - 1]?.balance_minor ?? runningTotal;
    const highBalanceMinor = points.reduce(
      (max, pt) => (pt.balance_minor > max ? pt.balance_minor : max),
      startBalanceMinor
    );
    const lowBalanceMinor = points.reduce(
      (min, pt) => (pt.balance_minor < min ? pt.balance_minor : min),
      startBalanceMinor
    );

    const historyStatus = !isReconciled
      ? "partial_drift"
      : activeTxs.length === 0
        ? "flat_opening_only"
        : "ok";

    return {
      scope,
      account_id: scope === "account" ? scopedAccounts[0].account_id : null,
      account_name: scope === "account" ? scopedAccounts[0].name : null,
      account_type: scope === "account" ? scopedAccounts[0].type : null,
      currency_code: resolvedCurrency,
      available_currencies: availableCurrencies,
      multi_currency_scope_active: availableCurrencies.length > 1,
      range,
      include_inactive,
      range_start_date: rangeStartDate,
      as_of_date: effectiveAsOf,
      history_status: historyStatus,
      is_reconciled_to_current_balance: isReconciled,
      drift_minor: driftMinor,
      points,
      summary: {
        start_balance_minor: startBalanceMinor,
        end_balance_minor: endBalanceMinor,
        net_change_minor: endBalanceMinor - startBalanceMinor,
        high_balance_minor: highBalanceMinor,
        low_balance_minor: lowBalanceMinor,
      },
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw handleServerError(err, "Error reconstructing account balance history", 500);
  }
}
