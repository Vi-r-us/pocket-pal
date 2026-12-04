import { getAmortizationGroupId } from "./amortizationTransaction.js";
import { TRANSFER_KIND_CREDIT_CARD_REPAYMENT, TRANSFER_ROLE_REPAYMENT_OUTFLOW } from "./creditCardTransaction.js";
import { getTransactionMetadata } from "./savingsTransaction.js";
import { notesToPlainText } from "./transactionNotes.js";

const CSV_HEADERS = [
  "Transaction ID",
  "Date",
  "Time",
  "Type",
  "Description",
  "Account",
  "Category",
  "Amount",
  "Currency",
  "Source",
  "Notes",
  "Financial Detail",
];

const FORMULA_TRIGGER_REGEX = /^[\s\u00A0]*[=+\-@]/;
const STRICT_NUMERIC_REGEX = /^-?\d+(?:\.\d+)?$/;

/**
 * Format signed integer minor units into an exact decimal string using BigInt arithmetic
 * so large values never lose precision through floating-point division.
 */
function formatCsvAmountExact(amountMinor, minorUnit = 2, type = "expense", metadata = null) {
  const normalizedMinorUnit = Number.isInteger(Number(minorUnit)) && Number(minorUnit) >= 0 ? Number(minorUnit) : 2;
  const raw = String(amountMinor ?? 0).trim();
  const parsed = /^-?\d+$/.test(raw) ? BigInt(raw) : 0n;
  const absVal = parsed < 0n ? -parsed : parsed;
  const normalizedType = String(type || "").toLowerCase();
  const meta = getTransactionMetadata({ metadata });
  const isOutflowTransfer =
    normalizedType === "transfer" &&
    (meta.transfer_role === TRANSFER_ROLE_REPAYMENT_OUTFLOW || meta.transfer_leg === "primary");
  const isNegative = (normalizedType === "expense" || isOutflowTransfer) && absVal > 0n;
  const sign = isNegative ? "-" : "";

  if (normalizedMinorUnit === 0) {
    return `${sign}${absVal.toString()}`;
  }

  const scale = 10n ** BigInt(normalizedMinorUnit);
  const whole = absVal / scale;
  const frac = (absVal % scale).toString().padStart(normalizedMinorUnit, "0");
  return `${sign}${whole.toString()}.${frac}`;
}

/**
 * Neutralize spreadsheet formula payloads while preserving numeric fields and escaping RFC 4180 quotes.
 */
function escapeCsvCell(value, { numeric = false } = {}) {
  let text = String(value ?? "");

  if (numeric && STRICT_NUMERIC_REGEX.test(text.trim())) {
    text = text.trim();
  } else if (FORMULA_TRIGGER_REGEX.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

function formatUtcDateParts(timestamp) {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return { datePart: "", timePart: "" };
  }
  const iso = date.toISOString();
  return {
    datePart: iso.slice(0, 10),
    timePart: `${iso.slice(11, 19)} UTC`,
  };
}

function buildFinancialDetailSummary(row, accountNameMap = new Map()) {
  const details = [];
  const meta = getTransactionMetadata(row);
  const normalizedType = String(row.type || "").toLowerCase();

  if (normalizedType === "transfer" && meta.transfer_kind === TRANSFER_KIND_CREDIT_CARD_REPAYMENT) {
    if (meta.transfer_role === TRANSFER_ROLE_REPAYMENT_OUTFLOW) {
      const cardName = meta.destination_account_id != null ? accountNameMap.get(Number(meta.destination_account_id)) : null;
      details.push(
        cardName
          ? `Credit card repayment to ${cardName}`
          : `Credit card repayment to Account #${meta.destination_account_id ?? ""}`.trim()
      );
    } else {
      const sourceName = meta.source_account_id != null ? accountNameMap.get(Number(meta.source_account_id)) : null;
      details.push(
        sourceName
          ? `Credit card repayment from ${sourceName}`
          : `Credit card repayment from Account #${meta.source_account_id ?? ""}`.trim()
      );
    }
  } else if (normalizedType === "refund") {
    if (meta.refund_of_transaction_id != null) {
      details.push(`Contra-expense refund (purchase #${meta.refund_of_transaction_id})`);
    } else {
      details.push("Contra-expense refund");
    }
  }

  if (normalizedType === "savings") {
    if (meta.savings_mode === "transfer") {
      if (meta.transfer_leg === "mirror") {
        details.push("Internal transfer in");
      } else if (meta.destination_account_id != null) {
        const destName = accountNameMap.get(Number(meta.destination_account_id));
        details.push(
          destName ? `Internal transfer to ${destName}` : `Internal transfer to Account #${meta.destination_account_id}`
        );
      } else {
        details.push("External savings transfer");
      }
    } else {
      details.push("Allocated on account");
    }
  }

  const amortizationGroupId = getAmortizationGroupId(meta);
  if (amortizationGroupId && meta.amortization) {
    const idx = Number(meta.amortization.index ?? 0) + 1;
    const count = Number(meta.amortization.count ?? 1);
    details.push(`Spread slice ${idx}/${count}`);
  }

  if (row.accounting_date) {
    details.push(`Budget date ${String(row.accounting_date).slice(0, 10)}`);
  }

  return details.join(" | ");
}

/**
 * Serialize transaction records into UTF-8 BOM RFC 4180 CSV with formula neutralization.
 */
function serializeTransactionsToCsv(rows, { minorUnitByCurrency = new Map(), accountNameMap = new Map() } = {}) {
  const headerLine = CSV_HEADERS.map((cell) => escapeCsvCell(cell)).join(",");

  const dataLines = (rows || []).map((row) => {
    const currencyCode = String(row.currency || "USD")
      .trim()
      .toUpperCase();
    const minorUnit = minorUnitByCurrency.get(currencyCode) ?? 2;
    const { datePart, timePart } = formatUtcDateParts(row.timestamp);
    const amountString = formatCsvAmountExact(row.amount_minor, minorUnit, row.type, row.metadata);
    const plainNotes = row.notes ? notesToPlainText(row.notes) : "";
    const detailSummary = buildFinancialDetailSummary(row, accountNameMap);

    const cells = [
      { value: row.transaction_id, numeric: true },
      { value: datePart, numeric: false },
      { value: timePart, numeric: false },
      { value: row.type, numeric: false },
      { value: row.description ?? "", numeric: false },
      { value: row.account?.name ?? "", numeric: false },
      { value: row.category?.name ?? "", numeric: false },
      { value: amountString, numeric: true },
      { value: currencyCode, numeric: false },
      { value: row.source ?? "", numeric: false },
      { value: plainNotes, numeric: false },
      { value: detailSummary, numeric: false },
    ];

    return cells.map((cell) => escapeCsvCell(cell.value, { numeric: cell.numeric })).join(",");
  });

  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

export {
  CSV_HEADERS,
  buildFinancialDetailSummary,
  escapeCsvCell,
  formatCsvAmountExact,
  formatUtcDateParts,
  serializeTransactionsToCsv,
};
