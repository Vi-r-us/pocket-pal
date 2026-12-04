import { getTransactionMetadata } from "./savingsTransaction.js";

export const TRANSFER_KIND_CREDIT_CARD_REPAYMENT = "credit_card_repayment";
export const TRANSFER_ROLE_REPAYMENT_OUTFLOW = "repayment_outflow";
export const TRANSFER_ROLE_REPAYMENT_INFLOW = "repayment_inflow";

export function isCreditCardRepaymentTransaction(tx) {
  const metadata = getTransactionMetadata(tx);
  return String(tx?.type || "").toLowerCase() === "transfer" && metadata.transfer_kind === TRANSFER_KIND_CREDIT_CARD_REPAYMENT;
}

export function isRepaymentOutflow(tx) {
  const metadata = getTransactionMetadata(tx);
  return isCreditCardRepaymentTransaction(tx) && metadata.transfer_role === TRANSFER_ROLE_REPAYMENT_OUTFLOW;
}

export function isRepaymentInflow(tx) {
  const metadata = getTransactionMetadata(tx);
  return isCreditCardRepaymentTransaction(tx) && metadata.transfer_role === TRANSFER_ROLE_REPAYMENT_INFLOW;
}

export function isRefundTransaction(tx) {
  return String(tx?.type || "").toLowerCase() === "refund";
}

export function getRefundOfTransactionId(tx) {
  const metadata = getTransactionMetadata(tx);
  const raw = metadata.refund_of_transaction_id;
  if (raw == null || raw === "") return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function buildRepaymentOutflowMetadata({
  transferGroupId,
  sourceAccountId,
  destinationAccountId,
  idempotencyKey = null,
}) {
  return {
    transfer_kind: TRANSFER_KIND_CREDIT_CARD_REPAYMENT,
    transfer_leg: "primary",
    transfer_role: TRANSFER_ROLE_REPAYMENT_OUTFLOW,
    transfer_destination: "internal",
    transfer_group_id: transferGroupId,
    source_account_id: sourceAccountId,
    destination_account_id: destinationAccountId,
    ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
  };
}

export function buildRepaymentInflowMetadata({
  transferGroupId,
  primaryTransactionId,
  sourceAccountId,
  destinationAccountId,
}) {
  return {
    transfer_kind: TRANSFER_KIND_CREDIT_CARD_REPAYMENT,
    transfer_leg: "mirror",
    transfer_role: TRANSFER_ROLE_REPAYMENT_INFLOW,
    transfer_destination: "internal",
    transfer_group_id: transferGroupId,
    primary_transaction_id: primaryTransactionId,
    source_account_id: sourceAccountId,
    destination_account_id: destinationAccountId,
  };
}

export function buildRefundMetadata({ originalTransactionId = null } = {}) {
  if (originalTransactionId != null) {
    return {
      refund_mode: "linked",
      refund_of_transaction_id: originalTransactionId,
    };
  }
  return {
    refund_mode: "standalone",
  };
}
