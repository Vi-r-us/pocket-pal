import { api } from "@/lib/api"
import type {
  ApiSuccess,
  BillingOverviewData,
  CardStatementDetailData,
  CardStatementsListData,
  CreditCardBillingSummary,
  CreditCardStatement,
  StatementCyclePreviewCheckData,
  UpsertStatementPayload,
} from "@/types/account"

export const fetchPortfolioBillingOverview = async (
  currencyCode?: string | null,
  options?: { asOf?: string | null; signal?: AbortSignal },
): Promise<BillingOverviewData> => {
  const response = await api.get<ApiSuccess<BillingOverviewData>>(
    "/accounts/billing-overview",
    {
      params: {
        ...(currencyCode ? { currency_code: currencyCode } : {}),
        ...(options?.asOf ? { as_of: options.asOf } : {}),
      },
      signal: options?.signal,
    },
  )
  return response.data
}

export const fetchCardStatements = async (
  cardAccountId: number,
  includePaid = true,
): Promise<CardStatementsListData> => {
  const response = await api.get<ApiSuccess<CardStatementsListData>>(
    `/accounts/${cardAccountId}/statements`,
    {
      params: { include_paid: includePaid },
    },
  )
  return response.data
}

export const fetchStatementPreviewCheck = async (
  cardAccountId: number,
  params: {
    period_start: string
    period_end: string
    billed_amount_minor?: number
  },
): Promise<StatementCyclePreviewCheckData> => {
  const response = await api.get<ApiSuccess<StatementCyclePreviewCheckData>>(
    `/accounts/${cardAccountId}/statements/preview-check`,
    { params },
  )
  return response.data
}

export const fetchCardStatementDetail = async (
  cardAccountId: number,
  statementId: number,
): Promise<CardStatementDetailData> => {
  const response = await api.get<ApiSuccess<CardStatementDetailData>>(
    `/accounts/${cardAccountId}/statements/${statementId}`,
  )
  return response.data
}

export const createCardStatement = async (
  cardAccountId: number,
  payload: UpsertStatementPayload,
): Promise<{
  card: CardStatementsListData["card"]
  statement: CreditCardStatement
  billing_summary: CreditCardBillingSummary
}> => {
  const response = await api.post<
    ApiSuccess<{
      card: CardStatementsListData["card"]
      statement: CreditCardStatement
      billing_summary: CreditCardBillingSummary
    }>
  >(`/accounts/${cardAccountId}/statements`, payload)
  return response.data
}

export const updateCardStatement = async (
  cardAccountId: number,
  statementId: number,
  payload: Partial<UpsertStatementPayload>,
): Promise<{
  card: CardStatementsListData["card"]
  statement: CreditCardStatement
  billing_summary: CreditCardBillingSummary
}> => {
  const response = await api.patch<
    ApiSuccess<{
      card: CardStatementsListData["card"]
      statement: CreditCardStatement
      billing_summary: CreditCardBillingSummary
    }>
  >(`/accounts/${cardAccountId}/statements/${statementId}`, payload)
  return response.data
}

export const deleteCardStatement = async (
  cardAccountId: number,
  statementId: number,
): Promise<{
  deleted_statement_id: number
  unlinked_allocations_count: number
  billing_summary: CreditCardBillingSummary
}> => {
  const response = await api.delete<
    ApiSuccess<{
      deleted_statement_id: number
      unlinked_allocations_count: number
      billing_summary: CreditCardBillingSummary
    }>
  >(`/accounts/${cardAccountId}/statements/${statementId}`)
  return response.data
}
