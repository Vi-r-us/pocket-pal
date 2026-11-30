import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  escapeCsvCell,
  formatCsvAmountExact,
  serializeTransactionsToCsv,
} from "../src/utils/transactionCsv.js";
import {
  MAX_BULK_IDS,
  validateBulkCategory,
  validateBulkDelete,
  validateBulkPreview,
  validateExportTransactions,
} from "../src/validators/transaction.validation.js";

describe("transactionCsv serialization and bulk validators", () => {
  it("formats exact decimal amounts across currency minor units without float drift", () => {
    assert.equal(formatCsvAmountExact(228050, 2, "expense"), "-2280.50");
    assert.equal(formatCsvAmountExact(150000, 2, "income"), "1500.00");
    assert.equal(formatCsvAmountExact(50000, 2, "savings"), "500.00");
    assert.equal(formatCsvAmountExact(12500, 0, "expense"), "-12500");
    assert.equal(formatCsvAmountExact(10005, 3, "income"), "10.005");
    assert.equal(formatCsvAmountExact("900719925474099312", 2, "income"), "9007199254740993.12");
  });

  it("escapes quotes, commas, newlines, Unicode, and neutralizes spreadsheet formula injection", () => {
    assert.equal(escapeCsvCell('Coffee, "Blue Tokai"'), '"Coffee, ""Blue Tokai"""');
    assert.equal(escapeCsvCell("=cmd|'/C calc'!A0"), '"\'=cmd|\'\'/C calc\'!A0"'.replace("''", "'"));
    assert.equal(escapeCsvCell("=SUM(A1:A2)"), '"\'=SUM(A1:A2)"');
    assert.equal(escapeCsvCell("+123"), '"\'+123"');
    assert.equal(escapeCsvCell("-456"), '"\'-456"');
    assert.equal(escapeCsvCell("@HYPERLINK"), '"\'@HYPERLINK"');
    assert.equal(escapeCsvCell("\t=1+1"), '"\'\t=1+1"');
    assert.equal(escapeCsvCell("-2280.50", { numeric: true }), '"-2280.50"');
  });

  it("serializes transactions with UTF-8 BOM, formatted notes, metadata details, and empty fields", () => {
    const csv = serializeTransactionsToCsv(
      [
        {
          transaction_id: 265,
          timestamp: "2026-11-28T14:35:00.000Z",
          type: "expense",
          description: '=Groceries, "Zepto" 🛒',
          account: { name: "Bank Account 1" },
          category: { name: "Groceries" },
          amount_minor: 228000,
          currency: "INR",
          source: "manual",
          notes: "**Weekly restock**\n1. Milk — 2 packets\n2. Bread — 1 loaf",
          metadata: {
            amortization: { group_id: "grp-1", index: 0, count: 6 },
          },
          accounting_date: "2026-11-01",
        },
        {
          transaction_id: 266,
          timestamp: "2026-11-29T09:00:00.000Z",
          type: "savings",
          description: "Vault Save",
          account: { name: "Checking" },
          category: { name: "Emergency Fund" },
          amount_minor: 500000,
          currency: "JPY",
          source: "manual",
          notes: null,
          metadata: { savings_mode: "transfer", transfer_leg: "primary", destination_account_id: 2 },
          accounting_date: null,
        },
      ],
      {
        minorUnitByCurrency: new Map([
          ["INR", 2],
          ["JPY", 0],
        ]),
        accountNameMap: new Map([[2, "High Yield Vault"]]),
      }
    );

    assert.ok(csv.startsWith("\uFEFF"));
    assert.ok(csv.includes('"\'=Groceries, ""Zepto"" 🛒"'));
    assert.ok(csv.includes('"-2280.00"'));
    assert.ok(csv.includes('"500000"'));
    assert.ok(csv.includes('"Weekly restock\n\nMilk — 2 packets\nBread — 1 loaf"'));
    assert.ok(csv.includes('"Spread slice 1/6 | Budget date 2026-11-01"'));
    assert.ok(csv.includes('"Internal transfer to High Yield Vault"'));
    assert.ok(csv.includes("\r\n"));
  });

  it("validates bulk preview, category, delete, and export scopes strictly", () => {
    assert.equal(
      validateBulkPreview({ scope: { mode: "ids", transaction_ids: [1, 2, 3] } }).error,
      undefined
    );
    assert.equal(
      validateBulkCategory({
        scope: { mode: "filter", filters: { type: "expense", q: "milk" }, exclude_ids: [9], expected_total: 12 },
        category_id: 4,
      }).error,
      undefined
    );
    assert.equal(
      validateBulkDelete({
        scope: { mode: "ids", transaction_ids: [10] },
      }).error,
      undefined
    );
    assert.equal(
      validateExportTransactions({
        scope: { mode: "filter", filters: {} },
        sort_by: "amount_minor",
        sort_order: "asc",
      }).error,
      undefined
    );

    assert.ok(validateBulkPreview({ scope: { mode: "ids", transaction_ids: [] } }).error);
    assert.ok(
      validateBulkDelete({
        scope: {
          mode: "ids",
          transaction_ids: Array.from({ length: MAX_BULK_IDS + 1 }, (_, i) => i + 1),
        },
      }).error
    );
    assert.ok(
      validateBulkCategory({
        scope: { mode: "filter", filters: {} },
        category_id: 3,
      }).error
    );
    assert.ok(
      validateBulkDelete({
        scope: { mode: "filter", filters: { date_from: "2026-12-31", date_to: "2026-12-01" }, expected_total: 2 },
      }).error
    );
  });
});
