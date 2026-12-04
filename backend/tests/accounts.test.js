import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { sequelize } from "../src/db/sequelize.js";
import { Account, Log, Transaction } from "../src/models/index.js";
import {
  fetchAccounts,
  reconcileAccountBalance,
  updateAccount,
} from "../src/services/account.service.js";
import {
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
} from "../src/utils/savingsTransaction.js";
import { validateFetchAccounts } from "../src/validators/account.validation.js";

describe("accounts v2 Phase 1 backend query and reconciliation invariants", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("validates include_in_net_worth query parameter alongside existing fetch filters", () => {
    const validTrue = validateFetchAccounts({ include_in_net_worth: "true", is_active: "true" });
    assert.equal(validTrue.error, undefined);
    assert.equal(validTrue.value.include_in_net_worth, true);
    assert.equal(validTrue.value.is_active, true);

    const validFalse = validateFetchAccounts({ include_in_net_worth: false });
    assert.equal(validFalse.error, undefined);
    assert.equal(validFalse.value.include_in_net_worth, false);

    const invalid = validateFetchAccounts({ include_in_net_worth: "not-a-bool" });
    assert.ok(invalid.error);
  });

  it("enforces ownership scoping and include_in_net_worth in fetchAccounts for full-list and paginated queries", async () => {
    const capturedCalls = [];

    mock.method(Account, "findAll", async (options) => {
      capturedCalls.push({ kind: "findAll", where: options.where });
      return [{ account_id: 1, name: "Bank 1", include_in_net_worth: true }];
    });

    mock.method(Account, "findAndCountAll", async (options) => {
      capturedCalls.push({ kind: "findAndCountAll", where: options.where, limit: options.limit });
      return { rows: [], count: 0 };
    });

    const fullList = await fetchAccounts(42, { is_active: true, include_in_net_worth: true });
    assert.equal(Array.isArray(fullList), true);
    assert.deepEqual(capturedCalls[0], {
      kind: "findAll",
      where: { user_id: 42, is_active: true, include_in_net_worth: true },
    });

    const paginated = await fetchAccounts(42, {
      include_in_net_worth: false,
      page: 1,
      limit: 20,
      sort_by: "updated_at",
      sort_order: "desc",
    });
    assert.equal(paginated.total, 0);
    assert.deepEqual(capturedCalls[1], {
      kind: "findAndCountAll",
      where: { user_id: 42, include_in_net_worth: false },
      limit: 20,
    });
  });

  it("preserves opening-balance delta propagation and ownership guards in updateAccount", async () => {
    const foreignAccount = { account_id: 5, user_id: 99 };
    mock.method(Account, "findByPk", async () => foreignAccount);

    await assert.rejects(
      () => updateAccount(42, 5, { name: "Renamed" }),
      (error) => error.statusCode === 403
    );

    mock.restoreAll();

    let savedPayload = null;
    const ownedAccount = {
      account_id: 5,
      user_id: 42,
      name: "Savings",
      opening_balance_minor: 100000,
      balance_minor: 125000,
      async update(payload) {
        savedPayload = payload;
        Object.assign(this, payload);
      },
    };

    mock.method(Account, "findByPk", async () => ownedAccount);
    mock.method(Log, "create", async () => ({}));

    await updateAccount(42, 5, { opening_balance_minor: 115000 });
    assert.equal(savedPayload.opening_balance_minor, 115000);
    assert.equal(savedPayload.balance_minor, 140000);
  });

  it("reconciles credit-card negative liability ledger safely from opening balance and recorded movements", async () => {
    let updatedBalance = null;
    const cardAccount = {
      account_id: 8,
      type: "credit_card",
      opening_balance_minor: -500000,
      balance_minor: -999999,
      async update(payload) {
        updatedBalance = payload.balance_minor;
        this.balance_minor = payload.balance_minor;
      },
    };

    mock.method(sequelize, "transaction", async (cb) => cb({ LOCK: { UPDATE: "UPDATE" } }));
    mock.method(Account, "findOne", async () => cardAccount);
    mock.method(Transaction, "findAll", async () => [
      { type: "expense", amount_minor: 200000, metadata: null },
      { type: "expense", amount_minor: 50000, metadata: null },
      {
        type: "savings",
        amount_minor: 300000,
        metadata: buildMirrorTransferMetadata({ transferGroupId: "repay-1", primaryTransactionId: 1 }),
      },
      {
        type: "savings",
        amount_minor: 10000,
        metadata: buildPrimaryTransferMetadata({ transferGroupId: "cashadv-1", destinationAccountId: 2 }),
      },
    ]);
    mock.method(Log, "create", async () => ({}));

    const result = await reconcileAccountBalance(42, 8);
    assert.equal(result.adjusted, true);
    assert.equal(result.computed_balance_minor, -460000);
    assert.equal(updatedBalance, -460000);
  });
});
