import type { ApiEnvelope } from "@/types/api"

export type AccountType = "bank" | "cash" | "savings" | "credit_card"

export type AccountSortBy =
  | "name"
  | "type"
  | "balance_minor"
  | "display_order"
  | "created_at"
  | "updated_at"
export type SortOrder = "asc" | "desc"

export type AccountCurrency = {
  code: string
  name: string
  symbol: string
  minor_unit: number
}

export type AccountListItem = {
  account_id: number
  name: string
  type: AccountType
  currency_code: string
  balance_minor: number | string
  opening_balance_minor: number | string
  institution_name?: string | null
  account_number_last4?: string | null
  notes?: string | null
  include_in_net_worth?: boolean
  display_order?: number
  icon_key?: string | null
  credit_limit_minor?: number | string | null
  statement_day?: number | null
  payment_due_day?: number | null
  is_active: boolean
  created_at?: string
  updated_at?: string
  currency?: AccountCurrency | null
  outstanding_debt_minor?: number
  overpayment_credit_minor?: number
  available_credit_minor?: number | null
  utilization_pct?: number | null
  is_over_limit?: boolean
}

export type AccountsListData = {
  items: AccountListItem[]
  page: number
  limit: number
  total: number
  totalPages: number
}

export type AccountsQueryParams = {
  q?: string
  type?: AccountType
  is_active?: boolean
  include_in_net_worth?: boolean
  page?: number
  limit?: number
  sort_by?: AccountSortBy
  sort_order?: SortOrder
}

export type UpsertAccountPayload = {
  name: string
  type: AccountType
  currency_code: string
  institution_name?: string | null
  account_number_last4?: string | null
  opening_balance_minor?: number
  notes?: string | null
  include_in_net_worth?: boolean
  display_order?: number
  icon_key?: string | null
  credit_limit_minor?: number | null
  statement_day?: number | null
  payment_due_day?: number | null
  is_active?: boolean
}

export type ApiSuccess<T> = ApiEnvelope<T>

export type AccountBalanceSyncResult = {
  account_id: number
  opening_balance_minor: number
  previous_balance_minor: number
  computed_balance_minor: number
  adjusted: boolean
  transaction_count: number
}

export type AccountBalanceSyncAllResult = {
  accounts_checked: number
  accounts_adjusted: number
  results: AccountBalanceSyncResult[]
}

export type CreditCardDerivedMetrics = {
  outstanding_debt_minor: number
  overpayment_credit_minor: number
  credit_limit_minor: number | null
  available_credit_minor: number | null
  utilization_pct: number | null
  is_over_limit: boolean
}

export type CardRepaymentAllocationMode = "auto_oldest" | "statement" | "unallocated"

export type StatementLifecycleStatus =
  | "unpaid"
  | "partial"
  | "paid"
  | "overdue"
  | "over_allocated_review"

export type StatementReconciliationStatus = "reconciled" | "mismatch"

export type CreditCardStatement = {
  statement_id: number
  user_id: number
  account_id: number
  currency_code: string
  period_start: string
  period_end: string
  statement_date: string
  due_date: string
  billed_amount_minor: number
  minimum_due_minor: number | null
  paid_amount_minor: number
  remaining_amount_minor: number
  over_allocated_minor: number
  minimum_due_remaining_minor: number | null
  minimum_satisfied: boolean | null
  status: StatementLifecycleStatus
  days_until_due: number
  is_paid: boolean
  is_overdue: boolean
  is_due_today: boolean
  is_due_soon: boolean
  ledger_cycle_purchases_minor: number
  ledger_cycle_refunds_minor: number
  ledger_cycle_net_minor: number
  ledger_cycle_tx_count: number
  discrepancy_minor: number
  reconciliation_status: StatementReconciliationStatus
  discrepancy_direction: "matched" | "statement_higher" | "statement_lower"
  discrepancy_reasons: string[]
  discrepancy_explanation: string
  allocation_count: number
  source: string
  notes: string | null
  account_name?: string
  account_number_last4?: string | null
  credit_limit_minor?: number | string | null
  created_at?: string
  updated_at?: string
}

export type CreditCardBillingSummary = {
  as_of_date: string
  statement_count: number
  open_statements_count: number
  outstanding_debt_minor: number
  overpayment_credit_minor: number
  raw_open_statements_remaining_minor: number
  total_unpaid_billed_minor: number
  effective_billed_debt_minor: number
  total_minimum_due_remaining_minor: number
  unbilled_purchases_minor: number
  unbilled_refunds_minor: number
  unbilled_raw_net_minor: number
  unbilled_activity_minor: number
  unbilled_refund_credit_minor: number
  discrepancy_or_unassigned_debt_minor: number
  has_overdue_statement: boolean
  has_partial_statement: boolean
  has_statement_discrepancy: boolean
  latest_statement: CreditCardStatement | null
  upcoming_due: CreditCardStatement | null
  unpaid_statements: CreditCardStatement[]
}

export type BillingInsightItem = {
  id: string
  severity: "danger" | "warning" | "info"
  currency_code: string
  account_id: number | null
  statement_id: number | null
  amount_minor: number
  title: string
  detail: string
}

export type CreditCardSummaryData = {
  card: AccountListItem
  derived_metrics: CreditCardDerivedMetrics
  funding_accounts: AccountListItem[]
  summary: {
    purchases_count: number
    purchases_minor: number
    refunds_count: number
    refunds_minor: number
    repayments_count: number
    repayments_minor: number
    total_activity_count: number
  }
  billing_summary?: CreditCardBillingSummary
  latest_statement?: CreditCardStatement | null
  unpaid_statements?: CreditCardStatement[]
  upcoming_due?: CreditCardStatement | null
  insights?: BillingInsightItem[]
}

export type CardRepaymentPayload = {
  source_account_id: number
  amount_minor: number
  description?: string
  notes?: string | null
  timestamp?: string
  accounting_date?: string | null
  allow_overpayment?: boolean
  allocation_mode?: CardRepaymentAllocationMode
  statement_id?: number | null
}

export type RepaymentAllocationSummaryItem = {
  allocation_id?: number
  statement_id: number
  period_start: string
  period_end: string
  due_date: string
  allocated_amount_minor: number
  remaining_before_minor: number
  remaining_after_minor: number
  allocation_source: string
}

export type CardRepaymentResult = {
  repayment_group_id: string
  source_transaction: {
    transaction_id: number
    account_id: number
    amount_minor: number | string
    currency: string
    type: string
    timestamp: string
    description: string
    metadata: Record<string, unknown> | null
  }
  card_transaction: {
    transaction_id: number
    account_id: number
    amount_minor: number | string
    currency: string
    type: string
    timestamp: string
    description: string
    metadata: Record<string, unknown> | null
  }
  source_account: AccountListItem
  card_account: AccountListItem
  allocation_summary?: {
    allocation_mode: CardRepaymentAllocationMode
    allocated_total_minor: number
    unallocated_minor: number
    allocations: RepaymentAllocationSummaryItem[]
  }
  idempotent_replay: boolean
}

export type CardStatementsListData = {
  card: AccountListItem
  billing_summary: CreditCardBillingSummary
  latest_statement: CreditCardStatement | null
  upcoming_due: CreditCardStatement | null
  items: CreditCardStatement[]
  insights: BillingInsightItem[]
}

export type StatementCyclePreviewCheckData = {
  card_account_id: number
  currency_code: string
  period_start: string
  period_end: string
  has_overlap_conflict: boolean
  conflicting_statement: {
    statement_id: number
    period_start: string
    period_end: string
  } | null
  purchases_minor: number
  refunds_minor: number
  repayments_in_cycle_minor: number
  ledger_cycle_net_minor: number
  tx_count: number
  prior_open_remaining_minor: number
  billed_amount_minor: number
  discrepancy_minor: number
  reconciliation_status: StatementReconciliationStatus
  discrepancy_direction: "matched" | "statement_higher" | "statement_lower"
  discrepancy_reasons: string[]
  discrepancy_explanation: string
}

export type StatementAllocationDetailRow = {
  allocation_id: number
  statement_id: number
  repayment_transaction_id: number
  transfer_group_id: string | null
  allocated_amount_minor: number
  allocation_source: string
  repayment_timestamp: string | null
  repayment_accounting_date: string | null
  repayment_total_amount_minor: number | null
  repayment_description: string
  source_account_id: number | null
  source_account_name: string | null
}

export type StatementCycleTransactionRow = {
  transaction_id: number
  type: string
  amount_minor: number | string
  currency: string
  timestamp: string
  accounting_date?: string | null
  description: string
  notes?: string | null
  metadata?: Record<string, unknown> | null
  category?: {
    category_id: number
    name: string
    type: string
    icon_key?: string | null
  } | null
}

export type CardStatementDetailData = {
  card: AccountListItem
  statement: CreditCardStatement
  allocations: StatementAllocationDetailRow[]
  cycle_transactions: StatementCycleTransactionRow[]
  billing_summary: CreditCardBillingSummary
}

export type UpsertStatementPayload = {
  period_start: string
  period_end: string
  statement_date: string
  due_date: string
  billed_amount_minor: number
  minimum_due_minor?: number | null
  notes?: string | null
}

export type BillingOverviewData = {
  as_of_date: string
  currency_code: string | null
  available_currencies: string[]
  multi_currency_scope_active?: boolean
  upcoming_due: CreditCardStatement | null
  open_statements: CreditCardStatement[]
  open_statements_count: number
  total_unpaid_billed_minor: number
  total_minimum_due_remaining_minor: number
  liquid_funding_balance_minor: number
  coverage_delta_minor: number
  funding_accounts_count: number
  insights: BillingInsightItem[]
}

export type MonthlyCardFlowBucket = {
  month: string
  label: string
  card_purchases_minor: number
  card_refunds_minor: number
  net_card_spending_minor: number
  attributed_expense_minor: number
  repayments_minor: number
  variance_minor: number
  bank_inflows_minor: number
  bank_outflows_minor: number
  bank_non_repayment_outflows_minor: number
  internal_transfers_minor: number
  month_end_card_debt_minor: number
  month_end_funding_balance_minor: number
  month_end_net_position_minor: number
  purchase_count: number
  refund_count: number
  repayment_count: number
}

export type SpendingVsRepaymentAnalyticsData = {
  currency_code: string | null
  available_currencies: string[]
  multi_currency_scope_active?: boolean
  months: number
  account_id: number | null
  items: MonthlyCardFlowBucket[]
  totals: {
    card_purchases_minor: number
    card_refunds_minor: number
    net_card_spending_minor: number
    attributed_expense_minor: number
    repayments_minor: number
    variance_minor: number
    bank_inflows_minor: number
    bank_outflows_minor: number
    bank_non_repayment_outflows_minor: number
    internal_transfers_minor: number
  }
}

export type BalanceHistoryRange = "1m" | "3m" | "6m" | "1y" | "all"

export type BalanceHistoryPoint = {
  date: string
  balance_minor: number
  assets_balance_minor: number
  credit_card_debt_minor: number
  daily_delta_minor: number
  tx_count: number
}

export type BalanceHistoryAnalyticsData = {
  scope: "portfolio" | "account"
  account_id: number | null
  account_name?: string | null
  account_type?: AccountType | null
  currency_code: string | null
  available_currencies: string[]
  multi_currency_scope_active?: boolean
  range: BalanceHistoryRange
  include_inactive?: boolean
  range_start_date?: string
  as_of_date: string
  history_status: "ok" | "partial_drift" | "flat_opening_only" | "empty_accounts"
  is_reconciled_to_current_balance: boolean
  drift_minor: number
  points: BalanceHistoryPoint[]
  summary: {
    start_balance_minor: number
    end_balance_minor: number
    net_change_minor: number
    high_balance_minor: number
    low_balance_minor: number
  }
}

export type CardRefundPayload = {
  amount_minor: number
  category_id?: number | null
  original_transaction_id?: number | null
  description?: string
  notes?: string | null
  timestamp?: string
  accounting_date?: string | null
}

export type CardRefundResult = {
  refund_transaction: {
    transaction_id: number
    account_id: number
    category_id: number | null
    amount_minor: number | string
    currency: string
    type: string
    timestamp: string
    description: string
    metadata: Record<string, unknown> | null
  }
  card_account: AccountListItem
  original_transaction_refunded_minor: number | null
  idempotent_replay: boolean
}
