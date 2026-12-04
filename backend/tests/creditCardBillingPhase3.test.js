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
  createStatement,
  deleteStatement,
  getPortfolioBillingOverview,
  getStatementDetail,
  listCardStatements,
  previewStatementCycleCheck,
  updateStatement,
} from "../src/services/creditCardBilling.service.js";
import {
  bulkDeleteTransactions,
  createTransaction,
  deleteTransaction,
  updateTransaction,
} from "../src/services/transaction.service.js";
import {
  getCardStatementDetail,
  getCardStatements,
} from "../src/controllers/creditCardBilling.controller.js";
import {
  validateCreateStatement,
  validateStatementPreviewCheck,
  validateUpdateStatement,
} from "../src/validators/creditCardBilling.validation.js";

/**
 * Stateful in-memory PostgreSQL/Sequelize simulator with full transactional rollback,
 * row-lock serialization, soft-delete statements, and statement allocation storage.
 */
function createPhase3BillingHarness({ accounts = [], categories = [], fxRates = [] } = {}) {
  let nextTxId = 1000;
  let nextIdemId = 1;
  let nextStmtId = 1;
  let nextAllocId = 1;
  let injectFailureAfterAllocCount = null;

  const accountStore = accounts.map((acc) => ({
    is_active: true,
    include_in_net_worth: true,
    opening_balance_minor: acc.balance_minor ?? 0,
    ...acc,
  }));
  const txStore = [];
  const idemStore = [];
  const statementStore = [];
  const allocationStore = [];
  let lockChain = Promise.resolve();

  function cloneAccount(acc) {
    return {
      ...acc,
      get({ plain } = {}) {
        return plain ? { ...acc } : { ...acc };
      },
      async increment(field, { by }) {
        acc[field] = Number(acc[field]) + Number(by);
      },
      async reload() {
        return this;
      },
      async update(fields) {
        Object.assign(acc, fields);
      },
    };
  }

  function wrapTx(row) {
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
      },
    };
  }

  function wrapStatement(row) {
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
      },
    };
  }

  function wrapAllocation(row) {
    return {
      ...row,
      get({ plain } = {}) {
        return plain ? { ...row } : { ...row };
      },
    };
  }

  function matchesWhere(row, cond) {
    if (!cond || typeof cond !== "object") return true;
    for (const key of Object.keys(cond)) {
      if (key === "deleted_at") continue;
      const val = cond[key];
      if (val && typeof val === "object" && val[Op.in]) {
        if (!val[Op.in].map(String).includes(String(row[key]))) return false;
      } else if (val && typeof val === "object" && val[Op.ne] !== undefined) {
        if (String(row[key]) === String(val[Op.ne])) return false;
      } else if (key === "metadata" && val?.[Op.contains]) {
        const subset = val[Op.contains];
        for (const mk of Object.keys(subset)) {
          if (typeof subset[mk] === "object" && subset[mk] !== null) {
            for (const nested of Object.keys(subset[mk])) {
              if (row.metadata?.[mk]?.[nested] !== subset[mk][nested]) return false;
            }
          } else if (row.metadata?.[mk] !== subset[mk]) {
            return false;
          }
        }
      } else if (String(row[key]) !== String(val)) {
        return false;
      }
    }
    if (cond[Op.or]) {
      if (!cond[Op.or].some((sub) => matchesWhere(row, sub))) return false;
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

    const accSnap = accountStore.map((a) => ({ ...a }));
    const txSnapLen = txStore.length;
    const txSnapVals = txStore.map((t) => ({ ...t }));
    const stmtSnapLen = statementStore.length;
    const stmtSnapVals = statementStore.map((s) => ({ ...s }));
    const allocSnap = allocationStore.map((a) => ({ ...a }));
    const idemSnapLen = idemStore.length;
    const idemSnapVals = idemStore.map((i) => ({ ...i }));

    try {
      return await cb({ LOCK: { UPDATE: "UPDATE" } });
    } catch (err) {
      accountStore.splice(0, accountStore.length, ...accSnap);
      txStore.splice(txSnapLen);
      for (let i = 0; i < txSnapLen; i += 1) Object.assign(txStore[i], txSnapVals[i]);
      statementStore.splice(stmtSnapLen);
      for (let i = 0; i < stmtSnapLen; i += 1) Object.assign(statementStore[i], stmtSnapVals[i]);
      allocationStore.splice(0, allocationStore.length, ...allocSnap);
      idemStore.splice(idemSnapLen);
      for (let i = 0; i < idemSnapLen; i += 1) Object.assign(idemStore[i], idemSnapVals[i]);
      throw err;
    } finally {
      release();
    }
  });

  mock.method(Account, "findOne", async ({ where } = {}) => {
    const found = accountStore.find((a) => matchesWhere(a, where));
    return found ? cloneAccount(found) : null;
  });

  mock.method(Account, "findAll", async ({ where } = {}) => {
    return accountStore.filter((a) => matchesWhere(a, where)).map(cloneAccount);
  });

  mock.method(Category, "findOne", async ({ where } = {}) => {
    return categories.find((c) => Number(c.category_id) === Number(where?.category_id)) || null;
  });
  mock.method(Category, "findAll", async ({ where } = {}) => {
    if (where?.category_id?.[Op.in]) {
      const ids = where.category_id[Op.in].map(Number);
      return categories.filter((c) => ids.includes(Number(c.category_id)));
    }
    return categories;
  });

  mock.method(User, "findByPk", async (userId) => ({ user_id: userId, base_currency: "INR" }));
  mock.method(Currency, "findByPk", async (code) => {
    const map = {
      INR: { code: "INR", name: "Indian Rupee", symbol: "₹", minor_unit: 2 },
      USD: { code: "USD", name: "US Dollar", symbol: "$", minor_unit: 2 },
      JPY: { code: "JPY", name: "Japanese Yen", symbol: "¥", minor_unit: 0 },
    };
    return map[String(code || "").toUpperCase()] || null;
  });
  mock.method(FXRate, "findOne", async ({ where } = {}) => {
    return (
      fxRates.find((r) => r.from_currency === where?.from_currency && r.to_currency === where?.to_currency) || {
        fx_rate_id: 1,
        rate: 1,
      }
    );
  });
  mock.method(Log, "create", async () => ({}));
  mock.method(BudgetPeriod, "findOne", async () => null);
  mock.method(Budget, "findAll", async () => []);

  mock.method(Transaction, "create", async (payload) => {
    const row = {
      transaction_id: nextTxId++,
      deleted_at: null,
      ...payload,
    };
    txStore.push(row);
    return wrapTx(row);
  });
  mock.method(Transaction, "findOne", async ({ where } = {}) => {
    const found = txStore.find((r) => !r.deleted_at && matchesWhere(r, where));
    return found ? wrapTx(found) : null;
  });
  mock.method(Transaction, "findAll", async ({ where, raw, order } = {}) => {
    let rows = txStore.filter((r) => !r.deleted_at && matchesWhere(r, where));
    if (Array.isArray(order) && order[0]?.[0] === "timestamp") {
      const dir = String(order[0][1] || "ASC").toUpperCase() === "DESC" ? -1 : 1;
      rows = [...rows].sort((a, b) => {
        const cmp = String(a.timestamp).localeCompare(String(b.timestamp));
        if (cmp !== 0) return cmp * dir;
        return (Number(a.transaction_id) - Number(b.transaction_id)) * dir;
      });
    }
    return raw ? rows.map((r) => ({ ...r })) : rows.map(wrapTx);
  });
  mock.method(Transaction, "destroy", async ({ where } = {}) => {
    let count = 0;
    for (const r of txStore) {
      if (!r.deleted_at && matchesWhere(r, where)) {
        r.deleted_at = new Date().toISOString();
        count += 1;
      }
    }
    return count;
  });

  mock.method(CreditCardStatement, "create", async (payload) => {
    const row = {
      statement_id: nextStmtId++,
      deleted_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...payload,
    };
    statementStore.push(row);
    return wrapStatement(row);
  });
  mock.method(CreditCardStatement, "findOne", async ({ where } = {}) => {
    const found = statementStore.find((r) => !r.deleted_at && matchesWhere(r, where));
    return found ? wrapStatement(found) : null;
  });
  mock.method(CreditCardStatement, "findAll", async ({ where } = {}) => {
    const rows = statementStore
      .filter((r) => !r.deleted_at && matchesWhere(r, where))
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || a.statement_id - b.statement_id);
    return rows.map(wrapStatement);
  });

  mock.method(CreditCardStatementAllocation, "create", async (payload) => {
    if (injectFailureAfterAllocCount !== null && allocationStore.length >= injectFailureAfterAllocCount) {
      throw new Error("Simulated allocation write failure");
    }
    const row = {
      allocation_id: nextAllocId++,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...payload,
    };
    allocationStore.push(row);
    return wrapAllocation(row);
  });
  mock.method(CreditCardStatementAllocation, "findAll", async ({ where } = {}) => {
    const rows = allocationStore.filter((r) => matchesWhere(r, where));
    return rows.map(wrapAllocation);
  });
  mock.method(CreditCardStatementAllocation, "destroy", async ({ where } = {}) => {
    let count = 0;
    for (let i = allocationStore.length - 1; i >= 0; i -= 1) {
      if (matchesWhere(allocationStore[i], where)) {
        allocationStore.splice(i, 1);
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
      const err = new Error("duplicate idempotency key");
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
    statementStore,
    allocationStore,
    getAccount: (id) => accountStore.find((a) => Number(a.account_id) === Number(id)),
    setFailOnAllocationCount(n) {
      injectFailureAfterAllocCount = n;
    },
  };
}

describe("Accounts v2 Phase 3 — Statements, Billing Cycles & Repayment Allocation", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("Mandatory E2E Nov–Dec Scenario: Bank 50k + Card 0 -> 20k purchase -> Nov stmt -> 3k Dec purchase -> 5k repay -> full reconciliation", async () => {
    const harness = createPhase3BillingHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "HDFC Checking", type: "bank", currency_code: "INR", balance_minor: 5000000 },
        {
          account_id: 20,
          user_id: 1,
          name: "Axis Magnus",
          type: "credit_card",
          currency_code: "INR",
          balance_minor: 0,
          credit_limit_minor: 5000000,
          statement_day: 30,
          payment_due_day: 20,
        },
      ],
      categories: [{ category_id: 5, user_id: 1, name: "Shopping", type: "expense", is_active: true }],
    });

    // November: ₹20,000 purchase
    await createTransaction(1, {
      account_id: 20,
      category_id: 5,
      amount_minor: 2000000,
      type: "expense",
      description: "November Electronics",
      timestamp: "2026-11-18T12:00:00.000Z",
    });

    assert.equal(harness.getAccount(10).balance_minor, 5000000);
    assert.equal(harness.getAccount(20).balance_minor, -2000000);
    const novBudgetBefore = await getBudgetSummary(1, 202611);
    assert.equal(novBudgetBefore.sections.expense.actual_minor, 2000000);

    // December 1: Record November 1–30 statement (balance-neutral)
    const txCountBeforeStmt = harness.txStore.length;
    const stmtRes = await createStatement(1, 20, {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-20",
      billed_amount_minor: 2000000,
      minimum_due_minor: 100000,
    });

    assert.equal(harness.txStore.length, txCountBeforeStmt, "Recording statement creates zero ledger transactions");
    assert.equal(harness.getAccount(10).balance_minor, 5000000);
    assert.equal(harness.getAccount(20).balance_minor, -2000000);
    assert.equal(stmtRes.statement.remaining_amount_minor, 2000000);
    assert.equal(stmtRes.statement.minimum_due_remaining_minor, 100000);
    assert.equal(stmtRes.statement.reconciliation_status, "reconciled");

    // December 2: Additional ₹3,000 card purchase
    await createTransaction(1, {
      account_id: 20,
      category_id: 5,
      amount_minor: 300000,
      type: "expense",
      description: "December Coffee",
      timestamp: "2026-12-02T10:00:00.000Z",
    });

    const summaryBeforePay = await fetchCreditCardSummary(1, 20);
    assert.equal(summaryBeforePay.derived_metrics.outstanding_debt_minor, 2300000);
    assert.equal(summaryBeforePay.billing_summary.unbilled_activity_minor, 300000);
    assert.equal(summaryBeforePay.billing_summary.total_unpaid_billed_minor, 2000000);

    // December 3: Repay ₹5,000 from bank
    const repayRes = await createCardRepayment(1, 20, {
      source_account_id: 10,
      amount_minor: 500000,
      timestamp: "2026-12-03T11:00:00.000Z",
    });

    assert.equal(harness.getAccount(10).balance_minor, 4500000, "Bank balance reduced to ₹45,000");
    assert.equal(harness.getAccount(20).balance_minor, -1800000, "Card debt reduced to ₹18,000");
    assert.equal(repayRes.allocation_summary.allocated_total_minor, 500000);

    const summaryAfterPay = await fetchCreditCardSummary(1, 20);
    const updatedStmt = summaryAfterPay.billing_summary.latest_statement;
    assert.equal(updatedStmt.billed_amount_minor, 2000000);
    assert.equal(updatedStmt.paid_amount_minor, 500000);
    assert.equal(updatedStmt.remaining_amount_minor, 1500000);
    assert.equal(updatedStmt.minimum_due_remaining_minor, 0);
    assert.equal(updatedStmt.minimum_satisfied, true);
    assert.equal(summaryAfterPay.billing_summary.unbilled_activity_minor, 300000);

    // Budgets remain exact: Nov = ₹20,000, Dec = ₹3,000 (0 from repayment)
    const novBudget = await getBudgetSummary(1, 202611);
    const decBudget = await getBudgetSummary(1, 202612);
    assert.equal(novBudget.sections.expense.actual_minor, 2000000);
    assert.equal(decBudget.sections.expense.actual_minor, 300000);

    // Net financial position = 45,000 - 18,000 = 27,000 (2,700,000 minor)
    const netPositionMinor = harness.getAccount(10).balance_minor + harness.getAccount(20).balance_minor;
    assert.equal(netPositionMinor, 2700000);

    // Full account reconciliation matches stored vs ledger-derived balances identically
    const reconBank = await reconcileAccountBalance(1, 10);
    const reconCard = await reconcileAccountBalance(1, 20);
    assert.equal(reconBank.adjusted, false);
    assert.equal(reconBank.computed_balance_minor, 4500000);
    assert.equal(reconCard.adjusted, false);
    assert.equal(reconCard.computed_balance_minor, -1800000);
  });

  it("Validates leap years, 28th–31st closings, date ordering, actual due date independence, and rejects non-card accounts", async () => {
    const leapValid = validateCreateStatement({
      period_start: "2024-02-01",
      period_end: "2024-02-29",
      statement_date: "2024-03-01",
      due_date: "2024-03-21",
      billed_amount_minor: 500000,
    });
    assert.equal(leapValid.error, undefined);

    const nonLeapInvalid = validateCreateStatement({
      period_start: "2025-02-01",
      period_end: "2025-02-29",
      statement_date: "2025-03-01",
      due_date: "2025-03-21",
      billed_amount_minor: 500000,
    });
    assert.ok(nonLeapInvalid.error, "2025-02-29 is invalid in non-leap year");

    const minExceedsBilled = validateCreateStatement({
      period_start: "2026-01-01",
      period_end: "2026-01-31",
      statement_date: "2026-02-01",
      due_date: "2026-02-20",
      billed_amount_minor: 10000,
      minimum_due_minor: 20000,
    });
    assert.ok(minExceedsBilled.error);

    createPhase3BillingHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "Bank", type: "bank", currency_code: "INR", balance_minor: 100000 },
        {
          account_id: 20,
          user_id: 1,
          name: "Card",
          type: "credit_card",
          currency_code: "INR",
          balance_minor: -100000,
          payment_due_day: 5,
        },
      ],
    });

    await assert.rejects(
      () =>
        createStatement(1, 10, {
          period_start: "2026-01-01",
          period_end: "2026-01-31",
          statement_date: "2026-02-01",
          due_date: "2026-02-20",
          billed_amount_minor: 10000,
        }),
      (err) => err.statusCode === 400
    );

    // Configured payment_due_day is 5, actual issuer due date is 2026-02-18 (year-end Dec->Jan & short month boundaries)
    const created = await createStatement(1, 20, {
      period_start: "2025-12-28",
      period_end: "2026-01-27",
      statement_date: "2026-01-28",
      due_date: "2026-02-18",
      billed_amount_minor: 100000,
      minimum_due_minor: null,
    });
    assert.equal(created.statement.due_date, "2026-02-18");
    assert.equal(created.statement.minimum_due_minor, null);

    // Overlapping range rejected with 409
    await assert.rejects(
      () =>
        createStatement(1, 20, {
          period_start: "2026-01-20",
          period_end: "2026-02-19",
          statement_date: "2026-02-20",
          due_date: "2026-03-10",
          billed_amount_minor: 50000,
        }),
      (err) => err.statusCode === 409
    );

    // Cross-user isolation rejected cleanly with 404
    await assert.rejects(() => listCardStatements(999, 20), (err) => err.statusCode === 404);
  });

  it("Handles multi-statement carry-forward, explicit target allocation, overpayment credit, and atomic repayment reversal", async () => {
    const harness = createPhase3BillingHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "Bank", type: "bank", currency_code: "INR", balance_minor: 5000000 },
        {
          account_id: 20,
          user_id: 1,
          name: "Magnus",
          type: "credit_card",
          currency_code: "INR",
          balance_minor: 0,
          credit_limit_minor: 4000000,
        },
      ],
      categories: [{ category_id: 5, user_id: 1, name: "Shopping", type: "expense", is_active: true }],
    });

    await createTransaction(1, {
      account_id: 20,
      category_id: 5,
      amount_minor: 500000,
      type: "expense",
      timestamp: "2026-10-12T10:00:00.000Z",
    });
    await createTransaction(1, {
      account_id: 20,
      category_id: 5,
      amount_minor: 700000,
      type: "expense",
      timestamp: "2026-11-12T10:00:00.000Z",
    });
    await createTransaction(1, {
      account_id: 20,
      category_id: 5,
      amount_minor: 300000,
      type: "expense",
      timestamp: "2026-12-05T10:00:00.000Z",
    });

    const stmtOct = await createStatement(1, 20, {
      period_start: "2026-10-01",
      period_end: "2026-10-31",
      statement_date: "2026-11-01",
      due_date: "2026-11-20",
      billed_amount_minor: 500000,
      minimum_due_minor: 100000,
    });
    const stmtNov = await createStatement(1, 20, {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-20",
      billed_amount_minor: 700000,
      minimum_due_minor: 100000,
    });

    // Pay ₹8,000 using default auto_oldest -> settles Oct ₹5,000 completely and applies ₹3,000 to Nov
    const repay1 = await createCardRepayment(1, 20, {
      source_account_id: 10,
      amount_minor: 800000,
      timestamp: "2026-12-06T10:00:00.000Z",
    });
    assert.equal(repay1.allocation_summary.allocated_total_minor, 800000);
    assert.equal(repay1.allocation_summary.allocations.length, 2);

    const listMid = await listCardStatements(1, 20, { as_of: "2026-12-06" });
    const octMid = listMid.items.find((s) => s.statement_id === stmtOct.statement.statement_id);
    const novMid = listMid.items.find((s) => s.statement_id === stmtNov.statement.statement_id);
    assert.equal(octMid.status, "paid");
    assert.equal(octMid.remaining_amount_minor, 0);
    assert.equal(novMid.status, "partial");
    assert.equal(novMid.remaining_amount_minor, 400000);
    assert.equal(novMid.minimum_due_remaining_minor, 0);

    // Block reducing Nov statement below already allocated ₹3,000
    await assert.rejects(
      () => updateStatement(1, 20, stmtNov.statement.statement_id, { billed_amount_minor: 200000 }),
      (err) => err.statusCode === 409
    );

    // Reverse that ₹8,000 repayment by deleting source leg -> allocations cleared cleanly & statements revert!
    await deleteTransaction(1, repay1.source_transaction.transaction_id);
    assert.equal(harness.allocationStore.length, 0);
    assert.equal(harness.getAccount(20).balance_minor, -1500000);

    const listAfterReverse = await listCardStatements(1, 20, { as_of: "2026-12-06" });
    const octReverted = listAfterReverse.items.find((s) => s.statement_id === stmtOct.statement.statement_id);
    assert.equal(octReverted.status, "overdue");
    assert.equal(octReverted.remaining_amount_minor, 500000);

    // Explicit target statement mode + excess into unbilled & overpayment credit
    const repayExcess = await createCardRepayment(1, 20, {
      source_account_id: 10,
      amount_minor: 1600000,
      allow_overpayment: true,
      allocation_mode: "statement",
      statement_id: stmtNov.statement.statement_id,
      timestamp: "2026-12-08T10:00:00.000Z",
    });

    // Allocates ₹7,000 to Nov, ₹5,000 to Oct, leaves ₹4,000 unallocated covering ₹3,000 unbilled + ₹1,000 overpayment credit
    assert.equal(repayExcess.allocation_summary.allocated_total_minor, 1200000);
    assert.equal(repayExcess.allocation_summary.unallocated_minor, 400000);
    assert.equal(harness.getAccount(20).balance_minor, 100000);
    assert.equal(repayExcess.card_account.overpayment_credit_minor, 100000);

    // Bulk delete cleanup works and duplicate deletion raises 404
    await bulkDeleteTransactions(1, { scope: { mode: "ids", transaction_ids: [repayExcess.card_transaction.transaction_id] } });
    assert.equal(harness.allocationStore.length, 0);
    await assert.rejects(() => deleteTransaction(1, repayExcess.card_transaction.transaction_id), (err) => err.statusCode === 404);
  });

  it("Detects ledger discrepancies (fees, prior carry-forward, post-statement purchase edits/refunds) without mutating issuer statement or balances", async () => {
    const harness = createPhase3BillingHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "Bank", type: "bank", currency_code: "INR", balance_minor: 5000000 },
        { account_id: 20, user_id: 1, name: "Card", type: "credit_card", currency_code: "INR", balance_minor: 0 },
      ],
      categories: [{ category_id: 5, user_id: 1, name: "Dining", type: "expense", is_active: true }],
    });

    const p1 = await createTransaction(1, {
      account_id: 20,
      category_id: 5,
      amount_minor: 1000000,
      type: "expense",
      timestamp: "2026-11-10T10:00:00.000Z",
    });

    // Issuer billed ₹10,500 due to ₹500 fee/interest not in PocketPal ledger
    const preview = await previewStatementCycleCheck(1, 20, {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      billed_amount_minor: 1050000,
    });
    assert.equal(preview.ledger_cycle_net_minor, 1000000);
    assert.equal(preview.discrepancy_minor, 50000);
    assert.equal(preview.reconciliation_status, "mismatch");

    const stmt = await createStatement(1, 20, {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-20",
      billed_amount_minor: 1050000,
    });
    assert.equal(harness.getAccount(20).balance_minor, -1000000, "Account balance NOT altered by ₹500 discrepancy");

    // Edit historical purchase in cycle -> issuer billed stays ₹10,500 while discrepancy updates cleanly
    await updateTransaction(1, p1.transaction_id, { amount_minor: 1050000 });
    const detailAfterEdit = await getStatementDetail(1, 20, stmt.statement.statement_id);
    assert.equal(detailAfterEdit.statement.billed_amount_minor, 1050000);
    assert.equal(detailAfterEdit.statement.discrepancy_minor, 0);
    assert.equal(detailAfterEdit.statement.reconciliation_status, "reconciled");

    // Merchant refund post-statement reduces unbilled activity without rewriting closed statement
    await createCardRefund(1, 20, {
      amount_minor: 200000,
      original_transaction_id: p1.transaction_id,
      timestamp: "2026-12-04T10:00:00.000Z",
    });
    assert.equal(harness.getAccount(20).balance_minor, -850000);
    const afterRefund = await listCardStatements(1, 20, { as_of: "2026-12-05" });
    assert.equal(afterRefund.latest_statement.billed_amount_minor, 1050000);
    assert.equal(afterRefund.billing_summary.unbilled_refund_credit_minor, 200000);

    // Safe statement delete leaves ledger transactions and balances untouched
    const balanceBeforeDel = harness.getAccount(20).balance_minor;
    await deleteStatement(1, 20, stmt.statement.statement_id);
    assert.equal(harness.getAccount(20).balance_minor, balanceBeforeDel);
    assert.equal(harness.statementStore.filter((s) => !s.deleted_at).length, 0);
  });

  it("Enforces rollback on mid-transaction failure, concurrency serialization, idempotency, and controller bounds", async () => {
    const harness = createPhase3BillingHarness({
      accounts: [
        { account_id: 10, user_id: 1, name: "Bank", type: "bank", currency_code: "INR", balance_minor: 5000000 },
        { account_id: 20, user_id: 1, name: "Card", type: "credit_card", currency_code: "INR", balance_minor: -1000000 },
        { account_id: 21, user_id: 1, name: "USD Card", type: "credit_card", currency_code: "USD", balance_minor: -50000 },
      ],
    });

    await createStatement(1, 20, {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-20",
      billed_amount_minor: 1000000,
      minimum_due_minor: 100000,
    });

    // Inject failure during allocation step -> full DB rollback (source bank + card balance + txs untouched!)
    harness.setFailOnAllocationCount(0);
    await assert.rejects(
      () => createCardRepayment(1, 20, { source_account_id: 10, amount_minor: 600000 }, { idempotencyKey: "roll-1" }),
      (err) => err.statusCode === 500
    );
    assert.equal(harness.getAccount(10).balance_minor, 5000000);
    assert.equal(harness.getAccount(20).balance_minor, -1000000);
    assert.equal(harness.txStore.length, 0);
    harness.setFailOnAllocationCount(null);

    // Concurrent two repayments totaling ₹10,000 serialized cleanly without double-allocating statement
    const [r1, r2] = await Promise.all([
      createCardRepayment(1, 20, { source_account_id: 10, amount_minor: 600000 }, { idempotencyKey: "c-1" }),
      createCardRepayment(1, 20, { source_account_id: 10, amount_minor: 400000 }, { idempotencyKey: "c-2" }),
    ]);
    assert.equal(r1.allocation_summary.allocated_total_minor + r2.allocation_summary.allocated_total_minor, 1000000);
    assert.equal(harness.getAccount(20).balance_minor, 0);

    // Multi-currency isolation in getPortfolioBillingOverview (never sums INR + USD!)
    await createStatement(1, 21, {
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      statement_date: "2026-12-01",
      due_date: "2026-12-22",
      billed_amount_minor: 50000,
    });
    const usdOverview = await getPortfolioBillingOverview(1, { currency_code: "USD", as_of: "2026-12-05" });
    assert.equal(usdOverview.currency_code, "USD");
    assert.equal(usdOverview.total_unpaid_billed_minor, 50000);
    assert.deepEqual(usdOverview.available_currencies, ["INR", "USD"]);

    // Controller 400 checks & schema check
    assert.ok(validateStatementPreviewCheck({ period_start: "2026-12-10", period_end: "2026-12-01" }).error);
    assert.ok(validateUpdateStatement({}).error);

    const captured = await new Promise((resolve, reject) => {
      let statusCode = null;
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(body) {
          resolve({ statusCode, body });
          return this;
        },
      };
      getCardStatements({ user: { user_id: 1 }, params: { id: "21" }, query: {} }, res, reject);
    });
    assert.equal(captured.statusCode, 200);
    await assert.rejects(
      () =>
        new Promise((resolve, reject) => {
          const errRes = { status: () => errRes, json: () => resolve() };
          getCardStatementDetail(
            { user: { user_id: 1 }, params: { id: "21", statementId: "abc" }, query: {} },
            errRes,
            reject
          );
        }),
      (err) => err.statusCode === 400
    );
  });
});
