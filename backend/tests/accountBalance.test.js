import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import {
  computeBalanceFromTransactions,
  getBalanceDelta,
  getBalanceDeltaFromTransaction,
  normalizeTransactionType,
} from "../src/utils/accountBalance.js";
import {
  buildAllocateMetadata,
  buildExternalTransferMetadata,
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
  isExternalTransferSavings,
  isInternalTransferSavings,
  isPrimarySavingsContribution,
} from "../src/utils/savingsTransaction.js";
import { buildAmortizationMetadata, getAmortizationGroupId } from "../src/utils/amortizationTransaction.js";
import { sequelize } from "../src/db/sequelize.js";
import { Account, Log, Transaction } from "../src/models/index.js";
import { reconcileAccountBalance, reconcileAllAccountBalances } from "../src/services/account.service.js";

describe("accountBalance and transaction metadata utilities", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("normalizes legacy deposit/withdrawal types and computes signed deltas", () => {
    assert.equal(normalizeTransactionType("DEPOSIT"), "income");
    assert.equal(normalizeTransactionType("withdrawal"), "expense");
    assert.equal(getBalanceDelta("income", 5000), 5000);
    assert.equal(getBalanceDelta("deposit", 2500), 2500);
    assert.equal(getBalanceDelta("expense", 1200), -1200);
    assert.equal(getBalanceDelta("withdrawal", 800), -800);
  });

  it("handles savings allocate vs internal/external transfer legs", () => {
    const allocateMeta = buildAllocateMetadata();
    const externalMeta = buildExternalTransferMetadata();
    const primaryMeta = buildPrimaryTransferMetadata({ transferGroupId: "grp-1", destinationAccountId: 20 });
    const mirrorMeta = buildMirrorTransferMetadata({ transferGroupId: "grp-1", primaryTransactionId: 99 });

    assert.equal(getBalanceDelta("savings", 10000, { metadata: allocateMeta }), 0);
    assert.equal(getBalanceDelta("savings", 10000, { metadata: externalMeta }), -10000);
    assert.equal(getBalanceDelta("savings", 10000, { metadata: primaryMeta }), -10000);
    assert.equal(getBalanceDelta("savings", 10000, { metadata: mirrorMeta }), 10000);

    assert.equal(isExternalTransferSavings({ metadata: externalMeta }), true);
    assert.equal(isInternalTransferSavings({ metadata: primaryMeta }), true);
    assert.equal(isPrimarySavingsContribution({ metadata: primaryMeta }), true);
    assert.equal(isPrimarySavingsContribution({ metadata: mirrorMeta }), false);
  });

  it("computes account balance from opening balance plus mixed transaction deltas", () => {
    const txs = [
      { type: "income", amount_minor: 50000, metadata: null },
      { type: "expense", amount_minor: 12500, metadata: null },
      { type: "savings", amount_minor: 8000, metadata: buildAllocateMetadata() },
      { type: "savings", amount_minor: 5000, metadata: buildPrimaryTransferMetadata({ transferGroupId: "g1", destinationAccountId: 2 }) },
      {
        type: "savings",
        amount_minor: 3000,
        metadata: buildMirrorTransferMetadata({ transferGroupId: "g2", primaryTransactionId: 1 }),
        get() {
          return { type: this.type, amount_minor: this.amount_minor, metadata: this.metadata };
        },
      },
    ];

    assert.equal(getBalanceDeltaFromTransaction(txs[4]), 3000);
    assert.equal(computeBalanceFromTransactions(10000, txs), 45500);
  });

  it("builds and reads amortization metadata", () => {
    const meta = buildAmortizationMetadata({
      groupId: "amort-1",
      index: 0,
      count: 3,
      totalMinor: 1000,
      startMonth: "2026-07",
    });

    assert.equal(getAmortizationGroupId(meta), "amort-1");
    assert.equal(getAmortizationGroupId({ metadata: meta }), "amort-1");
    assert.equal(getAmortizationGroupId({ metadata: {} }), null);
  });

  it("reconciles drifted account balance from opening balance and transactions", async () => {
    let updatedBalance = null;
    const mockAccount = {
      account_id: 7,
      opening_balance_minor: 10000,
      balance_minor: 9999,
      async update(payload) {
        updatedBalance = payload.balance_minor;
        this.balance_minor = payload.balance_minor;
      },
    };

    mock.method(sequelize, "transaction", async (cb) => cb({ LOCK: { UPDATE: "UPDATE" } }));
    mock.method(Account, "findOne", async () => mockAccount);
    mock.method(Account, "findAll", async () => [{ account_id: 7 }]);
    mock.method(Transaction, "findAll", async () => [
      { type: "income", amount_minor: 5000, metadata: null },
      { type: "expense", amount_minor: 2000, metadata: null },
    ]);
    mock.method(Log, "create", async () => ({}));

    const result = await reconcileAccountBalance(1, 7);
    assert.equal(result.adjusted, true);
    assert.equal(result.previous_balance_minor, 9999);
    assert.equal(result.computed_balance_minor, 13000);
    assert.equal(updatedBalance, 13000);

    const allResult = await reconcileAllAccountBalances(1);
    assert.equal(allResult.accounts_checked, 1);
    assert.equal(allResult.accounts_adjusted, 0);
  });
});
