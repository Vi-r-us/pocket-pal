import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { Op } from "sequelize";
import { Account, Transaction } from "../src/models/index.js";
import {
  getAccountBalanceHistoryAnalytics,
  getSpendingVsRepaymentAnalytics,
} from "../src/services/accountAnalytics.service.js";
import {
  buildMirrorTransferMetadata,
  buildPrimaryTransferMetadata,
} from "../src/utils/savingsTransaction.js";
import { buildAmortizationMetadata } from "../src/utils/amortizationTransaction.js";
import {
  buildRepaymentInflowMetadata,
  buildRepaymentOutflowMetadata,
} from "../src/utils/creditCardTransaction.js";
import {
  validateBalanceHistoryQuery,
  validateSpendingVsRepaymentQuery,
} from "../src/validators/creditCardBilling.validation.js";

function installAnalyticsMocks({ accounts = [], transactions = [] } = {}) {
  mock.method(Account, "findAll", async ({ where } = {}) => {
    return accounts
      .filter((a) => Number(a.user_id) === Number(where?.user_id))
      .map((a) => ({
        ...a,
        get({ plain } = {}) {
          return plain ? { ...a } : { ...a };
        },
      }));
  });

  mock.method(Transaction, "findAll", async ({ where } = {}) => {
    const inIds = where?.account_id?.[Op.in];
    const idSet = new Set(Array.isArray(inIds) ? inIds.map(Number) : accounts.map((a) => Number(a.account_id)));
    return transactions.filter((t) => Number(t.user_id) === Number(where?.user_id) && idSet.has(Number(t.account_id)));
  });
}

describe("Accounts v2 Phase 3 — Financial Analytics & Balance History", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("Validates single-currency analytics parameters strictly", () => {
    assert.ok(validateSpendingVsRepaymentQuery({ months: 5 }).error);
    assert.equal(validateSpendingVsRepaymentQuery({ months: 6, currency_code: "inr" }).value.currency_code, "INR");
    assert.ok(validateBalanceHistoryQuery({ scope: "account" }).error, "account scope requires account_id");
    assert.equal(validateBalanceHistoryQuery({ scope: "portfolio", range: "all" }).error, undefined);
  });

  it("Distinguishes November credit-card purchases from December bank repayments without double-counting internal transfers", async () => {
    const groupId = "11111111-1111-4111-8111-111111111111";
    const savTransferGroup = "22222222-2222-4222-8222-222222222222";

    installAnalyticsMocks({
      accounts: [
        { account_id: 1, user_id: 7, name: "Bank", type: "bank", currency_code: "INR", opening_balance_minor: 5000000, balance_minor: 4500000, include_in_net_worth: true },
        { account_id: 2, user_id: 7, name: "Savings Vault", type: "savings", currency_code: "INR", opening_balance_minor: 1000000, balance_minor: 1500000, include_in_net_worth: true },
        { account_id: 3, user_id: 7, name: "Card", type: "credit_card", currency_code: "INR", opening_balance_minor: 0, balance_minor: -1800000, include_in_net_worth: true },
      ],
      transactions: [
        // Nov: ₹20,000 card purchase + ₹5,000 internal bank->savings transfer (net cash neutral!)
        {
          transaction_id: 101,
          user_id: 7,
          account_id: 3,
          type: "expense",
          amount_minor: 2000000,
          timestamp: "2026-11-18T12:00:00.000Z",
          accounting_date: null,
          metadata: null,
        },
        {
          transaction_id: 102,
          user_id: 7,
          account_id: 1,
          type: "savings",
          amount_minor: 500000,
          timestamp: "2026-11-20T10:00:00.000Z",
          accounting_date: null,
          metadata: buildPrimaryTransferMetadata({ destinationAccountId: 2, transferGroupId: savTransferGroup }),
        },
        {
          transaction_id: 103,
          user_id: 7,
          account_id: 2,
          type: "savings",
          amount_minor: 500000,
          timestamp: "2026-11-20T10:00:00.000Z",
          accounting_date: null,
          metadata: buildMirrorTransferMetadata({
            primaryTransactionId: 102,
            sourceAccountId: 1,
            destinationAccountId: 2,
            transferGroupId: savTransferGroup,
          }),
        },
        // Dec: ₹3,000 card purchase + ₹5,000 bank->card repayment
        {
          transaction_id: 104,
          user_id: 7,
          account_id: 3,
          type: "expense",
          amount_minor: 300000,
          timestamp: "2026-12-02T10:00:00.000Z",
          accounting_date: null,
          metadata: null,
        },
        {
          transaction_id: 105,
          user_id: 7,
          account_id: 1,
          type: "transfer",
          amount_minor: 500000,
          transfer_group_id: groupId,
          timestamp: "2026-12-03T11:00:00.000Z",
          accounting_date: null,
          metadata: buildRepaymentOutflowMetadata({ transferGroupId: groupId, sourceAccountId: 1, destinationAccountId: 3 }),
        },
        {
          transaction_id: 106,
          user_id: 7,
          account_id: 3,
          type: "transfer",
          amount_minor: 500000,
          transfer_group_id: groupId,
          timestamp: "2026-12-03T11:00:00.000Z",
          accounting_date: null,
          metadata: buildRepaymentInflowMetadata({
            transferGroupId: groupId,
            primaryTransactionId: 105,
            sourceAccountId: 1,
            destinationAccountId: 3,
          }),
        },
      ],
    });

    const analytics = await getSpendingVsRepaymentAnalytics(7, {
      currency_code: "INR",
      months: 3,
      end_month: "2026-12",
    });

    const nov = analytics.items.find((m) => m.month === "2026-11");
    const dec = analytics.items.find((m) => m.month === "2026-12");

    assert.equal(nov.net_card_spending_minor, 2000000);
    assert.equal(nov.repayments_minor, 0);
    assert.equal(nov.internal_transfers_minor, 500000);
    assert.equal(nov.bank_non_repayment_outflows_minor, 0, "Internal funding transfer must not inflate bank spending outflow");
    assert.equal(nov.month_end_card_debt_minor, 2000000);
    assert.equal(nov.month_end_net_position_minor, 4000000); // Bank 45k + Savings 15k - Card 20k = 40k

    assert.equal(dec.net_card_spending_minor, 300000);
    assert.equal(dec.repayments_minor, 500000);
    assert.equal(dec.bank_outflows_minor, 500000);
    assert.equal(dec.month_end_card_debt_minor, 1800000);
    assert.equal(dec.month_end_net_position_minor, 3700000); // Bank 40k + Savings 15k - Card 18k = 37k
  });

  it("Reconstructs ledger balance history on actual movement dates across amortized expenses, backdated txs, inactive accounts, drift detection, and mixed currencies", async () => {
    const amortGroup = "33333333-3333-4333-8333-333333333333";

    installAnalyticsMocks({
      accounts: [
        { account_id: 1, user_id: 8, name: "INR Bank", type: "bank", currency_code: "INR", opening_balance_minor: 5000000, balance_minor: 5000000 },
        { account_id: 2, user_id: 8, name: "INR Card", type: "credit_card", currency_code: "INR", opening_balance_minor: 0, balance_minor: -1200000 },
        { account_id: 3, user_id: 8, name: "Inactive Wallet", type: "cash", currency_code: "INR", is_active: false, opening_balance_minor: 200000, balance_minor: 200000 },
        { account_id: 4, user_id: 8, name: "USD Bank", type: "bank", currency_code: "USD", opening_balance_minor: 100000, balance_minor: 100000 },
      ],
      transactions: [
        // 3-month amortized expense on Nov 15: entire ₹12,000 leaves card on Nov 15 (`timestamp`), while budgets use Nov/Dec/Jan `accounting_date`.
        {
          transaction_id: 201,
          user_id: 8,
          account_id: 2,
          type: "expense",
          amount_minor: 400000,
          timestamp: "2026-11-15T10:00:00.000Z",
          accounting_date: "2026-11-01",
          metadata: buildAmortizationMetadata({ groupId: amortGroup, index: 0, count: 3, totalMinor: 1200000, startMonth: "2026-11" }),
        },
        {
          transaction_id: 202,
          user_id: 8,
          account_id: 2,
          type: "expense",
          amount_minor: 400000,
          timestamp: "2026-11-15T10:00:00.000Z",
          accounting_date: "2026-12-01",
          metadata: buildAmortizationMetadata({ groupId: amortGroup, index: 1, count: 3, totalMinor: 1200000, startMonth: "2026-11" }),
        },
        {
          transaction_id: 203,
          user_id: 8,
          account_id: 2,
          type: "expense",
          amount_minor: 400000,
          timestamp: "2026-11-15T10:00:00.000Z",
          accounting_date: "2027-01-01",
          metadata: buildAmortizationMetadata({ groupId: amortGroup, index: 2, count: 3, totalMinor: 1200000, startMonth: "2026-11" }),
        },
      ],
    });

    // Monthly flow preserves both actual charge in Nov (12k) AND attributed expense split across Nov/Dec/Jan (4k each)
    const flow = await getSpendingVsRepaymentAnalytics(8, {
      currency_code: "INR",
      months: 3,
      end_month: "2027-01",
    });
    assert.equal(flow.items.find((x) => x.month === "2026-11").card_purchases_minor, 1200000);
    assert.equal(flow.items.find((x) => x.month === "2026-11").attributed_expense_minor, 400000);
    assert.equal(flow.items.find((x) => x.month === "2026-12").attributed_expense_minor, 400000);
    assert.equal(flow.items.find((x) => x.month === "2027-01").attributed_expense_minor, 400000);

    // Card Balance History drops full ₹12,000 on 2026-11-15 (actual movement date!)
    const cardHist = await getAccountBalanceHistoryAnalytics(8, {
      scope: "account",
      account_id: 2,
      range: "1m",
      as_of: "2026-11-30",
    });
    assert.equal(cardHist.is_reconciled_to_current_balance, true);
    assert.equal(cardHist.history_status, "ok");
    const nov14 = cardHist.points.find((p) => p.date === "2026-11-14");
    const nov15 = cardHist.points.find((p) => p.date === "2026-11-15");
    assert.equal(nov14.balance_minor, 0);
    assert.equal(nov15.balance_minor, -1200000);

    // Portfolio currency isolation (never sums INR + USD!) and inactive inclusion toggle
    const inrPortAll = await getAccountBalanceHistoryAnalytics(8, {
      scope: "portfolio",
      currency_code: "INR",
      range: "1m",
      include_inactive: true,
      as_of: "2026-11-30",
    });
    assert.equal(inrPortAll.currency_code, "INR");
    assert.equal(inrPortAll.multi_currency_scope_active, true);
    assert.equal(inrPortAll.summary.end_balance_minor, 4000000); // 50k INR bank + 2k inactive cash - 12k card

    const usdPort = await getAccountBalanceHistoryAnalytics(8, {
      scope: "portfolio",
      currency_code: "USD",
      range: "1m",
      as_of: "2026-11-30",
    });
    assert.equal(usdPort.history_status, "flat_opening_only");
    assert.equal(usdPort.summary.end_balance_minor, 100000);
  });

  it("Detects un-reconciled stored balance drift honestly via partial_drift history_status", async () => {
    installAnalyticsMocks({
      accounts: [
        { account_id: 9, user_id: 12, name: "Drifted Bank", type: "bank", currency_code: "USD", opening_balance_minor: 100000, balance_minor: 150000 },
      ],
      transactions: [],
    });

    const hist = await getAccountBalanceHistoryAnalytics(12, {
      scope: "account",
      account_id: 9,
      range: "1m",
      as_of: "2026-12-01",
    });
    assert.equal(hist.is_reconciled_to_current_balance, false);
    assert.equal(hist.history_status, "partial_drift");
    assert.equal(hist.drift_minor, 50000);
  });

  it("Filters inactive and include_in_net_worth=false accounts when net_worth_only=true while keeping default behavior unchanged", async () => {
    const defaultValidation = validateBalanceHistoryQuery({});
    assert.equal(defaultValidation.error, undefined);
    assert.equal(defaultValidation.value.net_worth_only, false);

    const optInValidation = validateBalanceHistoryQuery({
      scope: "portfolio",
      range: "6m",
      net_worth_only: "true",
    });
    assert.equal(optInValidation.error, undefined);
    assert.equal(optInValidation.value.net_worth_only, true);

    installAnalyticsMocks({
      accounts: [
        {
          account_id: 1,
          user_id: 15,
          name: "Primary Bank",
          type: "bank",
          currency_code: "INR",
          is_active: true,
          include_in_net_worth: true,
          opening_balance_minor: 500000,
          balance_minor: 500000,
        },
        {
          account_id: 2,
          user_id: 15,
          name: "Business Escrow (Excluded)",
          type: "savings",
          currency_code: "INR",
          is_active: true,
          include_in_net_worth: false,
          opening_balance_minor: 300000,
          balance_minor: 300000,
        },
        {
          account_id: 3,
          user_id: 15,
          name: "Closed Wallet",
          type: "cash",
          currency_code: "INR",
          is_active: false,
          include_in_net_worth: true,
          opening_balance_minor: 100000,
          balance_minor: 100000,
        },
      ],
      transactions: [],
    });

    const defaultPortfolio = await getAccountBalanceHistoryAnalytics(15, {
      scope: "portfolio",
      currency_code: "INR",
      range: "1m",
      as_of: "2026-12-10",
    });
    assert.equal(defaultPortfolio.summary.end_balance_minor, 900000);

    const netWorthOnlyPortfolio = await getAccountBalanceHistoryAnalytics(15, {
      scope: "portfolio",
      currency_code: "INR",
      range: "1m",
      net_worth_only: true,
      as_of: "2026-12-10",
    });
    assert.equal(netWorthOnlyPortfolio.summary.end_balance_minor, 500000);
  });
});
