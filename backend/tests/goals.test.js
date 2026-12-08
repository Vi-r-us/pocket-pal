import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { Op } from "sequelize";
import { sequelize } from "../src/db/sequelize.js";
import logger from "../src/utils/logger.js";
import { Account, Category, Currency, FXRate, Goal, Log, Transaction } from "../src/models/index.js";
import { GOAL_HEALTH_STATUSES, GOAL_PRIORITIES, GOAL_STATUSES } from "../src/constants/constants.js";
import { ALLOWED_GOAL_ICON_KEYS, isAllowedGoalIconKey } from "../src/constants/goalIconKeys.js";
import {
  computeDerivedGoalMetrics,
  convertAmountBigInt,
  createGoal,
  deleteGoal,
  getGoalAnalytics,
  getGoalDetail,
  listGoals,
  updateGoal,
} from "../src/services/goal.service.js";
import { deleteCategory, updateCategory } from "../src/services/category.service.js";
import {
  createGoal as createGoalController,
  deleteGoal as deleteGoalController,
  getGoal as getGoalController,
  getGoalsAnalytics as getGoalsAnalyticsController,
  listGoals as listGoalsController,
  updateGoal as updateGoalController,
} from "../src/controllers/goal.controller.js";
import {
  validateCreateGoal,
  validateGoalAnalyticsQuery,
  validateGoalIdParam,
  validateUpdateGoal,
} from "../src/validators/goal.validation.js";
import goalRoutes from "../src/routes/goal.routes.js";
import { verifyJWT } from "../src/middlewares/auth.middleware.js";
import {
  buildAllocateMetadata,
  buildExternalTransferMetadata,
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
  resolveExplicitSavingsMode,
} from "../src/utils/savingsTransaction.js";

function invokeController(controller, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
    };
    Promise.resolve(
      controller(req, res, (err) => {
        if (err) reject(err);
      })
    ).catch(reject);
  });
}

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";

describe("Goals Phase 1 — Data Model, Attribution, Financial Integrity & API", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("defines model attributes, constants, icon allowlist, and strict create/update validation", () => {
    assert.deepEqual(GOAL_STATUSES, ["active", "archived"]);
    assert.deepEqual(GOAL_PRIORITIES, ["high", "medium", "low"]);
    assert.deepEqual(GOAL_HEALTH_STATUSES, ["completed", "on_track", "needs_attention", "not_started", "archived"]);
    assert.ok(ALLOWED_GOAL_ICON_KEYS.includes("Target"));
    assert.ok(ALLOWED_GOAL_ICON_KEYS.includes("Camera"));
    assert.ok(ALLOWED_GOAL_ICON_KEYS.includes("ShieldCheck"));
    assert.equal(isAllowedGoalIconKey(null), true);
    assert.equal(isAllowedGoalIconKey("Plane"), true);
    assert.equal(isAllowedGoalIconKey("NotAnApprovedIcon"), false);

    assert.equal(Goal.rawAttributes.priority.defaultValue, "medium");
    assert.equal(Goal.rawAttributes.monthly_plan_minor.allowNull, true);
    assert.equal(Goal.rawAttributes.icon_key.allowNull, true);

    assert.equal(validateGoalIdParam(VALID_UUID_1).error, undefined);
    assert.ok(validateGoalIdParam("123").error);
    assert.ok(validateGoalIdParam("not-a-uuid").error);

    const legacyCreate = validateCreateGoal({
      name: "Emergency Fund",
      target_amount_minor: 30000000,
      target_currency: "inr",
      start_date: "2026-01-01",
    });
    assert.equal(legacyCreate.error, undefined);
    assert.equal(legacyCreate.value.target_currency, "INR");

    const fullCreate = validateCreateGoal({
      name: "Japan Trip",
      target_amount_minor: 15000000,
      target_currency: "INR",
      start_date: "2026-05-01",
      end_date: "2027-06-30",
      priority: "HIGH",
      monthly_plan_minor: 0,
      icon_key: "Plane",
    });
    assert.equal(fullCreate.error, undefined);
    assert.equal(fullCreate.value.priority, "high");
    assert.equal(fullCreate.value.monthly_plan_minor, 0);
    assert.equal(fullCreate.value.icon_key, "Plane");

    assert.ok(
      validateCreateGoal({
        name: "Bad Target",
        target_amount_minor: 0,
        target_currency: "INR",
        start_date: "2026-01-01",
      }).error
    );
    assert.ok(
      validateCreateGoal({
        name: "Float Target",
        target_amount_minor: 12.5,
        target_currency: "INR",
        start_date: "2026-01-01",
      }).error
    );
    assert.ok(
      validateCreateGoal({
        name: "Bad Date",
        target_amount_minor: 1000,
        target_currency: "INR",
        start_date: "2026-02-30",
      }).error
    );
    assert.ok(
      validateCreateGoal({
        name: "Timezone Shift Date",
        target_amount_minor: 1000,
        target_currency: "INR",
        start_date: "2026-12-01T10:00:00+05:30",
      }).error
    );
    assert.ok(
      validateCreateGoal({
        name: "Inverted Window",
        target_amount_minor: 1000,
        target_currency: "INR",
        start_date: "2026-06-01",
        end_date: "2026-06-01",
      }).error
    );
    assert.ok(
      validateCreateGoal({
        name: "Conflicting Category Params",
        target_amount_minor: 1000,
        target_currency: "INR",
        start_date: "2026-06-01",
        category_id: 1,
        categoryId: 2,
      }).error
    );
    assert.ok(
      validateCreateGoal({
        name: "Bad Priority & Icon",
        target_amount_minor: 1000,
        target_currency: "INR",
        start_date: "2026-06-01",
        priority: "urgent",
        icon_key: "BadIcon",
      }).error
    );

    assert.ok(validateUpdateGoal({}).error);
    assert.ok(validateUpdateGoal({ status: "completed" }).error);
    assert.ok(validateUpdateGoal({ monthly_plan_minor: -1 }).error);
    assert.ok(validateUpdateGoal({ icon_key: "" }).error);
    assert.equal(
      validateUpdateGoal({
        end_date: null,
        monthly_plan_minor: null,
        icon_key: null,
        status: "active",
      }).error,
      undefined
    );
  });

  it("atomically provisions unique categories on create, rolls back on failure, and retries concurrency collisions", async () => {
    const categories = [
      { category_id: 10, user_id: 7, type: "savings", name: "Goal: Travel Fund", is_system: false, is_active: true },
    ];
    const goals = [
      {
        goal_id: 1,
        public_id: VALID_UUID_1,
        user_id: 7,
        name: "Travel Fund",
        target_amount_minor: 100000,
        target_currency: "INR",
        category_id: 10,
        start_date: "2026-01-01",
        end_date: null,
        priority: "medium",
        monthly_plan_minor: null,
        icon_key: null,
        status: "archived",
      },
    ];
    const infoLogs = [];
    let txRollbackCount = 0;

    mock.method(logger, "info", (payload) => infoLogs.push(payload));
    mock.method(Log, "create", async () => ({}));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Currency, "findAll", async () => [{ code: "INR", minor_unit: 2 }]);
    mock.method(Transaction, "findAll", async () => []);

    mock.method(sequelize, "transaction", async (cb) => {
      const snapCats = categories.map((c) => ({ ...c }));
      const snapGoals = goals.map((g) => ({ ...g }));
      try {
        return await cb({ LOCK: { UPDATE: "UPDATE" } });
      } catch (err) {
        txRollbackCount += 1;
        categories.length = 0;
        categories.push(...snapCats);
        goals.length = 0;
        goals.push(...snapGoals);
        throw err;
      }
    });

    let simulateConcurrentOnce = false;
    mock.method(Category, "findAll", async ({ where }) =>
      categories.filter((c) => c.user_id === where.user_id && c.type === where.type)
    );
    mock.method(Category, "create", async (payload) => {
      if (simulateConcurrentOnce) {
        simulateConcurrentOnce = false;
        categories.push({ ...payload, category_id: 11 });
        const err = new Error("duplicate");
        err.name = "SequelizeUniqueConstraintError";
        err.parent = { code: "23505", constraint: "uq_categories_user_type_name" };
        throw err;
      }
      const created = { ...payload, category_id: categories.length + 20 };
      categories.push(created);
      return created;
    });

    let failGoalCreate = false;
    mock.method(Goal, "create", async (payload) => {
      if (failGoalCreate) {
        throw new Error("Simulated DB insert failure");
      }
      const created = {
        goal_id: goals.length + 1,
        public_id: VALID_UUID_2,
        ...payload,
        created_at: new Date(),
        updated_at: new Date(),
      };
      goals.push(created);
      return created;
    });
    mock.method(Goal, "findOne", async ({ where }) => {
      if (where.public_id) {
        const g = goals.find((row) => row.public_id === where.public_id && row.user_id === where.user_id);
        if (!g) return null;
        return {
          ...g,
          category: categories.find((c) => c.category_id === g.category_id) || null,
          currency: { code: g.target_currency, symbol: "₹", minor_unit: 2 },
        };
      }
      if (where.category_id != null) {
        return goals.find((row) => row.category_id === where.category_id) || null;
      }
      return null;
    });
    mock.method(Goal, "count", async ({ where }) => goals.filter((g) => g.category_id === where.category_id).length);

    // 1. Failed Goal.create rolls back auto-created Category (zero orphaned categories)
    failGoalCreate = true;
    await assert.rejects(
      () =>
        createGoal(7, {
          name: "Travel Fund",
          target_amount_minor: 50000,
          target_currency: "INR",
          start_date: "2026-12-01",
        }),
      { statusCode: 500 }
    );
    assert.equal(txRollbackCount, 1);
    assert.equal(categories.length, 1);

    // 2. Concurrent collision on auto-created category retries and picks unique suffix "(3)"
    failGoalCreate = false;
    simulateConcurrentOnce = true;
    const created = await createGoal(7, {
      name: "Travel Fund",
      target_amount_minor: 200000,
      target_currency: "INR",
      start_date: "2026-12-01",
      priority: "high",
      monthly_plan_minor: 25000,
      icon_key: "Plane",
    });

    assert.equal(txRollbackCount, 2);
    assert.notEqual(created.category_id, 10);
    assert.match(created.category.name, /^Goal: Travel Fund \(/);
    assert.equal(created.priority, "high");
    assert.equal(created.monthly_plan_minor, 25000);
    assert.equal(created.icon_key, "Plane");
    assert.equal(created.attribution_warning, null);

    // Raw payload must not be logged
    assert.equal(JSON.stringify(infoLogs).includes('"name":"Travel Fund"'), false);
  });

  it("enforces category ownership, rejects system/inactive/shared categories, and blocks deleting goal-linked categories", async () => {
    const mockCategories = {
      1: { category_id: 1, user_id: null, is_system: true, type: "savings", is_active: true, name: "Emergency Fund" },
      2: { category_id: 2, user_id: 99, is_system: false, type: "savings", is_active: true, name: "Foreign Cat" },
      3: { category_id: 3, user_id: 7, is_system: false, type: "expense", is_active: true, name: "Groceries" },
      4: { category_id: 4, user_id: 7, is_system: false, type: "savings", is_active: false, name: "Disabled Save" },
      5: { category_id: 5, user_id: 7, is_system: false, type: "savings", is_active: true, name: "Already Linked" },
      6: { category_id: 6, user_id: 7, is_system: false, type: "savings", is_active: true, name: "Eligible Custom" },
    };

    mock.method(Log, "create", async () => ({}));
    mock.method(sequelize, "transaction", async (cb) => cb({ LOCK: { UPDATE: "UPDATE" } }));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Category, "findOne", async ({ where }) => mockCategories[where.category_id] || null);
    mock.method(Category, "findByPk", async (id) => mockCategories[id] || null);
    mock.method(Goal, "findOne", async ({ where }) => {
      if (where.category_id === 5) return { goal_id: 99, user_id: 7, status: "archived" };
      if (where.public_id === VALID_UUID_2) {
        return {
          goal_id: 2,
          public_id: VALID_UUID_2,
          user_id: 7,
          name: "Custom Goal",
          target_amount_minor: 50000,
          target_currency: "INR",
          category_id: 6,
          start_date: "2026-01-01",
          end_date: null,
          priority: "medium",
          monthly_plan_minor: null,
          icon_key: null,
          status: "active",
          category: mockCategories[6],
          currency: { code: "INR", symbol: "₹", minor_unit: 2 },
        };
      }
      return null;
    });

    await assert.rejects(
      () =>
        createGoal(7, {
          name: "Sys",
          target_amount_minor: 5000,
          target_currency: "INR",
          start_date: "2026-01-01",
          category_id: 1,
        }),
      { statusCode: 400 }
    );
    await assert.rejects(
      () =>
        createGoal(7, {
          name: "Foreign",
          target_amount_minor: 5000,
          target_currency: "INR",
          start_date: "2026-01-01",
          category_id: 2,
        }),
      { statusCode: 400 }
    );
    await assert.rejects(
      () =>
        createGoal(7, {
          name: "Wrong Type",
          target_amount_minor: 5000,
          target_currency: "INR",
          start_date: "2026-01-01",
          category_id: 3,
        }),
      { statusCode: 400 }
    );
    await assert.rejects(
      () =>
        createGoal(7, {
          name: "Inactive",
          target_amount_minor: 5000,
          target_currency: "INR",
          start_date: "2026-01-01",
          category_id: 4,
        }),
      { statusCode: 400 }
    );
    await assert.rejects(
      () =>
        createGoal(7, {
          name: "Duplicate",
          target_amount_minor: 5000,
          target_currency: "INR",
          start_date: "2026-01-01",
          category_id: 5,
        }),
      { statusCode: 409 }
    );

    mock.method(Goal, "create", async (payload) => ({
      goal_id: 2,
      public_id: VALID_UUID_2,
      ...payload,
    }));
    mock.method(Goal, "count", async ({ where }) => (where.category_id === 5 || where.category_id === 6 ? 1 : 0));
    mock.method(Transaction, "findAll", async () => []);

    const linkedGoal = await createGoal(7, {
      name: "Custom Goal",
      target_amount_minor: 50000,
      target_currency: "INR",
      start_date: "2026-01-01",
      category_id: 6,
    });
    assert.equal(linkedGoal.category_id, 6);
    assert.equal(linkedGoal.attribution_warning, null);

    // Deleting or changing type of a goal-linked category is blocked with 409
    await assert.rejects(() => deleteCategory(7, 5), { statusCode: 409 });
    await assert.rejects(() => updateCategory(7, 5, { type: "expense" }), { statusCode: 409 });
  });

  it("reconciles list & detail progress, allocate vs transfer breakdown, mirror exclusion, and transaction edits/deletes", async () => {
    const userGoals = [
      {
        goal_id: 1,
        public_id: VALID_UUID_1,
        user_id: 7,
        name: "Emergency",
        target_amount_minor: 50000,
        target_currency: "INR",
        category_id: 10,
        start_date: "2026-07-01",
        end_date: "2026-12-31",
        priority: "high",
        monthly_plan_minor: 10000,
        icon_key: "ShieldCheck",
        status: "active",
        category: {
          category_id: 10,
          user_id: 7,
          is_system: false,
          is_active: true,
          name: "Goal: Emergency",
          type: "savings",
        },
        currency: { code: "INR", symbol: "₹", minor_unit: 2 },
      },
      {
        goal_id: 2,
        public_id: VALID_UUID_2,
        user_id: 7,
        name: "Legacy Unlinked",
        target_amount_minor: 20000,
        target_currency: "INR",
        category_id: null,
        start_date: "2026-01-01",
        end_date: null,
        priority: "medium",
        monthly_plan_minor: null,
        icon_key: null,
        status: "active",
        category: null,
        currency: { code: "INR", symbol: "₹", minor_unit: 2 },
      },
    ];

    let ledger = [
      // Valid allocate savings on start_date UTC boundary
      {
        transaction_id: 101,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "savings",
        amount_minor: 10000,
        currency: "INR",
        amount_base_minor: 10000,
        base_currency: "INR",
        timestamp: "2026-07-01T00:05:00.000Z",
        accounting_date: null,
        metadata: buildAllocateMetadata(),
        description: "July allocation",
      },
      // Internal transfer pair: primary counted once, mirror excluded
      {
        transaction_id: 102,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "savings",
        amount_minor: 15000,
        currency: "INR",
        amount_base_minor: 15000,
        base_currency: "INR",
        timestamp: "2026-08-10T10:00:00.000Z",
        accounting_date: null,
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "grp-1", destinationAccountId: 2 }),
        description: "Move to vault",
      },
      {
        transaction_id: 103,
        user_id: 7,
        account_id: 2,
        category_id: 10,
        type: "savings",
        amount_minor: 15000,
        currency: "INR",
        amount_base_minor: 15000,
        base_currency: "INR",
        timestamp: "2026-08-10T10:00:00.000Z",
        accounting_date: null,
        metadata: buildMirrorTransferMetadata({ transferGroupId: "grp-1", primaryTransactionId: 102 }),
        description: "Transfer from Checking",
      },
      // External transfer primary
      {
        transaction_id: 104,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "savings",
        amount_minor: 5000,
        currency: "INR",
        amount_base_minor: 5000,
        base_currency: "INR",
        timestamp: "2026-09-01T12:00:00.000Z",
        accounting_date: null,
        metadata: buildExternalTransferMetadata(),
        description: "External broker",
      },
      // Legacy null metadata savings row defaults to allocate
      {
        transaction_id: 105,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "savings",
        amount_minor: 2500,
        currency: "INR",
        amount_base_minor: 2500,
        base_currency: "INR",
        timestamp: "2026-06-30T23:55:00.000Z",
        accounting_date: "2026-07-02",
        metadata: null,
        description: "Legacy allocate via accounting_date",
      },
      // Must be excluded: wrong type, soft-deleted, before start_date, and null category_id transfer
      {
        transaction_id: 106,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "expense",
        amount_minor: 99999,
        currency: "INR",
        amount_base_minor: 99999,
        base_currency: "INR",
        timestamp: "2026-08-01T12:00:00.000Z",
        metadata: null,
      },
      {
        transaction_id: 107,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "savings",
        amount_minor: 99999,
        currency: "INR",
        amount_base_minor: 99999,
        base_currency: "INR",
        timestamp: "2026-08-01T12:00:00.000Z",
        deleted_at: new Date("2026-08-02T00:00:00Z"),
        metadata: buildAllocateMetadata(),
      },
      {
        transaction_id: 108,
        user_id: 7,
        account_id: 1,
        category_id: 10,
        type: "savings",
        amount_minor: 7777,
        currency: "INR",
        amount_base_minor: 7777,
        base_currency: "INR",
        timestamp: "2026-06-30T23:55:00.000Z",
        accounting_date: null,
        metadata: buildAllocateMetadata(),
      },
      {
        transaction_id: 109,
        user_id: 7,
        account_id: 1,
        category_id: null,
        type: "transfer",
        amount_minor: 8888,
        currency: "INR",
        amount_base_minor: 8888,
        base_currency: "INR",
        timestamp: "2026-08-01T00:00:00.000Z",
        metadata: null,
      },
    ];

    let txFindAllCalls = 0;
    mock.method(Goal, "findAll", async () => userGoals);
    mock.method(
      Goal,
      "findOne",
      async ({ where }) => userGoals.find((g) => g.public_id === where.public_id && g.user_id === where.user_id) || null
    );
    mock.method(Goal, "count", async () => 1);
    mock.method(Account, "findAll", async () => [{ account_id: 1, name: "Checking" }]);
    mock.method(Transaction, "findAll", async ({ where }) => {
      txFindAllCalls += 1;
      const catFilter = where.category_id?.[Op.in] || [where.category_id];
      return ledger.filter(
        (tx) =>
          tx.user_id === where.user_id &&
          catFilter.includes(tx.category_id) &&
          tx.type === where.type &&
          tx.deleted_at == null
      );
    });

    const now = new Date("2026-10-01T12:00:00.000Z");
    const listed = await listGoals(7, { now });
    assert.equal(txFindAllCalls, 1); // Batched single query for all goals

    const detail = await getGoalDetail(7, VALID_UUID_1, { now });
    const listItem = listed.find((g) => g.public_id === VALID_UUID_1);

    // 10000 + 15000 + 5000 + 2500 = 32500
    assert.equal(listItem.progress_minor, 32500);
    assert.equal(detail.progress_minor, 32500);
    assert.equal(detail.allocated_minor, 12500);
    assert.equal(detail.transferred_minor, 20000);
    assert.equal(detail.allocated_minor + detail.transferred_minor, detail.progress_minor);
    assert.equal(detail.remaining_minor, 17500);
    assert.equal(detail.completion_percent, 65);
    assert.equal(listItem.health_status, detail.health_status);
    assert.equal(detail.contributing_transactions.length, 4);
    assert.equal(detail.contributing_transactions[1].savings_mode, "transfer");
    assert.equal(detail.contributing_transactions[1].transfer_destination, "internal");
    assert.equal(detail.contributing_transactions[1].account_name, "Checking");

    const unlinkedItem = listed.find((g) => g.public_id === VALID_UUID_2);
    assert.equal(unlinkedItem.progress_minor, 0);
    assert.equal(unlinkedItem.attribution_warning.code, "missing_category");

    // Simulate transaction edit & soft-delete & category reassignment
    ledger[0].amount_minor = 12000;
    ledger[0].amount_base_minor = 12000;
    ledger[3].category_id = 999; // moved to another category
    ledger[4].deleted_at = new Date(); // soft-deleted

    const updatedDetail = await getGoalDetail(7, VALID_UUID_1, { now });
    // Remaining: 12000 + 15000 = 27000
    assert.equal(updatedDetail.progress_minor, 27000);
    assert.equal(updatedDetail.contributing_transactions.length, 2);
  });

  it("handles cross-currency FX precision (BigInt, JPY/USD/INR), direct-currency short-circuit, memoization, future clamping, and 502 on missing FX", async () => {
    const goal = {
      goal_id: 3,
      public_id: VALID_UUID_1,
      user_id: 7,
      name: "Global Reserve",
      target_amount_minor: 100000, // $1,000.00 USD
      target_currency: "USD",
      category_id: 12,
      start_date: "2026-01-01",
      end_date: "2027-01-01",
      priority: "medium",
      monthly_plan_minor: 10000,
      icon_key: "Target",
      status: "active",
      category: {
        category_id: 12,
        user_id: 7,
        is_system: false,
        is_active: true,
        name: "Goal: Global",
        type: "savings",
      },
      currency: { code: "USD", symbol: "$", minor_unit: 2 },
    };

    const txs = [
      // Direct tx.currency === USD avoids INR->USD double-conversion drift even when base_currency is INR
      {
        transaction_id: 201,
        user_id: 7,
        account_id: 1,
        category_id: 12,
        type: "savings",
        amount_minor: 10000, // exact $100.00 USD
        currency: "USD",
        amount_base_minor: 845123,
        base_currency: "INR",
        timestamp: "2026-05-10T10:00:00.000Z",
        metadata: buildAllocateMetadata(),
      },
      // JPY (0 minor units) -> USD (2 minor units), same date repeated twice to verify FX memoization
      {
        transaction_id: 202,
        user_id: 7,
        account_id: 1,
        category_id: 12,
        type: "savings",
        amount_minor: 10000, // ¥10,000 JPY
        currency: "JPY",
        amount_base_minor: 10000,
        base_currency: "JPY",
        timestamp: "2026-05-15T10:00:00.000Z",
        metadata: buildAllocateMetadata(),
      },
      {
        transaction_id: 203,
        user_id: 7,
        account_id: 1,
        category_id: 12,
        type: "savings",
        amount_minor: 5000, // ¥5,000 JPY on same day -> memoized cache hit
        currency: "JPY",
        amount_base_minor: 5000,
        base_currency: "JPY",
        timestamp: "2026-05-15T18:00:00.000Z",
        metadata: buildAllocateMetadata(),
      },
      // Future-dated transaction clamps FX lookup date to todayUtc
      {
        transaction_id: 204,
        user_id: 7,
        account_id: 1,
        category_id: 12,
        type: "savings",
        amount_minor: 8500,
        currency: "INR",
        amount_base_minor: 8500,
        base_currency: "INR",
        timestamp: "2026-12-25T10:00:00.000Z",
        metadata: buildAllocateMetadata(),
      },
    ];

    const fxCalls = [];
    mock.method(Goal, "findOne", async () => goal);
    mock.method(Goal, "count", async () => 1);
    mock.method(Transaction, "findAll", async () => txs);
    mock.method(Account, "findAll", async () => [{ account_id: 1, name: "Multi-currency" }]);
    mock.method(Currency, "findAll", async () => [
      { code: "JPY", minor_unit: 0 },
      { code: "INR", minor_unit: 2 },
    ]);
    mock.method(FXRate, "findOne", async ({ where }) => {
      fxCalls.push({ from: where.base_currency, to: where.target_currency, date: where.as_of_date });
      if (where.base_currency === "JPY") return { fx_rate_id: 1, rate: "0.006700" };
      if (where.base_currency === "INR") return { fx_rate_id: 2, rate: "0.012000" };
      return null;
    });

    const detail = await getGoalDetail(7, VALID_UUID_1, { now: new Date("2026-12-08T10:00:00.000Z") });
    // $100.00 (10000) + ¥10000*0.0067 (6700) + ¥5000*0.0067 (3350) + ₹85*0.012 (102) = 20152
    assert.equal(detail.progress_minor, 20152);
    // FX lookup ran once for JPY@2026-05-15 and once for INR@2026-12-08 (clamped from 2026-12-25)
    assert.equal(fxCalls.length, 2);
    assert.deepEqual(fxCalls[1], { from: "INR", to: "USD", date: "2026-12-08" });

    // Large BigInt precision check (beyond Number.MAX_SAFE_INTEGER product intermediate)
    const bigConverted = convertAmountBigInt("900000000000000", "1.234567", 2, 2);
    assert.equal(bigConverted, 1111110300000000n);

    // Missing FX rate fails loudly with 502 (never silent fallback)
    mock.method(FXRate, "findOne", async () => null);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 503, text: async () => "Service Unavailable" });
    try {
      await assert.rejects(() => getGoalDetail(7, VALID_UUID_1, { now: new Date("2026-12-08T10:00:00.000Z") }), {
        statusCode: 502,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("handles overdue goals, post-deadline contributions, flexible goals, overfunded goals, legacy warnings, and all derived states", async () => {
    const overdue = computeDerivedGoalMetrics({
      targetMinor: 100000n,
      progressMinor: 80000n,
      allocatedMinor: 80000n,
      transferredMinor: 0n,
      onTimeMinor: 60000n,
      postDeadlineMinor: 20000n,
      monthlyPlanMinor: 10000n,
      startDate: "2026-01-01",
      endDate: "2026-11-30",
      status: "active",
      todayUtc: "2026-12-08",
    });
    assert.equal(overdue.progress_minor, 80000);
    assert.equal(overdue.on_time_progress_minor, 60000);
    assert.equal(overdue.post_deadline_minor, 20000);
    assert.equal(overdue.is_overdue, true);
    assert.equal(overdue.months_remaining, 0);
    assert.equal(overdue.required_monthly_minor, 20000);
    assert.equal(overdue.health_status, "needs_attention");

    const overfunded = computeDerivedGoalMetrics({
      targetMinor: 50000n,
      progressMinor: 62000n,
      allocatedMinor: 62000n,
      transferredMinor: 0n,
      onTimeMinor: 62000n,
      postDeadlineMinor: 0n,
      monthlyPlanMinor: 0n,
      startDate: "2026-01-01",
      endDate: "2026-11-30",
      status: "active",
      todayUtc: "2026-12-08",
    });
    assert.equal(overfunded.is_completed, true);
    assert.equal(overfunded.is_overdue, false);
    assert.equal(overfunded.remaining_minor, 0);
    assert.equal(overfunded.completion_percent, 124);
    assert.equal(overfunded.health_status, "completed");

    const flexible = computeDerivedGoalMetrics({
      targetMinor: 100000n,
      progressMinor: 25000n,
      allocatedMinor: 25000n,
      transferredMinor: 0n,
      onTimeMinor: 25000n,
      postDeadlineMinor: 0n,
      monthlyPlanMinor: null,
      startDate: "2026-01-01",
      endDate: null,
      status: "active",
      todayUtc: "2026-12-08",
    });
    assert.equal(flexible.months_remaining, null);
    assert.equal(flexible.required_monthly_minor, null);
    assert.equal(flexible.estimated_completion_date, null);
    assert.equal(flexible.health_status, "on_track");

    const notStarted = computeDerivedGoalMetrics({
      targetMinor: 30000n,
      progressMinor: 0n,
      allocatedMinor: 0n,
      transferredMinor: 0n,
      onTimeMinor: 0n,
      postDeadlineMinor: 0n,
      monthlyPlanMinor: 5000n,
      startDate: "2026-12-01",
      endDate: "2027-06-30",
      status: "active",
      todayUtc: "2026-12-08",
    });
    assert.equal(notStarted.health_status, "not_started");
    assert.equal(notStarted.estimated_months_to_goal, 6);
    assert.equal(notStarted.estimated_completion_date, "2027-06-08");

    const hugeEstimate = computeDerivedGoalMetrics({
      targetMinor: 1000000000n,
      progressMinor: 1000n,
      allocatedMinor: 1000n,
      transferredMinor: 0n,
      onTimeMinor: 1000n,
      postDeadlineMinor: 0n,
      monthlyPlanMinor: 1n,
      startDate: "2026-01-01",
      endDate: null,
      status: "active",
      todayUtc: "2026-12-08",
    });
    assert.equal(hugeEstimate.estimated_completion_date, null);
    assert.equal(hugeEstimate.estimated_months_to_goal, 999999000);

    // Legacy shared-category & system-category attribution warnings detected without rewriting data
    const sharedGoals = [
      {
        goal_id: 1,
        public_id: VALID_UUID_1,
        user_id: 7,
        name: "Legacy A",
        target_amount_minor: 10000,
        target_currency: "INR",
        category_id: 50,
        start_date: "2026-01-01",
        end_date: null,
        status: "active",
        category: { category_id: 50, user_id: 7, is_system: false, name: "Shared", type: "savings" },
        currency: { code: "INR", symbol: "₹", minor_unit: 2 },
      },
      {
        goal_id: 2,
        public_id: VALID_UUID_2,
        user_id: 7,
        name: "Legacy B",
        target_amount_minor: 10000,
        target_currency: "INR",
        category_id: 50,
        start_date: "2026-01-01",
        end_date: null,
        status: "active",
        category: { category_id: 50, user_id: 7, is_system: false, name: "Shared", type: "savings" },
        currency: { code: "INR", symbol: "₹", minor_unit: 2 },
      },
    ];
    mock.method(Goal, "findAll", async () => sharedGoals);
    mock.method(Transaction, "findAll", async () => []);
    const flagged = await listGoals(7);
    assert.equal(flagged[0].attribution_warning.code, "shared_category");
    assert.equal(flagged[1].attribution_warning.code, "shared_category");
  });

  it("enforces cross-user isolation, updateGoal deadline validation, archive/restore, and thin controller contracts", async () => {
    const ownedGoal = {
      goal_id: 11,
      public_id: VALID_UUID_1,
      user_id: 7,
      name: "Home",
      target_amount_minor: 100000,
      target_currency: "INR",
      category_id: 10,
      start_date: "2026-05-01",
      end_date: "2027-05-01",
      priority: "medium",
      monthly_plan_minor: 10000,
      icon_key: "Home",
      status: "active",
    };

    const withUpdateMethod = (row) => ({
      ...row,
      async update(fields) {
        Object.assign(ownedGoal, fields);
        Object.assign(this, fields);
      },
      category: { category_id: 10, user_id: 7, is_system: false, name: "Goal: Home", type: "savings" },
      currency: {
        code: ownedGoal.target_currency,
        symbol: ownedGoal.target_currency === "USD" ? "$" : "₹",
        minor_unit: 2,
      },
    });

    mock.method(Log, "create", async () => ({}));
    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Goal, "findOne", async ({ where }) =>
      where.user_id === 7 && where.public_id === VALID_UUID_1 ? withUpdateMethod(ownedGoal) : null
    );
    mock.method(Goal, "findAll", async ({ where }) => (where.user_id === 7 ? [withUpdateMethod(ownedGoal)] : []));
    mock.method(Goal, "count", async () => 1);
    mock.method(Transaction, "findAll", async () => []);

    // Cross-user isolation returns 404
    await assert.rejects(() => getGoalDetail(999, VALID_UUID_1), { statusCode: 404 });
    await assert.rejects(() => updateGoal(999, VALID_UUID_1, { name: "Hijack" }), { statusCode: 404 });
    await assert.rejects(() => deleteGoal(999, VALID_UUID_1), { statusCode: 404 });

    // Rejects end_date <= persisted start_date on PATCH
    await assert.rejects(() => updateGoal(7, VALID_UUID_1, { end_date: "2026-05-01" }), { statusCode: 400 });

    // Archive and restore work cleanly via controller
    const delRes = await invokeController(deleteGoalController, {
      user: { user_id: 7 },
      params: { id: VALID_UUID_1 },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.body.data, null);
    assert.equal(ownedGoal.status, "archived");

    const restoreRes = await invokeController(updateGoalController, {
      user: { user_id: 7 },
      params: { id: VALID_UUID_1 },
      body: { status: "active", priority: "high", target_currency: "USD" },
    });
    assert.equal(restoreRes.statusCode, 200);
    assert.equal(restoreRes.body.data.status, "active");
    assert.equal(restoreRes.body.data.priority, "high");
    assert.equal(restoreRes.body.data.target_currency, "USD");

    const listRes = await invokeController(listGoalsController, { user: { user_id: 7 } });
    assert.equal(listRes.statusCode, 200);
    assert.equal(listRes.body.data.length, 1);

    const getRes = await invokeController(getGoalController, {
      user: { user_id: 7 },
      params: { id: VALID_UUID_1 },
    });
    assert.equal(getRes.statusCode, 200);
    assert.equal(getRes.body.data.public_id, VALID_UUID_1);

    await assert.rejects(() => invokeController(createGoalController, { user: { user_id: 7 }, body: {} }), {
      statusCode: 400,
    });
    await assert.rejects(
      () =>
        invokeController(updateGoalController, { user: { user_id: 7 }, params: { id: "bad-id" }, body: { name: "X" } }),
      { statusCode: 400 }
    );
  });
});

describe("Goals Phase 3 — Analytics, Pace Reconstruction, Strict Mode & Funding Mix", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("classifies explicit allocate, transfer, and unclassified savings metadata strictly without coercion", () => {
    assert.equal(resolveExplicitSavingsMode(buildAllocateMetadata()), "allocate");
    assert.equal(resolveExplicitSavingsMode(buildExternalTransferMetadata()), "transfer");
    assert.equal(
      resolveExplicitSavingsMode(buildPrimaryTransferMetadata({ transferGroupId: "grp-1", destinationAccountId: 2 })),
      "transfer"
    );
    assert.equal(resolveExplicitSavingsMode({}), "unclassified");
    assert.equal(resolveExplicitSavingsMode(null), "unclassified");
    assert.equal(resolveExplicitSavingsMode({ metadata: {} }), "unclassified");
    assert.equal(resolveExplicitSavingsMode({ metadata: { savings_mode: "other" } }), "unclassified");
  });

  it("validates GET /goals/analytics query parameters strictly and rejects unknown keys", () => {
    const valid = validateGoalAnalyticsQuery({ goal_id: VALID_UUID_1, months: "12", currency: "usd", currency_only: "true" });
    assert.equal(valid.error, undefined);
    assert.equal(valid.value.months, 12);
    assert.equal(valid.value.currency, "USD");
    assert.equal(valid.value.currency_only, true);

    assert.ok(validateGoalAnalyticsQuery({ months: 24 }).error);
    assert.ok(validateGoalAnalyticsQuery({ goal_id: "invalid-uuid" }).error);
    assert.ok(validateGoalAnalyticsQuery({ unexpected_param: "1" }).error);
  });

  it("reconstructs cumulative Savings Pace, undated goals, strict Funding Mix, Dec/Jan boundaries, and FX errors", async () => {
    const now = new Date("2026-03-15T12:00:00.000Z");

    const timedGoal = {
      goal_id: 1,
      public_id: VALID_UUID_1,
      user_id: 7,
      name: "Timed Goal",
      target_amount_minor: 120000,
      target_currency: "INR",
      category_id: 101,
      start_date: "2025-11-01",
      end_date: "2026-10-31",
      priority: "high",
      monthly_plan_minor: 10000,
      icon_key: "Target",
      status: "active",
      category: { category_id: 101, user_id: 7, is_system: false, name: "Goal: Timed", type: "savings" },
      currency: { code: "INR", symbol: "₹", minor_unit: 2 },
    };

    const undatedUsdGoal = {
      goal_id: 2,
      public_id: VALID_UUID_2,
      user_id: 7,
      name: "Flexible USD",
      target_amount_minor: 50000,
      target_currency: "USD",
      category_id: 102,
      start_date: "2025-12-01",
      end_date: null,
      priority: "low",
      monthly_plan_minor: null,
      icon_key: "Plane",
      status: "active",
      category: { category_id: 102, user_id: 7, is_system: false, name: "Goal: USD", type: "savings" },
      currency: { code: "USD", symbol: "$", minor_unit: 2 },
    };

    const seededTxs = [
      // Pre-start contribution must be ignored
      {
        transaction_id: 1,
        user_id: 7,
        category_id: 101,
        amount_minor: 99999,
        currency: "INR",
        type: "savings",
        timestamp: "2025-10-15T10:00:00.000Z",
        accounting_date: null,
        metadata: buildAllocateMetadata(),
      },
      // Dec allocate
      {
        transaction_id: 2,
        user_id: 7,
        category_id: 101,
        amount_minor: 20000,
        currency: "INR",
        type: "savings",
        timestamp: "2025-12-31T20:00:00.000Z",
        accounting_date: null,
        metadata: buildAllocateMetadata(),
      },
      // Jan legacy unclassified metadata (must stay unclassified!)
      {
        transaction_id: 3,
        user_id: 7,
        category_id: 101,
        amount_minor: 10000,
        currency: "INR",
        type: "savings",
        timestamp: "2026-01-10T10:00:00.000Z",
        accounting_date: null,
        metadata: {},
      },
      // Jan transfer primary
      {
        transaction_id: 4,
        user_id: 7,
        category_id: 101,
        amount_minor: 30000,
        currency: "INR",
        type: "savings",
        timestamp: "2026-01-20T10:00:00.000Z",
        accounting_date: null,
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "tg-1", destinationAccountId: 5 }),
      },
      // Mirror leg must be excluded completely
      {
        transaction_id: 5,
        user_id: 7,
        category_id: 101,
        amount_minor: 30000,
        currency: "INR",
        type: "savings",
        timestamp: "2026-01-20T10:00:00.000Z",
        accounting_date: null,
        metadata: buildMirrorTransferMetadata({ transferGroupId: "tg-1", primaryTransactionId: 4 }),
      },
      // USD goal contribution in Mar (USD 100.00 * FX 80 = INR 8,000.00 -> 800000 minor)
      {
        transaction_id: 6,
        user_id: 7,
        category_id: 102,
        amount_minor: 10000,
        currency: "USD",
        type: "savings",
        timestamp: "2026-03-05T10:00:00.000Z",
        accounting_date: null,
        metadata: buildExternalTransferMetadata(),
      },
    ];

    mock.method(Currency, "findByPk", async (code) => ({ code, minor_unit: 2 }));
    mock.method(Currency, "findAll", async () => [
      { code: "INR", minor_unit: 2 },
      { code: "USD", minor_unit: 2 },
    ]);
    mock.method(Goal, "findOne", async ({ where }) =>
      where.user_id === 7
        ? [timedGoal, undatedUsdGoal].find((g) => g.public_id === where.public_id) ?? null
        : null
    );
    mock.method(Goal, "findAll", async ({ where }) => (where.user_id === 7 ? [timedGoal, undatedUsdGoal] : []));
    mock.method(Goal, "count", async () => 1);
    mock.method(Transaction, "findAll", async ({ where }) =>
      seededTxs.filter((tx) => {
        if (tx.user_id !== where.user_id) return false;
        const catFilter = where.category_id;
        if (typeof catFilter === "number") return tx.category_id === catFilter;
        if (catFilter && Array.isArray(catFilter[Op.in])) return catFilter[Op.in].includes(tx.category_id);
        return true;
      })
    );
    mock.method(FXRate, "findOne", async ({ where }) => {
      if (where.base_currency === "USD" && where.target_currency === "INR") {
        return { rate: "80.0" };
      }
      return null;
    });

    const analytics = await getGoalAnalytics(
      7,
      { goal_id: VALID_UUID_1, months: 6, currency: "INR", currency_only: false },
      { now }
    );

    assert.equal(analytics.pace.actual_saved_minor, 60000);
    const detail = await getGoalDetail(7, VALID_UUID_1, { now });
    assert.equal(analytics.pace.actual_saved_minor, detail.progress_minor);
    assert.ok(analytics.pace.even_target_pace_minor > 0);
    assert.equal(analytics.pace.points[analytics.pace.points.length - 1].actual_saved_minor, 60000);

    // Monthly contributions reconcile strictly across allocate, transfer, unclassified & multi-currency FX
    assert.equal(analytics.contributions.months, 6);
    assert.equal(analytics.contributions.series.length, 6);
    assert.equal(analytics.contributions.series[5].is_incomplete, true);
    assert.equal(analytics.contributions.reporting_scope, "fx_converted");
    assert.equal(analytics.contributions.totals.allocated_minor, 20000);
    assert.equal(analytics.contributions.totals.unclassified_minor, 10000);
    assert.equal(analytics.contributions.totals.transferred_minor, 30000 + 800000);
    assert.equal(analytics.contributions.totals.total_minor, 860000);
    assert.equal(analytics.funding_mix.total_minor, 860000);

    // Check undated goal leaves even_target_pace_minor null (never fabricated) + currency_only filters strictly
    const undatedAnalytics = await getGoalAnalytics(
      7,
      { goal_id: VALID_UUID_2, months: 6, currency: "INR", currency_only: true },
      { now }
    );
    assert.equal(undatedAnalytics.pace.even_target_pace_minor, null);
    for (const p of undatedAnalytics.pace.points) {
      assert.equal(p.even_target_pace_minor, null);
    }
    assert.equal(undatedAnalytics.contributions.reporting_scope, "filtered_currency");
    assert.equal(undatedAnalytics.contributions.totals.total_minor, 60000);

    // Zero total currency guard returns 0% shares cleanly without NaN
    const emptyCurrencyAnalytics = await getGoalAnalytics(
      7,
      { goal_id: VALID_UUID_2, months: 6, currency: "JPY", currency_only: true },
      { now }
    );
    assert.equal(emptyCurrencyAnalytics.contributions.totals.total_minor, 0);
    assert.equal(emptyCurrencyAnalytics.funding_mix.allocated_percent, 0);
    assert.equal(emptyCurrencyAnalytics.funding_mix.transferred_percent, 0);

    // Cross-user isolation & invalid query params in controller
    await assert.rejects(() => getGoalAnalytics(999, { goal_id: VALID_UUID_1 }, { now }), { statusCode: 404 });
    await assert.rejects(() => invokeController(getGoalsAnalyticsController, { user: { user_id: 7 }, query: { months: "99" } }), {
      statusCode: 400,
    });

    const controllerOk = await invokeController(getGoalsAnalyticsController, {
      user: { user_id: 7 },
      query: { goal_id: VALID_UUID_1, months: "6" },
    });
    assert.equal(controllerOk.statusCode, 200);
    assert.equal(controllerOk.body.data.focus_goal_id, VALID_UUID_1);

    // Fails loudly (502) when FX rate unavailable during mixed-currency aggregation
    mock.method(FXRate, "findOne", async () => null);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 503, text: async () => "Service Unavailable" });
    try {
      await assert.rejects(
        () => getGoalAnalytics(7, { goal_id: VALID_UUID_1, months: 6, currency: "INR", currency_only: false }, { now }),
        { statusCode: 502 }
      );
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Verify /analytics route is mounted with verifyJWT strictly before /:id param matching
    const layers = goalRoutes.stack.filter((layer) => layer.route);
    const analyticsIdx = layers.findIndex((layer) => layer.route.path === "/analytics");
    const byIdIdx = layers.findIndex((layer) => layer.route.path === "/:id");
    assert.ok(analyticsIdx >= 0 && byIdIdx > analyticsIdx);
    const analyticsHandlers = layers[analyticsIdx].route.stack.map((s) => s.handle);
    assert.ok(analyticsHandlers.includes(verifyJWT));
  });
});
