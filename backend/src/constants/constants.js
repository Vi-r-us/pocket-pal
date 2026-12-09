// Name of the database
export const DB_NAME = "pocket_pal_db";
// Valid category types
export const VALID_CATEGORY_TYPES = ["expense", "income", "savings"];
// Valid account types
export const VALID_ACCOUNT_TYPES = ["bank", "cash", "savings", "credit_card"];
// Valid funding account types for Phase 2 credit-card repayments
export const VALID_CREDIT_CARD_FUNDING_ACCOUNT_TYPES = ["bank", "savings"];

// Generic transaction creation input types
export const VALID_TRANSACTION_TYPES = ["income", "expense", "savings"];
export const VALID_TRANSACTION_TYPE_INPUTS = [...VALID_TRANSACTION_TYPES, "deposit", "withdrawal"];

// All canonical and legacy types permitted in persisted ledger rows and read filters
export const VALID_LEDGER_TRANSACTION_TYPES = [...VALID_TRANSACTION_TYPE_INPUTS, "transfer", "refund"];

export const TRANSACTION_TYPE_NORMALIZATION_MAP = {
  deposit: "income",
  withdrawal: "expense",
  income: "income",
  expense: "expense",
  savings: "savings",
  transfer: "transfer",
  refund: "refund",
};

// Server-managed metadata keys that generic transaction mutations cannot forge
export const RESERVED_INTERNAL_METADATA_KEYS = [
  "transfer_kind",
  "transfer_leg",
  "transfer_role",
  "transfer_group_id",
  "primary_transaction_id",
  "refund_of_transaction_id",
  "refund_mode",
  "source_account_id",
  "destination_account_id",
  "amortization",
];

// Valid transaction sources
export const VALID_TRANSACTION_SOURCES = ["manual", "recurring", "transfer", "external"];

// Budget FX conversion policy: "period_end" (use last day of month) or "transaction_date"
export const BUDGET_FX_AS_OF = process.env.BUDGET_FX_AS_OF || "period_end";

// Goal statuses, priorities, and derived health states
export const GOAL_STATUSES = ["active", "archived"];
export const GOAL_PRIORITIES = ["high", "medium", "low"];
export const GOAL_HEALTH_STATUSES = ["completed", "on_track", "needs_attention", "not_started", "archived"];
