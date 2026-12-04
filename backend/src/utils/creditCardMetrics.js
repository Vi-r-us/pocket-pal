/**
 * Canonical credit-card balance metrics derived from signed `balance_minor` and optional `credit_limit_minor`.
 * Authoritative sign convention:
 * - `0`: no debt
 * - `< 0`: outstanding debt = Math.max(0, -balance_minor)
 * - `> 0`: overpayment / credit balance = Math.max(0, balance_minor)
 */
export function deriveCreditCardMetrics(account) {
  if (!account || String(account.type || "").toLowerCase() !== "credit_card") {
    return null;
  }

  const rawBalance = Number(account.balance_minor);
  const balanceMinor = Number.isFinite(rawBalance) ? rawBalance : 0;
  const outstandingDebtMinor = Math.max(0, -balanceMinor);
  const overpaymentCreditMinor = Math.max(0, balanceMinor);

  const hasRawLimit = account.credit_limit_minor !== null && account.credit_limit_minor !== undefined;
  const parsedLimit = hasRawLimit ? Number(account.credit_limit_minor) : null;
  const hasConfiguredLimit = parsedLimit !== null && Number.isFinite(parsedLimit) && parsedLimit > 0;
  const creditLimitMinor = hasRawLimit && parsedLimit !== null && Number.isFinite(parsedLimit) ? parsedLimit : null;

  const availableCreditMinor = hasConfiguredLimit ? Math.max(0, parsedLimit + balanceMinor) : null;
  const utilizationPct = hasConfiguredLimit
    ? Number(Math.max(0, (outstandingDebtMinor / parsedLimit) * 100).toFixed(2))
    : null;
  const isOverLimit = hasConfiguredLimit ? outstandingDebtMinor > parsedLimit : false;

  return {
    outstanding_debt_minor: outstandingDebtMinor,
    overpayment_credit_minor: overpaymentCreditMinor,
    credit_limit_minor: creditLimitMinor,
    available_credit_minor: availableCreditMinor,
    utilization_pct: utilizationPct,
    is_over_limit: isOverLimit,
  };
}

export function attachCreditCardMetrics(account) {
  if (!account) return account;
  const plain = typeof account.get === "function" ? account.get({ plain: true }) : { ...account };
  const metrics = deriveCreditCardMetrics(plain);
  if (!metrics) return plain;
  return {
    ...plain,
    ...metrics,
  };
}
