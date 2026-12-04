import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { Op } from "sequelize";
import { sequelize } from "../src/db/sequelize.js";
import {
  Account,
  Budget,
  BudgetPeriod,
  Category,
  CreditCardStatement,
  CreditCardStatementAllocation,
  Currency,
  FXRate,
  IdempotencyKey,
  Log,
  Transaction,
  User,
} from "../src/models/index.js";
import { fetchCreditCardSummary, reconcileAccountBalance } from "../src/services/account.service.js";
import { getBudgetSummary } from "../src/services/budget.service.js";
import { createCardRefund, createCardRepayment } from "../src/services/creditCard.service.js";
import {
  bulkDeleteTransactions,
  bulkUpdateTransactionCategory,
  createTransaction,
  deleteTransaction,
  fetchTransactionSummary,
  previewBulkTransactions,
  updateTransaction,
} from "../src/services/transaction.service.js";
import { deriveCreditCardMetrics } from "../src/utils/creditCardMetrics.js";
import { serializeTransactionsToCsv } from "../src/utils/transactionCsv.js";
import {
  validateCreateCardRefund,
  validateCreateRepayment,
} from "../src/validators/account.validation.js";
import {
  validateCreateTransaction,
  validateFetchTransactions,
} from "../src/validators/transaction.validation.js";

/**
 * Stateful in-memory ledger simulator enforcing Sequelize transaction atomicity,
 * ascending row lock serialization, paranoid soft deletes, and unique idempotency constraints.
 */
function createStatefulLedgerHarness({ accounts = [], categories = [], fxRates = [] } = {}) {
  let nextTxId = 1000;
  let nextIdemId = 1;
  let injectAfterTxCount = null;

  const accountStore = accounts.map((acc) => ({
    is_active: true,
    opening_balance_minor: acc.balance_minor ?? 0,
    ...acc,
  }));
  const txStore = [];
  const idemStore = [];
  const lockLog = [];
  let lockChain = Promise.resolve();

  function cloneAccountRow(acc) {
    return {
      ...acc,
      get({ plain } = {}) {
        return plain ? { ...acc } : { ...acc };
      },
      async increment(field, { by, transaction }) {
        if (transaction?.__rollbackState) {
          transaction.__touchedAccounts.add(acc.account_id);
        }
        acc[field] = Number(acc[field]) + Number(by);
      },
      async reload() {
        return this;
      },
      async update(payload) {
        Object.assign(acc, payload);
      },
    };
  }

  function wrapTxRow(row, currentDbTx) {
    return {
      ...row,
      get({ plain } = {}) {
        return plain ? { ...row } : { ...row };
      },
      async update(fields) {
        Object.assign(row, fields);
      },
      async destroy() {
        row.deleted_at = new Date().toISOString();
        if (currentDbTx?.__deletedRows) {
          currentDbTx.__deletedRows.push(row);
        }
      },
    };
  }

  function matchesCondition(row, cond) {
    if (!cond || typeof cond !== "object") return true;
    for (const key of Object.keys(cond)) {
      if (key === "deleted_at") continue;
      const val = cond[key];
      if (key === "metadata" && val?.[Op.contains]) {
        const subset = val[Op.contains];
        for (const mk of Object.keys(subset)) {
          if (typeof subset[mk] === "object" && subset[mk] !== null) {
            for (const nestedKey of Object.keys(subset[mk])) {
              if (row.metadata?.[mk]?.[nestedKey] !== subset[mk][nestedKey]) return false;
            }
          } else if (row.metadata?.[mk] !== subset[mk]) {
            return false;
          }
        }
        continue;
      }
      if (val && typeof val === "object" && val[Op.in]) {
        if (!val[Op.in].map(String).includes(String(row[key]))) return false;
      } else if (val && typeof val === "object" && val[Op.ne] !== undefined) {
        if (String(row[key]) === String(val[Op.ne])) return false;
      } else if (String(row[key]) !== String(val)) {
        return false;
      }
    }
    if (cond[Op.or]) {
      return cond[Op.or].some((sub) => matchesCondition(row, sub));
    }
    if (cond[Op.and]) {
      const effectiveTime = new Date(row.accounting_date || row.timestamp).getTime();
      for (const item of cond[Op.and]) {
        const logic = item?.logic;
        if (logic?.[Op.gte] && effectiveTime < new Date(logic[Op.gte]).getTime()) return false;
        if (logic?.[Op.lte] && effectiveTime > new Date(logic[Op.lte]).getTime()) return false;
        if (logic?.[Op.between]) {
          const [start, end] = logic[Op.between];
          if (effectiveTime < new Date(start).getTime() || effectiveTime > new Date(end).getTime()) return false;
        }
      }
      return true;
    }
    return true;
  }

  mock.method(sequelize, "transaction", async (cb) => {
    let release;
    const prev = lockChain;
    lockChain = new Promise((resolve) => {
      release = resolve;
    });
    await prev;

    const accountSnapshot = accountStore.map((a) => ({ ...a }));
    const txSnapshotLength = txStore.length;
    const txDeletedSnapshot = txStore.map((t) => t.deleted_at ?? null);
    const txValuesSnapshot = txStore.map((t) => ({ ...t }));
    const idemSnapshotLength = idemStore.length;
    const idemValuesSnapshot = idemStore.map((i) => ({ ...i }));

    const dbTx = {
      LOCK: { UPDATE: "UPDATE" },
      __touchedAccounts: new Set(),
      __deletedRows: [],
    };

    try {
      const res = await cb(dbTx);
      return res;
    } catch (err) {
      accountStore.splice(0, accountStore.length, ...accountSnapshot);
      txStore.splice(txSnapshotLength);
      for (let i = 0; i < txSnapshotLength; i += 1) {
        Object.assign(txStore[i], txValuesSnapshot[i], { deleted_at: txDeletedSnapshot[i] });
      }
      idemStore.splice(idemSnapshotLength);
      for (let i = 0; i < idemSnapshotLength; i += 1) {
        Object.assign(idemStore[i], idemValuesSnapshot[i]);
      }
      throw err;
    } finally {
      release();
    }
  });

  mock.method(Account, "findOne", async ({ where, lock } = {}) => {
    const found = accountStore.find((acc) => matchesCondition(acc, where));
    if (!found) return null;
    if (lock === "UPDATE") {
      lockLog.push(found.account_id);
    }
    return cloneAccountRow(found);
  });

  mock.method(Account, "findAll", async ({ where } = {}) => {
    return accountStore.filter((acc) => matchesCondition(acc, where)).map(cloneAccountRow);
  });

  mock.method(Category, "findOne", async ({ where } = {}) => {
    return (
      categories.find((cat) => {
        if (where.category_id !== undefined && Number(cat.category_id) !== Number(where.category_id)) {
          return false;
        }
        return true;
      }) || null
    );
  });

  mock.method(Category, "findAll", async ({ where } = {}) => {
    if (where?.category_id?.[Op.in]) {
      const ids = where.category_id[Op.in].map(Number);
      return categories.filter((cat) => ids.includes(Number(cat.category_id)));
    }
    return categories;
  });

  mock.method(User, "findByPk", async (userId) => ({ user_id: userId, base_currency: "INR" }));
  mock.method(Currency, "findByPk", async (code) => {
    const supported = {
      INR: { code: "INR", symbol: "₹", minor_unit: 2 },
      USD: { code: "USD", symbol: "$", minor_unit: 2 },
      JPY: { code: "JPY", symbol: "¥", minor_unit: 0 },
    };
    return supported[String(code || "").toUpperCase()] || null;
  });
  mock.method(FXRate, "findOne", async ({ where } = {}) => {
    const match = fxRates.find(
      (r) => r.from_currency === where?.from_currency && r.to_currency === where?.to_currency
    );
    return match || { fx_rate_id: 1, rate: 1 };
  });
  mock.method(Log, "create", async () => ({}));
  mock.method(BudgetPeriod, "findOne", async () => null);
  mock.method(CreditCardStatement, "findAll", async () => []);
  mock.method(CreditCardStatementAllocation, "findAll", async () => []);
  mock.method(CreditCardStatementAllocation, "destroy", async () => 0);

  mock.method(Transaction, "create", async (payload) => {
    if (injectAfterTxCount !== null && txStore.length >= injectAfterTxCount) {
      throw new Error("Injected failure on second-leg insert");
    }
    const row = {
      transaction_id: nextTxId++,
      deleted_at: null,
      ...payload,
    };
    txStore.push(row);
    return wrapTxRow(row);
  });

  mock.method(Transaction, "findOne", async ({ where } = {}) => {
    const found = txStore.find((row) => !row.deleted_at && matchesCondition(row, where));
    return found ? wrapTxRow(found) : null;
  });

  mock.method(Transaction, "findAll", async ({ where, raw } = {}) => {
    const rows = txStore.filter((row) => !row.deleted_at && matchesCondition(row, where));
    return raw ? rows.map((r) => ({ ...r })) : rows.map((r) => wrapTxRow(r));
  });

  mock.method(Transaction, "update", async (fields, { where } = {}) => {
    let count = 0;
    for (const row of txStore) {
      if (!row.deleted_at && matchesCondition(row, where)) {
        Object.assign(row, fields);
        count += 1;
      }
    }
    return [count];
  });

  mock.method(Transaction, "destroy", async ({ where } = {}) => {
    let count = 0;
    for (const row of txStore) {
      if (!row.deleted_at && matchesCondition(row, where)) {
        row.deleted_at = new Date().toISOString();
        count += 1;
      }
    }
    return count;
  });

  mock.method(IdempotencyKey, "findOne", async ({ where } = {}) => {
    return (
      idemStore.find(
        (k) =>
          Number(k.user_id) === Number(where.user_id) &&
          k.operation === where.operation &&
          k.idempotency_key === where.idempotency_key
      ) || null
    );
  });

  mock.method(IdempotencyKey, "create", async (payload) => {
    const duplicate = idemStore.find(
      (k) =>
        Number(k.user_id) === Number(payload.user_id) &&
        k.operation === payload.operation &&
        k.idempotency_key === payload.idempotency_key
    );
    if (duplicate) {
      const err = new Error("duplicate key value violates unique constraint");
      err.name = "SequelizeUniqueConstraintError";
      err.parent = { code: "23505" };
      throw err;
    }
    const row = {
      id: nextIdemId++,
      ...payload,
      async update(fields) {
        Object.assign(row, fields);
      },
    };
    idemStore.push(row);
    return row;
  });

  return {
    accountStore,
    txStore,
    idemStore,
    lockLog,
    setInjectFailureAfterCount(val) {
      injectAfterTxCount = val;
    },
    getAccount(id) {
      return accountStore.find((a) => a.account_id === id);
    },
  };
}

describe("Accounts v2 Phase 2 Credit Card Transactions & Repayment Engine", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("Scenario 1: derives signed debt, utilization %, overpayment credit balance, over-limit clamping, and null limit", () => {
    const inDebt = deriveCreditCardMetrics({
      type: "credit_card",
      balance_minor: -2000000,
      credit_limit_minor: 5000000,
    });
    assert.deepEqual(inDebt, {
      outstanding_debt_minor: 2000000,
      overpayment_credit_minor: 0,
      credit_limit_minor: 5000000,
      available_credit_minor: 3000000,
      utilization_pct: 40,
      is_over_limit: false,
    });

    const overpaid = deriveCreditCardMetrics({
      type: "credit_card",
      balance_minor: 250000,
      credit_limit_minor: 5000000,
    });
    assert.equal(overpaid.outstanding_debt_minor, 0);
    assert.equal(overpaid.overpayment_credit_minor, 250000);
    assert.equal(overpaid.available_credit_minor, 5250000);
    assert.equal(overpaid.utilization_pct, 0);

    const overLimit = deriveCreditCardMetrics({
      type: "credit_card",
      balance_minor: -6000000,
      credit_limit_minor: 5000000,
    });
    assert.equal(overLimit.available_credit_minor, 0);
    assert.equal(overLimit.utilization_pct, 120);
    assert.equal(overLimit.is_over_limit, true);

    const noLimit = deriveCreditCardMetrics({
      type: "credit_card",
      balance_minor: -150000,
      credit_limit_minor: null,
    });
    assert.equal(noLimit.available_credit_minor, null);
    assert.equal(noLimit.utilization_pct, null);
    assert.equal(deriveCreditCardMetrics({ type: "bank", balance_minor: 5000 }), null);
  });

  it("Mandatory E2E Nov-Dec Scenario: INR 50k bank + INR 0 card -> 20k purchase -> 5k repayment -> 3k purchase -> reversal -> reconciliation", async () => {
    const ledger = createStatefulLedgerHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "HDFC Savings", type: "bank", currency_code: "INR", balance_minor: 5000000 },
        {
          account_id: 25,
          user_id: 1,
          name: "HDFC Millennia",
          type: "credit_card",
          currency_code: "INR",
          balance_minor: 0,
          credit_limit_minor: 5000000,
        },
      ],
      categories: [
        { category_id: 101, name: "Groceries", type: "expense" },
        { category_id: 102, name: "Travel", type: "expense" },
      ],
    });

    // Step 1: November purchase ₹20,000 (2,000,000 paise)
    await createTransaction(1, {
      account_id: 25,
      category_id: 101,
      amount_minor: 2000000,
      type: "expense",
      description: "Nov Groceries",
      timestamp: "2026-11-28T10:00:00.000Z",
      accounting_date: "2026-11-28",
    });

    assert.equal(ledger.getAccount(10).balance_minor, 5000000);
    assert.equal(ledger.getAccount(25).balance_minor, -2000000);
    const step1Metrics = deriveCreditCardMetrics(ledger.getAccount(25));
    assert.equal(step1Metrics.outstanding_debt_minor, 2000000);
    assert.equal(step1Metrics.available_credit_minor, 3000000);
    assert.equal(step1Metrics.utilization_pct, 40);

    const novSummary1 = await fetchTransactionSummary(1, { date_from: "2026-11-01", date_to: "2026-11-30" });
    assert.equal(novSummary1.totals.expense_minor, 2000000);

    // Step 2: December partial repayment ₹5,000 (500,000 paise) from bank -> card
    const repayResult = await createCardRepayment(
      1,
      25,
      {
        source_account_id: 10,
        amount_minor: 500000,
        timestamp: "2026-12-02T09:00:00.000Z",
        accounting_date: "2026-12-02",
      },
      { idempotencyKey: "repay-dec-02" }
    );

    assert.equal(ledger.getAccount(10).balance_minor, 4500000);
    assert.equal(ledger.getAccount(25).balance_minor, -1500000);
    assert.equal(deriveCreditCardMetrics(ledger.getAccount(25)).outstanding_debt_minor, 1500000);
    assert.equal(repayResult.source_transaction.category_id, null);
    assert.equal(repayResult.card_transaction.category_id, null);
    assert.equal(repayResult.source_transaction.type, "transfer");

    // Verify December summary and budget treat repayment as ₹0 income / ₹0 expense / ₹0 savings
    const decSummaryBeforePurchase = await fetchTransactionSummary(1, {
      date_from: "2026-12-01",
      date_to: "2026-12-31",
    });
    assert.equal(decSummaryBeforePurchase.totals.expense_minor, 0);
    assert.equal(decSummaryBeforePurchase.totals.income_minor, 0);
    assert.equal(decSummaryBeforePurchase.totals.savings_minor, 0);

    // Step 3: December card expense ₹3,000 (300,000 paise)
    await createTransaction(1, {
      account_id: 25,
      category_id: 102,
      amount_minor: 300000,
      type: "expense",
      description: "Dec Cab",
      timestamp: "2026-12-05T11:00:00.000Z",
      accounting_date: "2026-12-05",
    });

    assert.equal(ledger.getAccount(10).balance_minor, 4500000);
    assert.equal(ledger.getAccount(25).balance_minor, -1800000);
    assert.equal(deriveCreditCardMetrics(ledger.getAccount(25)).outstanding_debt_minor, 1800000);
    assert.equal(deriveCreditCardMetrics(ledger.getAccount(25)).utilization_pct, 36);

    const decSummary = await fetchTransactionSummary(1, { date_from: "2026-12-01", date_to: "2026-12-31" });
    assert.equal(decSummary.totals.expense_minor, 300000);
    assert.equal(decSummary.totals.income_minor, 0);
    const novSummary2 = await fetchTransactionSummary(1, { date_from: "2026-11-01", date_to: "2026-11-30" });
    assert.equal(novSummary2.totals.expense_minor, 2000000);

    const decBudget = await getBudgetSummary(1, 202612);
    assert.equal(decBudget.totals.spent_minor, 300000);
    assert.equal(decBudget.sections.income.actual_minor, 0);
    assert.equal(decBudget.sections.savings.actual_minor, 0);

    // Step 4: Reverse the ₹5,000 repayment
    await deleteTransaction(1, repayResult.card_transaction.transaction_id);
    assert.equal(ledger.getAccount(10).balance_minor, 5000000);
    assert.equal(ledger.getAccount(25).balance_minor, -2300000);
    assert.equal(deriveCreditCardMetrics(ledger.getAccount(25)).outstanding_debt_minor, 2300000);

    // Step 5: Ledger reconciliation reproduces both stored balances with zero drift
    const reconBank = await reconcileAccountBalance(1, 10);
    const reconCard = await reconcileAccountBalance(1, 25);
    assert.equal(reconBank.adjusted, false);
    assert.equal(reconBank.computed_balance_minor, 5000000);
    assert.equal(reconCard.adjusted, false);
    assert.equal(reconCard.computed_balance_minor, -2300000);
  });

  it("Refunds: supports partial/full linked refunds, post-repayment credit balance, double-refund 422, amortized 400, and contra-expense budget/summary", async () => {
    const ledger = createStatefulLedgerHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "Bank", type: "bank", currency_code: "INR", balance_minor: 5000000 },
        {
          account_id: 25,
          user_id: 1,
          name: "Card",
          type: "credit_card",
          currency_code: "INR",
          balance_minor: 0,
          credit_limit_minor: 5000000,
        },
      ],
      categories: [
        { category_id: 101, name: "Shopping", type: "expense" },
        { category_id: 102, name: "Salary", type: "income" },
      ],
    });

    const purchase = await createTransaction(1, {
      account_id: 25,
      category_id: 101,
      amount_minor: 100000,
      type: "expense",
      description: "Headphones",
      timestamp: "2026-12-01T10:00:00.000Z",
      accounting_date: "2026-12-01",
    });

    // Partial refund 400.00 (40,000)
    const refund1 = await createCardRefund(1, 25, {
      amount_minor: 40000,
      original_transaction_id: purchase.transaction_id,
      timestamp: "2026-12-03T10:00:00.000Z",
      accounting_date: "2026-12-03",
    });
    assert.equal(ledger.getAccount(25).balance_minor, -60000);
    assert.equal(refund1.original_transaction_refunded_minor, 40000);

    // Contra-expense offsets monthly expense and budget without creating income
    const summary = await fetchTransactionSummary(1, { date_from: "2026-12-01", date_to: "2026-12-31" });
    assert.equal(summary.totals.expense_minor, 60000);
    assert.equal(summary.totals.income_minor, 0);

    const budgetMonth = await getBudgetSummary(1, 202612);
    assert.equal(budgetMonth.totals.spent_minor, 60000);
    assert.equal(budgetMonth.sections.income.actual_minor, 0);

    // Double-refund exceeding original purchase rejected (40,000 + 70,000 > 100,000)
    await assert.rejects(
      () =>
        createCardRefund(1, 25, {
          amount_minor: 70000,
          original_transaction_id: purchase.transaction_id,
        }),
      (err) => err.statusCode === 422
    );

    // Pay off remaining 60,000 debt, then refund remaining 60,000 -> moves cleanly to +60,000 credit balance
    await createCardRepayment(1, 25, { source_account_id: 10, amount_minor: 60000 });
    assert.equal(ledger.getAccount(25).balance_minor, 0);

    await createCardRefund(1, 25, {
      amount_minor: 60000,
      original_transaction_id: purchase.transaction_id,
      timestamp: "2026-12-06T10:00:00.000Z",
    });
    assert.equal(ledger.getAccount(25).balance_minor, 60000);
    assert.equal(deriveCreditCardMetrics(ledger.getAccount(25)).overpayment_credit_minor, 60000);
    assert.equal(deriveCreditCardMetrics(ledger.getAccount(25)).utilization_pct, 0);

    // Amortized purchase cannot be refunded via linked slice refund (400)
    const firstSlice = await createTransaction(1, {
      account_id: 25,
      category_id: 101,
      amount_minor: 90000,
      type: "expense",
      amortization_months: 3,
      timestamp: "2026-12-01T10:00:00.000Z",
    });
    await assert.rejects(
      () =>
        createCardRefund(1, 25, {
          amount_minor: 30000,
          original_transaction_id: firstSlice.transaction_id,
        }),
      (err) => err.statusCode === 400
    );
  });

  it("Security & Guards: rejects cross-user access, wrong account types, inactive accounts, cross-currency, insufficient funds, overpayment, and spoofed payloads", async () => {
    const ledger = createStatefulLedgerHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "Bank INR", type: "bank", currency_code: "INR", balance_minor: 20000 },
        { account_id: 11, user_id: 1, name: "Bank USD", type: "bank", currency_code: "USD", balance_minor: 100000 },
        { account_id: 12, user_id: 1, name: "Wallet Cash", type: "cash", currency_code: "INR", balance_minor: 100000 },
        {
          account_id: 13,
          user_id: 1,
          name: "Closed Bank",
          type: "bank",
          currency_code: "INR",
          balance_minor: 100000,
          is_active: false,
        },
        { account_id: 25, user_id: 1, name: "Card", type: "credit_card", currency_code: "INR", balance_minor: -50000 },
        { account_id: 99, user_id: 2, name: "User2 Bank", type: "bank", currency_code: "INR", balance_minor: 900000 },
      ],
      categories: [
        { category_id: 101, name: "Food", type: "expense" },
        { category_id: 102, name: "Vault", type: "savings" },
      ],
    });

    // Validator rejections
    assert.ok(validateCreateTransaction({ account_id: 25, category_id: 101, amount_minor: 0, type: "expense" }).error);
    assert.ok(
      validateCreateTransaction({
        account_id: 25,
        category_id: 101,
        amount_minor: 100,
        type: "expense",
        metadata: { transfer_kind: "credit_card_repayment" },
      }).error
    );
    assert.ok(validateCreateTransaction({ account_id: 25, category_id: 101, amount_minor: 100, type: "transfer" }).error);
    assert.ok(validateCreateCardRefund({ amount_minor: 100 }).error);
    assert.equal(validateFetchTransactions({ type: "transfer" }).error, undefined);
    assert.equal(validateFetchTransactions({ type: "refund" }).error, undefined);

    // Generic endpoint blocks income/savings/destination on credit cards & reserved metadata keys
    await assert.rejects(
      () =>
        createTransaction(1, {
          account_id: 25,
          category_id: 102,
          amount_minor: 1000,
          type: "savings",
        }),
      (e) => e.statusCode === 400
    );
    await assert.rejects(
      () =>
        createTransaction(1, {
          account_id: 10,
          destination_account_id: 25,
          category_id: 102,
          amount_minor: 1000,
          type: "savings",
          savings_mode: "transfer",
        }),
      (e) => e.statusCode === 400
    );

    // Cross-user IDOR on repayment (404)
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 99, amount_minor: 5000 }),
      (e) => e.statusCode === 404
    );

    // Cash source account rejected (400), inactive rejected (400), cross-currency rejected (422)
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 12, amount_minor: 5000 }),
      (e) => e.statusCode === 400
    );
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 13, amount_minor: 5000 }),
      (e) => e.statusCode === 400
    );
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 11, amount_minor: 5000 }),
      (e) => e.statusCode === 422
    );

    // Insufficient bank balance (20,000 < 30,000) -> 422
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 10, amount_minor: 30000 }),
      (e) => e.statusCode === 422
    );

    // Accidental overpayment above debt (card debt = 50,000, attempt 10,000 from bank=20k OK; top up bank first to 100k)
    ledger.getAccount(10).balance_minor = 100000;
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 10, amount_minor: 60000 }),
      (e) => e.statusCode === 422
    );
    // Explicit override succeeds cleanly
    await createCardRepayment(1, 25, {
      source_account_id: 10,
      amount_minor: 60000,
      allow_overpayment: true,
    });
    assert.equal(ledger.getAccount(25).balance_minor, 10000);
    // Zero-debt repayment without override rejects (422)
    await assert.rejects(
      () => createCardRepayment(1, 25, { source_account_id: 10, amount_minor: 5000 }),
      (e) => e.statusCode === 422
    );
  });

  it("Idempotency, Concurrency, Rollback, Bulk Safeguards & CSV Export", async () => {
    const ledger = createStatefulLedgerHarness({
      accounts: [
        { account_id: 30, user_id: 1, name: "Bank", type: "bank", currency_code: "INR", balance_minor: 500000 },
        { account_id: 15, user_id: 1, name: "Card", type: "credit_card", currency_code: "INR", balance_minor: -200000 },
      ],
      categories: [{ category_id: 101, name: "Dining", type: "expense" }],
    });

    // 1. Mid-transaction injected failure rolls back completely
    ledger.setInjectFailureAfterCount(1);
    await assert.rejects(() =>
      createCardRepayment(1, 15, { source_account_id: 30, amount_minor: 50000 }, { idempotencyKey: "fail-1" })
    );
    assert.equal(ledger.getAccount(30).balance_minor, 500000);
    assert.equal(ledger.getAccount(15).balance_minor, -200000);
    assert.equal(ledger.txStore.length, 0);
    assert.equal(ledger.idemStore.length, 0);
    ledger.setInjectFailureAfterCount(null);

    // 2. Concurrent identical idempotency key replays cleanly once; ascending account locks (15 before 30)
    const first = await createCardRepayment(
      1,
      15,
      { source_account_id: 30, amount_minor: 50000 },
      { idempotencyKey: "idem-key-1" }
    );
    const replay = await createCardRepayment(
      1,
      15,
      { source_account_id: 30, amount_minor: 50000 },
      { idempotencyKey: "idem-key-1" }
    );
    assert.equal(first.idempotent_replay, false);
    assert.equal(replay.idempotent_replay, true);
    assert.equal(replay.repayment_group_id, first.repayment_group_id);
    assert.equal(ledger.getAccount(30).balance_minor, 450000);
    assert.equal(ledger.getAccount(15).balance_minor, -150000);
    // Ascending lock verification: even though card=15 & source=30 or vice versa, sorted ascending [15, 30]
    assert.deepEqual(ledger.lockLog.slice(0, 2), [15, 30]);

    // 3. Reusing key with different payload rejects with 409 Conflict
    await assert.rejects(
      () =>
        createCardRepayment(
          1,
          15,
          { source_account_id: 30, amount_minor: 60000 },
          { idempotencyKey: "idem-key-1" }
        ),
      (e) => e.statusCode === 409
    );

    // 4. Parallel Promise.all payments serialize deterministically without double-spend
    const [p1, p2] = await Promise.all([
      createCardRepayment(1, 15, { source_account_id: 30, amount_minor: 50000 }, { idempotencyKey: "race-1" }),
      createCardRepayment(1, 15, { source_account_id: 30, amount_minor: 50000 }, { idempotencyKey: "race-2" }),
    ]);
    assert.ok(p1.repayment_group_id !== p2.repayment_group_id);
    assert.equal(ledger.getAccount(30).balance_minor, 350000);
    assert.equal(ledger.getAccount(15).balance_minor, -50000);

    // 5. Financial fields on repayment leg cannot be edited directly; safe description edit works
    await assert.rejects(
      () => updateTransaction(1, p1.source_transaction.transaction_id, { amount_minor: 10000 }),
      (e) => e.statusCode === 400
    );

    // 6. Bulk preview/category block & bulk delete linked-group deduplication
    const preview = await previewBulkTransactions(1, {
      scope: { mode: "ids", transaction_ids: [p1.source_transaction.transaction_id] },
    });
    assert.equal(preview.effective_delete_count, 2);
    assert.equal(preview.has_internal_transfer, true);
    assert.equal(preview.can_bulk_recategorize, false);

    await assert.rejects(
      () =>
        bulkUpdateTransactionCategory(1, {
          scope: { mode: "ids", transaction_ids: [p1.source_transaction.transaction_id], expected_total: 1 },
          category_id: 101,
        }),
      (e) => e.statusCode === 400
    );

    // Bulk delete selecting BOTH legs reverses bank & card once (NOT twice!)
    await bulkDeleteTransactions(1, {
      scope: {
        mode: "ids",
        transaction_ids: [p1.source_transaction.transaction_id, p1.card_transaction.transaction_id],
        expected_total: 2,
      },
    });
    assert.equal(ledger.getAccount(30).balance_minor, 400000);
    assert.equal(ledger.getAccount(15).balance_minor, -100000);

    // Repeat delete returns 404 cleanly
    await assert.rejects(() => deleteTransaction(1, p1.source_transaction.transaction_id), (e) => e.statusCode === 404);

    // 7. Credit summary + CSV export formatting for repayments & refunds
    const refund = await createCardRefund(1, 15, { amount_minor: 10000, category_id: 101 });
    const summary = await fetchCreditCardSummary(1, 15);
    assert.equal(summary.funding_accounts.length, 1);
    assert.equal(summary.summary.repayments_count, 2);
    assert.equal(summary.summary.refunds_count, 1);

    const csv = serializeTransactionsToCsv([p2.source_transaction, p2.card_transaction, refund.refund_transaction], {
      minorUnitByCurrency: new Map([["INR", 2]]),
      accountNameMap: new Map([
        [30, "Bank"],
        [15, "Card"],
      ]),
    });
    assert.match(csv, /"-500\.00"/);
    assert.match(csv, /"500\.00"/);
    assert.match(csv, /Credit card repayment to Card/);
    assert.match(csv, /Credit card repayment from Bank/);
    assert.match(csv, /Contra-expense refund/);
  });

  it("Validates controller request schemas cleanly", () => {
    assert.ok(validateCreateRepayment({ source_account_id: 1, amount_minor: -5 }).error);
    assert.ok(validateCreateRepayment({ source_account_id: 1, amount_minor: 0 }).error);
    assert.equal(
      validateCreateRepayment({ source_account_id: 1, amount_minor: 5000, allow_overpayment: false }).error,
      undefined
    );
    assert.equal(
      validateCreateCardRefund({ amount_minor: 5000, refund_of_transaction_id: 10 }).value.original_transaction_id,
      10
    );
  });
});
