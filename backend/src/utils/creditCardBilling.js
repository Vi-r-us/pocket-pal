import { getBalanceDeltaFromTransaction, normalizeTransactionType } from "./accountBalance.js";
import { isRefundTransaction, isRepaymentInflow } from "./creditCardTransaction.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Convert Date or ISO string to canonical UTC YYYY-MM-DD date string.
 * @param {string|Date|null|undefined} raw
 * @returns {string|null}
 */
export function toUtcDateOnly(raw) {
  if (!raw) return null;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
  }
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Resolve actual movement calendar date (YYYY-MM-DD UTC) from `timestamp`.
 * Used for balance history reconstruction, cash movements, and card cycle posting
 * (amortized purchases move the full balance on timestamp regardless of future accounting_date).
 */
export function resolveMovementDateKey(tx) {
  return toUtcDateOnly(tx?.timestamp) || toUtcDateOnly(tx?.accounting_date);
}

/**
 * Resolve reporting / budget-attributed date (YYYY-MM-DD UTC), matching Budgets (`COALESCE(accounting_date, DATE(timestamp))`).
 */
export function resolveAttributedDateKey(tx) {
  return toUtcDateOnly(tx?.accounting_date) || toUtcDateOnly(tx?.timestamp);
}

/**
 * Compute whole signed day difference (targetDate - referenceDate) using strict UTC midnight parsing.
 */
export function diffDateOnlyDays(targetDateOnly, referenceDateOnly) {
  const target = toUtcDateOnly(targetDateOnly);
  const ref = toUtcDateOnly(referenceDateOnly);
  if (!target || !ref) return 0;

  const [ty, tm, td] = target.split("-").map(Number);
  const [ry, rm, rd] = ref.split("-").map(Number);
  const targetMs = Date.UTC(ty, tm - 1, td);
  const refMs = Date.UTC(ry, rm - 1, rd);
  return Math.round((targetMs - refMs) / DAY_MS);
}

/**
 * Aggregate PocketPal card purchases minus refunds within [periodStart, periodEnd] by movement date.
 */
export function computeCycleLedgerSummary(cardTransactions, periodStart, periodEnd, priorOpenRemainingMinor = 0) {
  const startKey = toUtcDateOnly(periodStart);
  const endKey = toUtcDateOnly(periodEnd);

  let purchasesMinor = 0;
  let refundsMinor = 0;
  let repaymentsInCycleMinor = 0;
  let txCount = 0;

  for (const tx of cardTransactions || []) {
    if (tx?.deleted_at) continue;
    const dateKey = resolveMovementDateKey(tx);
    if (!dateKey || !startKey || !endKey) continue;
    if (dateKey < startKey || dateKey > endKey) continue;

    const normalizedType = normalizeTransactionType(tx.type);
    const amountMinor = Number(tx.amount_minor) || 0;

    if (normalizedType === "expense") {
      purchasesMinor += amountMinor;
      txCount += 1;
    } else if (isRefundTransaction(tx)) {
      refundsMinor += amountMinor;
      txCount += 1;
    } else if (isRepaymentInflow(tx)) {
      repaymentsInCycleMinor += amountMinor;
    }
  }

  const netMinor = purchasesMinor - refundsMinor;
  return {
    purchases_minor: purchasesMinor,
    refunds_minor: refundsMinor,
    repayments_in_cycle_minor: repaymentsInCycleMinor,
    ledger_cycle_net_minor: netMinor,
    tx_count: txCount,
    prior_open_remaining_minor: priorOpenRemainingMinor,
  };
}

/**
 * Evaluate transparent discrepancy metadata without suppressing valid issuer statement totals.
 */
export function analyzeStatementDiscrepancy({
  billedAmountMinor,
  ledgerCycleNetMinor,
  priorOpenRemainingMinor = 0,
  txCount = 0,
}) {
  const billed = Number(billedAmountMinor) || 0;
  const ledgerNet = Number(ledgerCycleNetMinor) || 0;
  const discrepancyMinor = billed - ledgerNet;

  if (discrepancyMinor === 0) {
    return {
      discrepancy_minor: 0,
      reconciliation_status: "reconciled",
      discrepancy_direction: "matched",
      discrepancy_reasons: [],
      discrepancy_explanation: "Issuer statement matches PocketPal recorded cycle activity.",
    };
  }

  const reasons = [];
  if (priorOpenRemainingMinor > 0 && discrepancyMinor === priorOpenRemainingMinor) {
    reasons.push("prior_carried_forward_balance");
  }
  if (discrepancyMinor > 0) {
    if (txCount === 0) {
      reasons.push("incomplete_ledger_history");
    }
    reasons.push("unrecorded_charges_fees_or_interest");
    reasons.push("posting_date_cutoff_shift");
  } else {
    reasons.push("unrecorded_refunds_or_statement_credits");
    reasons.push("posting_date_cutoff_shift");
  }

  const explanation =
    reasons.includes("prior_carried_forward_balance")
      ? "Statement total includes an unpaid carried-forward balance from an earlier recorded statement alongside this cycle's PocketPal purchases."
      : discrepancyMinor > 0
        ? "Issuer billed amount is higher than PocketPal's recorded cycle net activity. This can occur due to fees, interest, posting-date cutoffs, carried-forward debt, or incomplete transaction history."
        : "Issuer billed amount is lower than PocketPal's recorded cycle net activity. This can occur due to unrecorded merchant credits, cashback/statement credits, or transactions settling in the next cycle.";

  return {
    discrepancy_minor: discrepancyMinor,
    reconciliation_status: "mismatch",
    discrepancy_direction: discrepancyMinor > 0 ? "statement_higher" : "statement_lower",
    discrepancy_reasons: Array.from(new Set(reasons)),
    discrepancy_explanation: explanation,
  };
}

/**
 * Derive authoritative lifecycle status for a statement row.
 */
export function resolveStatementStatus({
  billedAmountMinor,
  paidAmountMinor,
  dueDate,
  asOfDate = toUtcDateOnly(new Date()),
}) {
  const billed = Number(billedAmountMinor) || 0;
  const paid = Number(paidAmountMinor) || 0;
  const remaining = Math.max(0, billed - paid);
  const overAllocated = Math.max(0, paid - billed);

  if (overAllocated > 0) return "over_allocated_review";
  if (remaining === 0) return "paid";
  const normalizedDue = toUtcDateOnly(dueDate);
  const normalizedAsOf = toUtcDateOnly(asOfDate) || toUtcDateOnly(new Date());
  if (normalizedDue && normalizedAsOf && normalizedAsOf > normalizedDue) {
    return "overdue";
  }
  if (paid > 0) return "partial";
  return "unpaid";
}

/**
 * Enrich raw statement records with derived paid/remaining/minimum/overdue/reconciliation properties.
 */
export function enrichStatementRecord(
  rawStatement,
  allocationsForStatement = [],
  cardTransactions = [],
  { asOfDate = toUtcDateOnly(new Date()), priorOpenRemainingMinor = 0 } = {}
) {
  const plain =
    typeof rawStatement?.get === "function" ? rawStatement.get({ plain: true }) : { ...rawStatement };

  const billedMinor = Number(plain.billed_amount_minor) || 0;
  const minimumDueMinor = plain.minimum_due_minor != null ? Number(plain.minimum_due_minor) : null;
  const paidMinor = (allocationsForStatement || []).reduce(
    (sum, alloc) => sum + (Number(alloc.allocated_amount_minor) || 0),
    0
  );

  const remainingMinor = Math.max(0, billedMinor - paidMinor);
  const overAllocatedMinor = Math.max(0, paidMinor - billedMinor);
  const minimumRemainingMinor =
    minimumDueMinor != null ? Math.max(0, minimumDueMinor - paidMinor) : null;
  const minimumSatisfied =
    minimumDueMinor != null ? minimumRemainingMinor === 0 || remainingMinor === 0 : null;

  const status = resolveStatementStatus({
    billedAmountMinor: billedMinor,
    paidAmountMinor: paidMinor,
    dueDate: plain.due_date,
    asOfDate,
  });

  const daysUntilDue = diffDateOnlyDays(plain.due_date, asOfDate);
  const isPaid = status === "paid";
  const isOverdue = status === "overdue";
  const isDueToday = !isPaid && remainingMinor > 0 && daysUntilDue === 0;
  const isDueSoon = !isPaid && remainingMinor > 0 && daysUntilDue > 0 && daysUntilDue <= 7;

  const cycleSummary = computeCycleLedgerSummary(
    cardTransactions,
    plain.period_start,
    plain.period_end,
    priorOpenRemainingMinor
  );

  const discrepancyAnalysis = analyzeStatementDiscrepancy({
    billedAmountMinor: billedMinor,
    ledgerCycleNetMinor: cycleSummary.ledger_cycle_net_minor,
    priorOpenRemainingMinor,
    txCount: cycleSummary.tx_count,
  });

  return {
    ...plain,
    billed_amount_minor: billedMinor,
    minimum_due_minor: minimumDueMinor,
    paid_amount_minor: paidMinor,
    remaining_amount_minor: remainingMinor,
    over_allocated_minor: overAllocatedMinor,
    minimum_due_remaining_minor: minimumRemainingMinor,
    minimum_satisfied: minimumSatisfied,
    status,
    days_until_due: daysUntilDue,
    is_paid: isPaid,
    is_overdue: isOverdue,
    is_due_today: isDueToday,
    is_due_soon: isDueSoon,
    ledger_cycle_purchases_minor: cycleSummary.purchases_minor,
    ledger_cycle_refunds_minor: cycleSummary.refunds_minor,
    ledger_cycle_net_minor: cycleSummary.ledger_cycle_net_minor,
    ledger_cycle_tx_count: cycleSummary.tx_count,
    discrepancy_minor: discrepancyAnalysis.discrepancy_minor,
    reconciliation_status: discrepancyAnalysis.reconciliation_status,
    discrepancy_direction: discrepancyAnalysis.discrepancy_direction,
    discrepancy_reasons: discrepancyAnalysis.discrepancy_reasons,
    discrepancy_explanation: discrepancyAnalysis.discrepancy_explanation,
    allocation_count: (allocationsForStatement || []).length,
  };
}

/**
 * Pick the most urgent open statement (overdue oldest due_date first, then upcoming due_date ASC).
 */
export function selectUrgentStatement(enrichedStatements = []) {
  const open = enrichedStatements.filter((stmt) => stmt.remaining_amount_minor > 0);
  if (open.length === 0) return null;

  return [...open].sort((a, b) => {
    const aOverdue = a.status === "overdue" ? 0 : 1;
    const bOverdue = b.status === "overdue" ? 0 : 1;
    if (aOverdue !== bOverdue) return aOverdue - bOverdue;
    const dueCmp = String(a.due_date).localeCompare(String(b.due_date));
    if (dueCmp !== 0) return dueCmp;
    return Number(a.statement_id) - Number(b.statement_id);
  })[0];
}

/**
 * Derive authoritative billing summary for a credit card without inflating carried-forward debt.
 */
export function computeCardBillingSummary({
  card,
  enrichedStatements = [],
  cardTransactions = [],
  asOfDate = toUtcDateOnly(new Date()),
}) {
  const balanceMinor = Number(card?.balance_minor) || 0;
  const outstandingDebtMinor = Math.max(0, -balanceMinor);
  const overpaymentCreditMinor = Math.max(0, balanceMinor);

  const byRecency = [...enrichedStatements].sort((a, b) => {
    const endCmp = String(b.period_end).localeCompare(String(a.period_end));
    if (endCmp !== 0) return endCmp;
    const stmtCmp = String(b.statement_date).localeCompare(String(a.statement_date));
    if (stmtCmp !== 0) return stmtCmp;
    return Number(b.statement_id) - Number(a.statement_id);
  });

  const latestStatement = byRecency[0] || null;

  const byDueAsc = [...enrichedStatements]
    .filter((stmt) => stmt.remaining_amount_minor > 0)
    .sort((a, b) => {
      const dueCmp = String(a.due_date).localeCompare(String(b.due_date));
      if (dueCmp !== 0) return dueCmp;
      const stmtCmp = String(a.statement_date).localeCompare(String(b.statement_date));
      if (stmtCmp !== 0) return stmtCmp;
      return Number(a.statement_id) - Number(b.statement_id);
    });

  const rawOpenStatementsRemainingMinor = byDueAsc.reduce(
    (sum, stmt) => sum + (Number(stmt.remaining_amount_minor) || 0),
    0
  );

  // Prevent counting carried-forward billed sums beyond authoritative ledger card debt when statements overlap debt.
  const billedDebtWithinLedgerMinor = Math.min(outstandingDebtMinor, rawOpenStatementsRemainingMinor);
  const totalMinimumDueRemainingMinor = byDueAsc.reduce(
    (sum, stmt) => sum + (Number(stmt.minimum_due_remaining_minor) || 0),
    0
  );

  const cutoffEndDate = latestStatement ? toUtcDateOnly(latestStatement.period_end) : null;
  let unbilledPurchasesMinor = 0;
  let unbilledRefundsMinor = 0;

  for (const tx of cardTransactions || []) {
    if (tx?.deleted_at) continue;
    const dateKey = resolveMovementDateKey(tx);
    if (!dateKey) continue;
    if (cutoffEndDate && dateKey <= cutoffEndDate) continue;

    const normalizedType = normalizeTransactionType(tx.type);
    const amountMinor = Number(tx.amount_minor) || 0;
    if (normalizedType === "expense") {
      unbilledPurchasesMinor += amountMinor;
    } else if (isRefundTransaction(tx)) {
      unbilledRefundsMinor += amountMinor;
    }
  }

  const unbilledRawNetMinor = unbilledPurchasesMinor - unbilledRefundsMinor;
  const unbilledActivityMinor = Math.max(0, unbilledRawNetMinor);
  const unbilledRefundCreditMinor = Math.max(0, -unbilledRawNetMinor);

  const urgentStatement = selectUrgentStatement(byDueAsc);
  const discrepancyGapMinor = outstandingDebtMinor - rawOpenStatementsRemainingMinor - unbilledRawNetMinor;

  const hasOverdue = byDueAsc.some((stmt) => stmt.status === "overdue");
  const hasPartial = byDueAsc.some((stmt) => stmt.status === "partial");
  const hasMismatch = enrichedStatements.some((stmt) => stmt.reconciliation_status === "mismatch");

  return {
    as_of_date: asOfDate,
    statement_count: enrichedStatements.length,
    open_statements_count: byDueAsc.length,
    outstanding_debt_minor: outstandingDebtMinor,
    overpayment_credit_minor: overpaymentCreditMinor,
    raw_open_statements_remaining_minor: rawOpenStatementsRemainingMinor,
    total_unpaid_billed_minor: rawOpenStatementsRemainingMinor,
    effective_billed_debt_minor: billedDebtWithinLedgerMinor,
    total_minimum_due_remaining_minor: totalMinimumDueRemainingMinor,
    unbilled_purchases_minor: unbilledPurchasesMinor,
    unbilled_refunds_minor: unbilledRefundsMinor,
    unbilled_raw_net_minor: unbilledRawNetMinor,
    unbilled_activity_minor: unbilledActivityMinor,
    unbilled_refund_credit_minor: unbilledRefundCreditMinor,
    discrepancy_or_unassigned_debt_minor: discrepancyGapMinor,
    has_overdue_statement: hasOverdue,
    has_partial_statement: hasPartial,
    has_statement_discrepancy: hasMismatch,
    latest_statement: latestStatement,
    upcoming_due: urgentStatement,
    unpaid_statements: byDueAsc,
  };
}

/**
 * Build deterministic factual insights (no AI, no predictive APR guessing).
 */
export function buildBillingInsightsForOverview({
  currencyCode,
  openStatements = [],
  allStatements = [],
  liquidFundingBalanceMinor = 0,
  totalUnpaidBilledMinor = 0,
}) {
  const insights = [];

  const overdue = openStatements.filter((stmt) => stmt.status === "overdue");
  if (overdue.length > 0) {
    const overdueTotal = overdue.reduce((s, x) => s + x.remaining_amount_minor, 0);
    insights.push({
      id: "overdue_statement",
      severity: "danger",
      currency_code: currencyCode,
      account_id: overdue[0].account_id,
      statement_id: overdue[0].statement_id,
      amount_minor: overdueTotal,
      title: `${overdue.length} overdue credit-card statement${overdue.length > 1 ? "s" : ""}`,
      detail: `${overdue[0].account_name || "Credit card"} has ${overdue.length === 1 ? "a statement" : `${overdue.length} statements`} past the due date (${overdue[0].due_date}).`,
    });
  } else {
    const dueSoon = openStatements.filter((stmt) => stmt.is_due_today || stmt.is_due_soon);
    if (dueSoon.length > 0) {
      const nextDue = dueSoon[0];
      insights.push({
        id: "upcoming_due_soon",
        severity: "warning",
        currency_code: currencyCode,
        account_id: nextDue.account_id,
        statement_id: nextDue.statement_id,
        amount_minor: nextDue.remaining_amount_minor,
        title: nextDue.is_due_today
          ? `${nextDue.account_name || "Card"} statement due today`
          : `${nextDue.account_name || "Card"} statement due in ${nextDue.days_until_due} day${nextDue.days_until_due === 1 ? "" : "s"}`,
        detail:
          nextDue.minimum_due_remaining_minor != null && nextDue.minimum_due_remaining_minor === 0
            ? "Minimum due is already satisfied; remaining statement balance is open."
            : `Statement due date is ${nextDue.due_date}.`,
      });
    }
  }

  const mismatched = allStatements.filter((stmt) => stmt.reconciliation_status === "mismatch");
  if (mismatched.length > 0) {
    const latestMismatch = mismatched[0];
    insights.push({
      id: "statement_discrepancy",
      severity: "info",
      currency_code: currencyCode,
      account_id: latestMismatch.account_id,
      statement_id: latestMismatch.statement_id,
      amount_minor: latestMismatch.discrepancy_minor,
      title: "Statement differs from PocketPal cycle ledger",
      detail:
        latestMismatch.discrepancy_explanation ||
        "Issuer billed amount differs from recorded purchases and refunds for that cycle.",
    });
  }

  if (totalUnpaidBilledMinor > 0 && liquidFundingBalanceMinor < totalUnpaidBilledMinor) {
    insights.push({
      id: "commitment_coverage_gap",
      severity: "warning",
      currency_code: currencyCode,
      account_id: null,
      statement_id: null,
      amount_minor: totalUnpaidBilledMinor - liquidFundingBalanceMinor,
      title: "Unpaid statements exceed active bank & savings cash",
      detail: `Active ${currencyCode} bank and savings balances cover part of recorded unpaid statement dues.`,
    });
  }

  return insights;
}

/**
 * Pure simulation of oldest-due-first or single-statement allocation plan (shared by write path and preview helpers).
 */
export function computeAllocationPlan({
  amountMinor,
  openStatements = [],
  allocationMode = "auto_oldest",
  targetStatementId = null,
}) {
  const totalRepayment = Number(amountMinor) || 0;
  if (totalRepayment <= 0 || allocationMode === "unallocated") {
    return {
      allocations: [],
      allocated_total_minor: 0,
      unallocated_minor: Math.max(0, totalRepayment),
    };
  }

  const sortedOpen = [...openStatements]
    .filter((stmt) => (Number(stmt.remaining_amount_minor) || 0) > 0)
    .sort((a, b) => {
      const dueCmp = String(a.due_date).localeCompare(String(b.due_date));
      if (dueCmp !== 0) return dueCmp;
      const stmtCmp = String(a.statement_date).localeCompare(String(b.statement_date));
      if (stmtCmp !== 0) return stmtCmp;
      return Number(a.statement_id) - Number(b.statement_id);
    });

  let queue = sortedOpen;
  if (allocationMode === "statement" && targetStatementId != null) {
    const target = sortedOpen.find((s) => Number(s.statement_id) === Number(targetStatementId));
    if (target) {
      queue = [target, ...sortedOpen.filter((s) => Number(s.statement_id) !== Number(targetStatementId))];
    }
  }

  let remainingCash = totalRepayment;
  const allocations = [];

  for (const stmt of queue) {
    if (remainingCash <= 0) break;
    const stmtRemaining = Number(stmt.remaining_amount_minor) || 0;
    if (stmtRemaining <= 0) continue;

    const slice = Math.min(remainingCash, stmtRemaining);
    allocations.push({
      statement_id: Number(stmt.statement_id),
      period_start: stmt.period_start,
      period_end: stmt.period_end,
      due_date: stmt.due_date,
      allocated_amount_minor: slice,
      remaining_before_minor: stmtRemaining,
      remaining_after_minor: stmtRemaining - slice,
      allocation_source: allocationMode === "statement" ? "statement" : "auto_oldest",
    });
    remainingCash -= slice;
  }

  const allocatedTotal = allocations.reduce((sum, item) => sum + item.allocated_amount_minor, 0);
  return {
    allocations,
    allocated_total_minor: allocatedTotal,
    unallocated_minor: remainingCash,
  };
}

/**
 * Recompute an account's running delta sum from opening balance up to inclusive `asOfDate`.
 */
export function sumAccountLedgerDeltasUpTo(openingBalanceMinor, transactions = [], inclusiveEndDateOnly = null) {
  let balance = Number(openingBalanceMinor) || 0;
  for (const tx of transactions || []) {
    if (tx?.deleted_at) continue;
    if (inclusiveEndDateOnly) {
      const dateKey = resolveMovementDateKey(tx);
      if (!dateKey || dateKey > inclusiveEndDateOnly) continue;
    }
    balance += getBalanceDeltaFromTransaction(tx);
  }
  return balance;
}
