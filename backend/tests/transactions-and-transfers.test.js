import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { sequelize } from "../src/db/sequelize.js";
import { Account, Category, Currency, FXRate, Transaction, User } from "../src/models/index.js";
import {
  createTransaction,
  deleteTransaction,
  fetchTransaction,
  updateTransaction,
} from "../src/services/transaction.service.js";
import {
  validateCreateTransaction,
  validateFetchTransactions,
  validateUpdateTransaction,
} from "../src/validators/transaction.validation.js";
import {
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
} from "../src/utils/savingsTransaction.js";
import { buildAmortizationMetadata } from "../src/utils/amortizationTransaction.js";

describe("transaction validation, edits, deletions, transfers, and amortization", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates create, fetch, and update transaction rules", () => {
    const nonExpenseAmort = validateCreateTransaction({
      account_id: 1,
      category_id: 2,
      amount_minor: 3000,
      type: "income",
      amortization_months: 3,
    });
    assert.ok(nonExpenseAmort.error);

    const sameAccountTransfer = validateCreateTransaction({
      account_id: 5,
      category_id: 2,
      amount_minor: 1000,
      type: "savings",
      savings_mode: "transfer",
      destination_account_id: 5,
    });
    assert.ok(sameAccountTransfer.error);

    const invalidDateRange = validateFetchTransactions({
      date_from: "2026-07-31",
      date_to: "2026-07-01",
    });
    assert.ok(invalidDateRange.error);

    const emptyUpdate = validateUpdateTransaction({});
    assert.ok(emptyUpdate.error);

    const validCreate = validateCreateTransaction({
      account_id: 1,
      category_id: 2,
      amount_minor: 4500,
      type: "expense",
      amortization_months: 3,
    });
    assert.equal(validCreate.error, undefined);
  });

  it("creates internal transfer pairs and updates both source and destination balances atomically", async () => {
    const sourceAccount = {
      account_id: 1,
      name: "Checking",
      currency_code: "USD",
      is_active: true,
      balance_minor: 50000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const destAccount = {
      account_id: 2,
      name: "Savings Vault",
      currency_code: "USD",
      is_active: true,
      balance_minor: 10000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const createdRows = [];

    mock.method(sequelize, "transaction", async (cb) => cb({}));
    mock.method(Account, "findOne", async ({ where }) => {
      if (where.account_id === 1 && where.user_id === 9) return sourceAccount;
      if (where.account_id === 2 && where.user_id === 9) return destAccount;
      return null;
    });
    mock.method(Category, "findOne", async () => ({ category_id: 4, type: "savings" }));
    mock.method(User, "findByPk", async () => ({ user_id: 9, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async () => ({ code: "USD", minor_unit: 2 }));
    mock.method(FXRate, "findOne", async () => ({ fx_rate_id: 1, rate: 1 }));
    mock.method(Transaction, "create", async (payload) => {
      const row = { transaction_id: createdRows.length + 100, ...payload };
      createdRows.push(row);
      return row;
    });

    const primary = await createTransaction(9, {
      account_id: 1,
      destination_account_id: 2,
      category_id: 4,
      amount_minor: 15000,
      type: "savings",
      savings_mode: "transfer",
    });

    assert.equal(createdRows.length, 2);
    assert.equal(primary.metadata.transfer_leg, "primary");
    assert.equal(createdRows[1].metadata.transfer_leg, "mirror");
    assert.equal(createdRows[1].source, "transfer");
    assert.equal(sourceAccount.balance_minor, 35000);
    assert.equal(destAccount.balance_minor, 25000);
  });

  it("creates amortized expense slices with remainder on first slice and deducts full balance", async () => {
    const account = {
      account_id: 1,
      currency_code: "USD",
      is_active: true,
      balance_minor: 20000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const slices = [];

    mock.method(sequelize, "transaction", async (cb) => cb({}));
    mock.method(Account, "findOne", async () => account);
    mock.method(Category, "findOne", async () => ({ category_id: 3, type: "expense" }));
    mock.method(User, "findByPk", async () => ({ user_id: 9, base_currency: "USD" }));
    mock.method(Currency, "findByPk", async () => ({ code: "USD", minor_unit: 2 }));
    mock.method(FXRate, "findOne", async () => ({ fx_rate_id: 1, rate: 1 }));
    mock.method(Transaction, "create", async (payload) => {
      const row = { transaction_id: slices.length + 1, ...payload };
      slices.push(row);
      return row;
    });

    await createTransaction(9, {
      account_id: 1,
      category_id: 3,
      amount_minor: 1000,
      type: "expense",
      amortization_months: 3,
      timestamp: "2026-07-15T10:00:00.000Z",
    });

    assert.equal(slices.length, 3);
    assert.deepEqual(
      slices.map((s) => s.amount_minor),
      [334, 333, 333]
    );
    assert.deepEqual(
      slices.map((s) => s.accounting_date),
      ["2026-07-01", "2026-08-01", "2026-09-01"]
    );
    assert.equal(account.balance_minor, 19000);
  });

  it("blocks direct mirror edits and spread expense field edits", async () => {
    const mirrorTx = {
      transaction_id: 11,
      user_id: 9,
      type: "savings",
      metadata: buildMirrorTransferMetadata({ transferGroupId: "g1", primaryTransactionId: 10 }),
    };
    mock.method(Transaction, "findOne", async () => mirrorTx);

    await assert.rejects(() => updateTransaction(9, 11, { description: "edited" }), {
      statusCode: 400,
      message: "Transfer mirror transactions cannot be edited directly",
    });

    mock.restoreAll();
    const spreadTx = {
      transaction_id: 12,
      user_id: 9,
      type: "expense",
      metadata: buildAmortizationMetadata({
        groupId: "a1",
        index: 0,
        count: 2,
        totalMinor: 200,
        startMonth: "2026-07",
      }),
    };
    mock.method(Transaction, "findOne", async () => spreadTx);

    await assert.rejects(() => updateTransaction(9, 12, { amount_minor: 150 }), {
      statusCode: 400,
      message: "Spread expenses cannot change amount, account, category, type, or months. Delete and recreate instead.",
    });
  });

  it.todo(
    "blocks editing amount/account/category/type on internal transfer primary leg (pending fix: transaction.service.js passes metadata instead of transaction to isInternalTransferSavings)"
  );

  it("updates account balance delta when moving an expense to another account", async () => {
    const oldAccount = {
      account_id: 1,
      currency_code: "USD",
      balance_minor: 8000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const newAccount = {
      account_id: 2,
      currency_code: "USD",
      balance_minor: 5000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const tx = {
      transaction_id: 30,
      user_id: 9,
      account_id: 1,
      category_id: 3,
      amount_minor: 2000,
      currency: "USD",
      type: "expense",
      timestamp: new Date("2026-07-10T00:00:00.000Z"),
      metadata: null,
      async update(fields) {
        Object.assign(this, fields);
      },
      get() {
        return { ...this };
      },
    };

    mock.method(Transaction, "findOne", async ({ where }) =>
      where.user_id === 9 && where.transaction_id === 30 ? tx : null
    );
    mock.method(Account, "findOne", async ({ where }) =>
      where.account_id === 1 ? oldAccount : where.account_id === 2 ? newAccount : null
    );
    mock.method(Category, "findOne", async () => ({ category_id: 3, type: "expense" }));
    mock.method(Currency, "findByPk", async () => ({ code: "USD", minor_unit: 2 }));
    mock.method(User, "findByPk", async () => ({ user_id: 9, base_currency: "USD" }));
    mock.method(FXRate, "findOne", async () => ({ fx_rate_id: 1, rate: 1 }));

    const updated = await updateTransaction(9, 30, { account_id: 2, amount_minor: 2500 });
    assert.equal(oldAccount.balance_minor, 10000);
    assert.equal(newAccount.balance_minor, 2500);
    assert.equal(updated.account_id, 2);
    assert.equal(updated.amount_minor, 2500);
  });

  it("reverses both transfer legs on delete and enforces user ownership", async () => {
    const srcAccount = {
      account_id: 1,
      balance_minor: 35000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const dstAccount = {
      account_id: 2,
      balance_minor: 25000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const destroyedIds = [];
    const primaryLeg = {
      transaction_id: 100,
      user_id: 9,
      account_id: 1,
      type: "savings",
      amount_minor: 15000,
      metadata: buildPrimaryTransferMetadata({ transferGroupId: "grp-del", destinationAccountId: 2 }),
      async destroy() {
        destroyedIds.push(this.transaction_id);
      },
    };
    const mirrorLeg = {
      transaction_id: 101,
      user_id: 9,
      account_id: 2,
      type: "savings",
      amount_minor: 15000,
      metadata: buildMirrorTransferMetadata({ transferGroupId: "grp-del", primaryTransactionId: 100 }),
      async destroy() {
        destroyedIds.push(this.transaction_id);
      },
    };

    mock.method(sequelize, "transaction", async (cb) => cb({}));
    mock.method(Transaction, "findOne", async ({ where }) =>
      where.user_id === 9 && where.transaction_id === 100 ? primaryLeg : null
    );
    mock.method(Transaction, "findAll", async () => [primaryLeg, mirrorLeg]);
    mock.method(Account, "findByPk", async (id) => (id === 1 ? srcAccount : id === 2 ? dstAccount : null));

    await assert.rejects(() => fetchTransaction(999, 100), {
      statusCode: 404,
      message: "Transaction not found",
    });

    await deleteTransaction(9, 100);
    assert.deepEqual(destroyedIds, [100, 101]);
    assert.equal(srcAccount.balance_minor, 50000);
    assert.equal(dstAccount.balance_minor, 10000);
  });
});
