import { api } from "@/lib/api"
import type {
  ApiSuccess,
  CardRefundPayload,
  CardRefundResult,
  CardRepaymentPayload,
  CardRepaymentResult,
  CreditCardSummaryData,
} from "@/types/account"
import type {
  CategoryFilterOption,
  TransactionsListData,
} from "@/types/transaction"

export const fetchCreditCardSummary = async (
  cardAccountId: number,
): Promise<CreditCardSummaryData> => {
  const response = await api.get<ApiSuccess<CreditCardSummaryData>>(
    `/accounts/${cardAccountId}/credit-summary`,
  )
  return response.data
}

export const postCardRepayment = async (
  cardAccountId: number,
  payload: CardRepaymentPayload,
  idempotencyKey: string,
): Promise<CardRepaymentResult> => {
  const response = await api.post<ApiSuccess<CardRepaymentResult>>(
    `/accounts/${cardAccountId}/repayments`,
    payload,
    {
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
    },
  )
  return response.data
}

export const postCardRefund = async (
  cardAccountId: number,
  payload: CardRefundPayload,
  idempotencyKey: string,
): Promise<CardRefundResult> => {
  const response = await api.post<ApiSuccess<CardRefundResult>>(
    `/accounts/${cardAccountId}/refunds`,
    payload,
    {
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
    },
  )
  return response.data
}

export const fetchAccountActivity = async (
  accountId: number,
  limit = 50,
): Promise<TransactionsListData> => {
  const response = await api.get<ApiSuccess<TransactionsListData>>("/transactions", {
    params: {
      account_id: accountId,
      limit,
      sort_by: "timestamp",
      sort_order: "desc",
    },
  })
  return response.data
}

export const fetchExpenseCategories = async (): Promise<CategoryFilterOption[]> => {
  const response = await api.get<ApiSuccess<CategoryFilterOption[]>>("/categories", {
    params: { type: "expense" },
  })
  return Array.isArray(response.data) ? response.data : []
}

export const reverseRepaymentTransaction = async (
  transactionId: number,
): Promise<void> => {
  await api.delete(`/transactions/${transactionId}`)
}
