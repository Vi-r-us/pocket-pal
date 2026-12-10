import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { sequelize } from "../src/db/sequelize.js";
import { Op } from "sequelize";
import logger from "../src/utils/logger.js";
import { Account, Category, Currency, FXRate, Transaction, User, UserHiddenCategory } from "../src/models/index.js";
import {
  bulkDeleteTransactions,
  bulkUpdateTransactionCategory,
  createTransaction,
  deleteTransaction,
  exportTransactionsCsv,
  fetchTransaction,
  fetchTransactionSummary,
  fetchTransactions,
  previewBulkTransactions,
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

  it("blocks editing amount/account/category/type on internal transfer primary leg and syncs safe timestamp updates to mirror", async () => {
    const primaryTx = {
      transaction_id: 15,
      user_id: 9,
      account_id: 1,
      category_id: 4,
      amount_minor: 5000,
      currency: "INR",
      type: "savings",
      source: "manual",
      description: "To Vault",
      notes: null,
      timestamp: new Date("2026-11-28T10:00:00.000Z"),
      accounting_date: null,
      metadata: buildPrimaryTransferMetadata({ transferGroupId: "grp-edit", destinationAccountId: 2 }),
      async update(fields) {
        Object.assign(this, fields);
      },
      get() {
        return { ...this };
      },
    };
    const account = {
      account_id: 1,
      currency_code: "INR",
      is_active: true,
      balance_minor: 45000,
    };
    const mirrorUpdates = [];

    mock.method(sequelize, "transaction", async (cb) => cb({}));
    mock.method(Transaction, "findOne", async ({ where }) =>
      where.user_id === 9 && where.transaction_id === 15 ? primaryTx : null
    );
    mock.method(Account, "findOne", async () => account);
    mock.method(Category, "findOne", async () => ({ category_id: 4, type: "savings" }));
    mock.method(Currency, "findByPk", async () => ({ code: "INR", minor_unit: 2 }));
    mock.method(User, "findByPk", async () => ({ user_id: 9, base_currency: "INR" }));
    mock.method(FXRate, "findOne", async () => ({ fx_rate_id: 1, rate: 1 }));
    mock.method(Transaction, "update", async (fields, opts) => {
      mirrorUpdates.push({ fields, where: opts.where });
      return [1];
    });

    for (const blockedPatch of [
      { amount_minor: 7500 },
      { account_id: 2 },
      { category_id: 5 },
      { type: "expense" },
      { currency: "USD" },
    ]) {
      await assert.rejects(() => updateTransaction(9, 15, blockedPatch), {
        statusCode: 400,
        message: "Transfer savings cannot change amount, account, category, or type. Delete and recreate instead.",
      });
    }
    assert.equal(account.balance_minor, 45000);

    const newTs = "2026-11-29T12:30:00.000Z";
    const updated = await updateTransaction(9, 15, { description: "Vault Monthly", timestamp: newTs });
    assert.equal(updated.description, "Vault Monthly");
    assert.equal(mirrorUpdates.length, 1);
    assert.equal(mirrorUpdates[0].fields.timestamp, newTs);
  });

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

    mock.method(sequelize, "transaction", async (cb) => cb({}));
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
    mock.method(Account, "findOne", async ({ where }) =>
      where.account_id === 1 ? srcAccount : where.account_id === 2 ? dstAccount : null
    );

    await assert.rejects(() => fetchTransaction(999, 100), {
      statusCode: 404,
      message: "Transaction not found",
    });

    await deleteTransaction(9, 100);
    assert.deepEqual(destroyedIds, [100, 101]);
    assert.equal(srcAccount.balance_minor, 50000);
    assert.equal(dstAccount.balance_minor, 10000);
  });

  it("validates, stores, preserves on partial PATCH, clears, searches, and logs notes safely without affecting balances", async () => {
    const oversized = "x".repeat(4001);
    const badCreate = validateCreateTransaction({
      account_id: 1,
      category_id: 2,
      amount_minor: 1000,
      type: "expense",
      notes: oversized,
    });
    assert.ok(badCreate.error);

    const badUpdate = validateUpdateTransaction({ notes: oversized });
    assert.ok(badUpdate.error);

    const partialUpdate = validateUpdateTransaction({ description: "Updated Title" });
    assert.equal(partialUpdate.error, undefined);
    assert.equal(partialUpdate.value.notes, undefined);

    const clearUpdate = validateUpdateTransaction({ notes: "" });
    assert.equal(clearUpdate.error, undefined);
    assert.equal(clearUpdate.value.notes, null);

    // Notes-only PATCH preserves account balance & preserves existing notes on unrelated PATCH
    const account = {
      account_id: 1,
      currency_code: "INR",
      is_active: true,
      balance_minor: 50000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const storedRow = {
      transaction_id: 77,
      user_id: 9,
      account_id: 1,
      category_id: 3,
      amount_minor: 228000,
      currency: "INR",
      base_currency: "INR",
      amount_base_minor: 228000,
      type: "expense",
      source: "manual",
      description: "Amazon (India)",
      notes: "1. Milk — 2 packets\n2. Bread — 1 loaf",
      timestamp: new Date("2026-11-28T10:00:00.000Z"),
      accounting_date: null,
      metadata: null,
      async update(fields) {
        Object.assign(this, fields);
      },
      get() {
        return { ...this };
      },
    };

    const loggedPayloads = [];
    mock.method(sequelize, "transaction", async (cb) => cb({}));
    mock.method(logger, "info", (obj) => loggedPayloads.push(obj));
    mock.method(Transaction, "findOne", async ({ where }) =>
      where.user_id === 9 && where.transaction_id === 77 ? storedRow : null
    );
    mock.method(Account, "findOne", async () => account);
    mock.method(Category, "findOne", async () => ({ category_id: 3, type: "expense" }));
    mock.method(Currency, "findByPk", async () => ({ code: "INR", minor_unit: 2 }));

    // Partial update omitting `notes` preserves existing notes and historical parenthesis description
    const afterTitlePatch = await updateTransaction(9, 77, { description: "Amazon (India) Prime" });
    assert.equal(afterTitlePatch.description, "Amazon (India) Prime");
    assert.equal(afterTitlePatch.notes, "1. Milk — 2 packets\n2. Bread — 1 loaf");
    assert.equal(account.balance_minor, 50000);

    // Notes-only update does not alter account balance and does not log raw note text
    const afterNotesPatch = await updateTransaction(9, 77, { notes: "- **Organic** Rice — 2 kg" });
    assert.equal(afterNotesPatch.notes, "- **Organic** Rice — 2 kg");
    assert.equal(account.balance_minor, 50000);
    assert.equal(JSON.stringify(loggedPayloads).includes("Organic"), false);

    // Clearing notes explicitly
    const cleared = await updateTransaction(9, 77, { notes: null });
    assert.equal(cleared.notes, null);
    assert.equal(account.balance_minor, 50000);

    // Cross-user isolation
    await assert.rejects(() => updateTransaction(999, 77, { notes: "hijack" }), {
      statusCode: 404,
      message: "Transaction not found",
    });

    // Server-side q search includes both description and notes in list & summary
    const capturedWheres = [];
    mock.method(Transaction, "findAndCountAll", async ({ where }) => {
      capturedWheres.push(where);
      return { rows: [], count: 0 };
    });
    mock.method(Transaction, "findAll", async ({ where }) => {
      capturedWheres.push(where);
      return [];
    });

    await fetchTransactions(9, { q: "Zepto" });
    await fetchTransactionSummary(9, { q: "Zepto" });
    assert.equal(capturedWheres.length, 2);
    for (const whereClause of capturedWheres) {
      assert.equal(whereClause.user_id, 9);
      assert.ok(Array.isArray(whereClause[Op.or]));
      assert.equal(whereClause[Op.or].length, 2);
    }
  });

  it("propagates notes onto amortized slices and excludes mirror legs from transfer notes", async () => {
    const srcAccount = {
      account_id: 1,
      name: "Checking",
      currency_code: "INR",
      is_active: true,
      balance_minor: 50000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const dstAccount = {
      account_id: 2,
      name: "Vault",
      currency_code: "INR",
      is_active: true,
      balance_minor: 10000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const createdRows = [];
    mock.method(sequelize, "transaction", async (cb) => cb({}));
    mock.method(Account, "findOne", async ({ where }) =>
      where.account_id === 1 ? srcAccount : where.account_id === 2 ? dstAccount : null
    );
    mock.method(Category, "findOne", async ({ where }) => ({
      category_id: where.category_id,
      type: where.category_id === 4 ? "savings" : "expense",
    }));
    mock.method(User, "findByPk", async () => ({ user_id: 9, base_currency: "INR" }));
    mock.method(Currency, "findByPk", async () => ({ code: "INR", minor_unit: 2 }));
    mock.method(FXRate, "findOne", async () => ({ fx_rate_id: 1, rate: 1 }));
    mock.method(Transaction, "create", async (payload) => {
      const row = { transaction_id: createdRows.length + 200, ...payload };
      createdRows.push(row);
      return row;
    });

    const primary = await createTransaction(9, {
      account_id: 1,
      destination_account_id: 2,
      category_id: 4,
      amount_minor: 5000,
      type: "savings",
      savings_mode: "transfer",
      description: "Monthly Vault Save",
      notes: "1. Emergency buffer",
    });
    assert.equal(primary.notes, "1. Emergency buffer");
    assert.equal(createdRows[1].notes, null);

    createdRows.length = 0;
    await createTransaction(9, {
      account_id: 1,
      category_id: 3,
      amount_minor: 6000,
      type: "expense",
      amortization_months: 3,
      description: "Annual Gym",
      notes: "- Strength training\n- Locker",
    });
    assert.equal(createdRows.length, 3);
    assert.ok(createdRows.every((row) => row.notes === "- Strength training\n- Locker"));
  });

  it("previews bulk scopes accurately including linked transfers and amortized slices", async () => {
    const selectedPrimary = {
      transaction_id: 301,
      user_id: 9,
      account_id: 1,
      category_id: 4,
      type: "savings",
      amount_minor: 5000,
      metadata: buildPrimaryTransferMetadata({ transferGroupId: "grp-prev", destinationAccountId: 2 }),
    };
    const linkedMirror = {
      transaction_id: 302,
      user_id: 9,
      account_id: 2,
      category_id: 4,
      type: "savings",
      amount_minor: 5000,
      metadata: buildMirrorTransferMetadata({ transferGroupId: "grp-prev", primaryTransactionId: 301 }),
    };

    let callIndex = 0;
    mock.method(Transaction, "findAll", async () => {
      callIndex += 1;
      return callIndex === 1 ? [selectedPrimary] : [selectedPrimary, linkedMirror];
    });

    const preview = await previewBulkTransactions(9, {
      scope: { mode: "ids", transaction_ids: [301] },
    });

    assert.equal(preview.matched_count, 1);
    assert.equal(preview.effective_delete_count, 2);
    assert.equal(preview.linked_extra_count, 1);
    assert.deepEqual(preview.distinct_types, ["savings"]);
    assert.equal(preview.has_internal_transfer, true);
    assert.equal(preview.can_bulk_recategorize, false);
    assert.equal(preview.recategorize_block_reason, "linked_transactions");
    assert.equal(preview.common_category_id, 4);
  });

  it("enforces type compatibility, linked-record blocks, ownership, and rollback on bulk category change", async () => {
    const ledger = [
      { transaction_id: 1, user_id: 9, account_id: 1, category_id: 10, type: "expense", metadata: null },
      { transaction_id: 2, user_id: 9, account_id: 1, category_id: 11, type: "expense", metadata: null },
      { transaction_id: 3, user_id: 9, account_id: 1, category_id: 20, type: "income", metadata: null },
      { transaction_id: 4, user_id: 9, account_id: 1, category_id: 30, type: "savings", metadata: { savings_mode: "allocate", transfer_leg: "primary" } },
      {
        transaction_id: 5,
        user_id: 9,
        account_id: 1,
        category_id: 10,
        type: "expense",
        metadata: buildAmortizationMetadata({ groupId: "amort-cat", index: 0, count: 3, totalMinor: 3000, startMonth: "2026-11" }),
      },
      {
        transaction_id: 6,
        user_id: 9,
        account_id: 1,
        category_id: 30,
        type: "savings",
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "tx-cat", destinationAccountId: 2 }),
      },
    ];

    let committed = true;
    mock.method(sequelize, "transaction", async (cb) => {
      committed = false;
      const res = await cb({ id: "tx" });
      committed = true;
      return res;
    });
    mock.method(Transaction, "findAll", async ({ where }) => {
      const requested = where.transaction_id?.[Op.in] || [];
      return ledger.filter((tx) => tx.user_id === where.user_id && requested.includes(tx.transaction_id));
    });
    mock.method(Transaction, "count", async ({ where }) =>
      ledger.filter((tx) => tx.user_id === where.user_id).length
    );
    mock.method(UserHiddenCategory, "findOne", async ({ where }) =>
      where.category_id === 99 ? { category_id: 99 } : null
    );
    mock.method(Category, "findOne", async ({ where }) => {
      const map = {
        12: { category_id: 12, type: "expense", is_active: true },
        21: { category_id: 21, type: "income", is_active: true },
        31: { category_id: 31, type: "savings", is_active: true },
        88: { category_id: 88, type: "expense", is_active: false },
        99: { category_id: 99, type: "expense", is_active: true },
      };
      return map[where.category_id] || null;
    });

    const updatedWrites = [];
    mock.method(Transaction, "update", async (fields, { where }) => {
      updatedWrites.push({ fields, where });
      return [where.transaction_id[Op.in].length];
    });

    // Happy paths: expense, income, and allocate savings
    const expRes = await bulkUpdateTransactionCategory(9, {
      scope: { mode: "ids", transaction_ids: [1, 2] },
      category_id: 12,
    });
    assert.equal(expRes.updated_count, 2);
    assert.equal(expRes.transaction_type, "expense");
    assert.equal(committed, true);

    const incRes = await bulkUpdateTransactionCategory(9, {
      scope: { mode: "ids", transaction_ids: [3] },
      category_id: 21,
    });
    assert.equal(incRes.updated_count, 1);

    const savRes = await bulkUpdateTransactionCategory(9, {
      scope: { mode: "ids", transaction_ids: [4] },
      category_id: 31,
    });
    assert.equal(savRes.updated_count, 1);

    // Mixed types rejected
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [1, 3] }, category_id: 12 }),
      { statusCode: 400, message: "Bulk category changes require transactions of a single type" }
    );

    // Amortized expense and internal transfer rejected
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [5] }, category_id: 12 }),
      { statusCode: 400 }
    );
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [6] }, category_id: 31 }),
      { statusCode: 400 }
    );

    // Type mismatch, inactive, hidden, cross-user ownership, and filter count drift
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [1] }, category_id: 21 }),
      { statusCode: 400, message: "Selected category type does not match transaction type" }
    );
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [1] }, category_id: 88 }),
      { statusCode: 400, message: "Selected category is not active" }
    );
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [1] }, category_id: 99 }),
      { statusCode: 400, message: "Selected category is hidden" }
    );
    await assert.rejects(
      () => bulkUpdateTransactionCategory(999, { scope: { mode: "ids", transaction_ids: [1] }, category_id: 12 }),
      { statusCode: 404 }
    );
    await assert.rejects(
      () =>
        bulkUpdateTransactionCategory(9, {
          scope: { mode: "filter", filters: {}, expected_total: 999 },
          category_id: 12,
        }),
      { statusCode: 409 }
    );

    // DB write failure leaves committed = false
    mock.method(Transaction, "update", async () => {
      throw new Error("Simulated DB deadlock");
    });
    await assert.rejects(
      () => bulkUpdateTransactionCategory(9, { scope: { mode: "ids", transaction_ids: [1, 2] }, category_id: 12 }),
      { statusCode: 500 }
    );
    assert.equal(committed, false);
  });

  it("atomically deletes deduplicated linked groups, reverses balances once, handles concurrency drift, and blocks repeat deletes", async () => {
    const account1 = {
      account_id: 1,
      user_id: 9,
      balance_minor: 30000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };
    const account2 = {
      account_id: 2,
      user_id: 9,
      balance_minor: 25000,
      async increment(_field, { by }) {
        this.balance_minor += by;
      },
    };

    // Ledger includes: ordinary expense (501), internal transfer primary + mirror (502, 503), and 2-slice spread expense (504, 505)
    let activeRows = [
      { transaction_id: 501, user_id: 9, account_id: 1, type: "expense", amount_minor: 2000, metadata: null },
      {
        transaction_id: 502,
        user_id: 9,
        account_id: 1,
        type: "savings",
        amount_minor: 15000,
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "grp-bulk", destinationAccountId: 2 }),
      },
      {
        transaction_id: 503,
        user_id: 9,
        account_id: 2,
        type: "savings",
        amount_minor: 15000,
        metadata: buildMirrorTransferMetadata({ transferGroupId: "grp-bulk", primaryTransactionId: 502 }),
      },
      {
        transaction_id: 504,
        user_id: 9,
        account_id: 1,
        type: "expense",
        amount_minor: 3000,
        metadata: buildAmortizationMetadata({ groupId: "amort-bulk", index: 0, count: 2, totalMinor: 6000, startMonth: "2026-11" }),
      },
      {
        transaction_id: 505,
        user_id: 9,
        account_id: 1,
        type: "expense",
        amount_minor: 3000,
        metadata: buildAmortizationMetadata({ groupId: "amort-bulk", index: 1, count: 2, totalMinor: 6000, startMonth: "2026-11" }),
      },
    ];

    mock.method(sequelize, "transaction", async (cb) => cb({ id: "bulk-del-tx" }));
    mock.method(Transaction, "count", async ({ where }) =>
      activeRows.filter((tx) => tx.user_id === where.user_id).length
    );
    mock.method(Transaction, "findAll", async ({ where }) => {
      if (where.transaction_id?.[Op.in]) {
        const ids = where.transaction_id[Op.in];
        return activeRows.filter((tx) => tx.user_id === where.user_id && ids.includes(tx.transaction_id));
      }
      if (where[Op.or]) {
        return activeRows.filter(
          (tx) =>
            tx.user_id === where.user_id &&
            (tx.metadata?.transfer_group_id === "grp-bulk" || tx.metadata?.amortization?.group_id === "amort-bulk")
        );
      }
      return activeRows.filter((tx) => tx.user_id === where.user_id);
    });
    mock.method(Account, "findAll", async ({ where }) => {
      const ids = where.account_id?.[Op.in] || [];
      return [account1, account2].filter((acc) => acc.user_id === where.user_id && ids.includes(acc.account_id));
    });
    mock.method(Transaction, "destroy", async ({ where }) => {
      const ids = new Set(where.transaction_id[Op.in]);
      const before = activeRows.length;
      activeRows = activeRows.filter((tx) => !ids.has(tx.transaction_id));
      return before - activeRows.length;
    });

    // Concurrency mismatch aborts with 409 and changes zero balances
    await assert.rejects(
      () => bulkDeleteTransactions(9, { scope: { mode: "filter", filters: {}, expected_total: 4 } }),
      { statusCode: 409 }
    );
    assert.equal(account1.balance_minor, 30000);
    assert.equal(account2.balance_minor, 25000);

    // Selecting 501 + BOTH 502 & 503 + only slice 504 deletes all 5 unique rows cleanly without double reversing!
    const result = await bulkDeleteTransactions(9, {
      scope: { mode: "ids", transaction_ids: [501, 502, 503, 504] },
    });
    assert.equal(result.requested_count, 4);
    assert.equal(result.deleted_count, 5);
    assert.equal(result.linked_extra_count, 1);
    assert.equal(account1.balance_minor, 30000 + 2000 + 15000 + 6000); // 53000
    assert.equal(account2.balance_minor, 25000 - 15000); // 10000
    assert.equal(activeRows.length, 0);

    // Repeated request fails with 404 and never alters balances again
    await assert.rejects(
      () => bulkDeleteTransactions(9, { scope: { mode: "ids", transaction_ids: [501] } }),
      { statusCode: 404 }
    );
    assert.equal(account1.balance_minor, 53000);
    assert.equal(account2.balance_minor, 10000);
  });

  it("exports CSV across filter scope respecting exclusions, notes, formula safety, and ownership", async () => {
    const ownedRows = [
      {
        transaction_id: 701,
        user_id: 9,
        timestamp: new Date("2026-11-28T10:00:00.000Z"),
        type: "expense",
        description: "=HYPERLINK(\"http://evil\",\"Zepto\")",
        account: { name: "Bank Account 1" },
        category: { name: "Groceries" },
        amount_minor: 228000,
        currency: "INR",
        source: "manual",
        notes: "**Items**\n- Milk\n- Eggs",
        metadata: null,
        accounting_date: null,
      },
      {
        transaction_id: 702,
        user_id: 9,
        timestamp: new Date("2026-11-27T10:00:00.000Z"),
        type: "expense",
        description: "Excluded item",
        account: { name: "Bank Account 1" },
        category: { name: "Dining" },
        amount_minor: 50000,
        currency: "INR",
        source: "manual",
        notes: null,
        metadata: null,
        accounting_date: null,
      },
    ];

    mock.method(Transaction, "count", async () => 2);
    mock.method(Transaction, "findAll", async ({ where }) => {
      const excluded = new Set(where.transaction_id?.[Op.notIn] || []);
      return ownedRows.filter((tx) => tx.user_id === where.user_id && !excluded.has(tx.transaction_id));
    });
    mock.method(Currency, "findAll", async () => [{ code: "INR", minor_unit: 2 }]);

    const exported = await exportTransactionsCsv(9, {
      scope: { mode: "filter", filters: { type: "expense" }, exclude_ids: [702] },
      sort_by: "timestamp",
      sort_order: "desc",
    });

    assert.equal(exported.count, 1);
    assert.ok(exported.csv.startsWith("\uFEFF"));
    assert.ok(exported.csv.includes("'=HYPERLINK"));
    assert.ok(exported.csv.includes("Items\n\nMilk\nEggs"));
    assert.equal(exported.csv.includes("Excluded item"), false);
  });

  it("supports opt-in exclude_mirrors filtering and effective_date sorting while preserving default dual-leg fetch behavior", async () => {
    const defaultValidation = validateFetchTransactions({});
    assert.equal(defaultValidation.error, undefined);
    assert.equal(defaultValidation.value.exclude_mirrors, false);
    assert.equal(defaultValidation.value.sort_by, "timestamp");

    const optInValidation = validateFetchTransactions({
      limit: "5",
      exclude_mirrors: "true",
      sort_by: "effective_date",
      sort_order: "desc",
    });
    assert.equal(optInValidation.error, undefined);
    assert.equal(optInValidation.value.exclude_mirrors, true);
    assert.equal(optInValidation.value.sort_by, "effective_date");

    const capturedQueries = [];
    const mixedRows = [
      {
        transaction_id: 801,
        user_id: 9,
        account_id: 1,
        category_id: 2,
        type: "savings",
        amount_minor: 50000,
        currency: "INR",
        source: "transfer",
        description: "Emergency Vault",
        notes: null,
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "grp-1", destinationAccountId: 2 }),
        timestamp: new Date("2026-12-08T10:00:00.000Z"),
        accounting_date: null,
      },
      {
        transaction_id: 802,
        user_id: 9,
        account_id: 2,
        category_id: 2,
        type: "savings",
        amount_minor: 50000,
        currency: "INR",
        source: "transfer",
        description: "Emergency Vault Mirror",
        notes: null,
        metadata: buildMirrorTransferMetadata({ transferGroupId: "grp-1", primaryTransactionId: 801 }),
        timestamp: new Date("2026-12-08T10:00:00.000Z"),
        accounting_date: null,
      },
    ];

    mock.method(Transaction, "findAndCountAll", async (opts) => {
      capturedQueries.push(opts);
      const andClauses = opts?.where?.[Op.and] || [];
      const hasMirrorExclusionSql = andClauses.some((clause) => String(clause?.val || "").includes("transfer_leg"));
      const rows = hasMirrorExclusionSql
        ? mixedRows.filter((tx) => tx.metadata?.transfer_leg !== "mirror")
        : mixedRows;
      return { rows, count: rows.length };
    });

    const defaultResult = await fetchTransactions(9, defaultValidation.value);
    assert.equal(defaultResult.items.length, 2, "legacy default query must retain both transfer legs");
    assert.equal(capturedQueries[0].where[Op.and], undefined);
    assert.deepEqual(capturedQueries[0].order, [["timestamp", "DESC"]]);

    const optInResult = await fetchTransactions(9, optInValidation.value);
    assert.equal(optInResult.items.length, 1, "exclude_mirrors=true must drop mirror leg");
    assert.equal(optInResult.items[0].transaction_id, 801);
    assert.equal(capturedQueries[1].order.length, 3);
    assert.equal(capturedQueries[1].order[0][1], "DESC");
  });
});
