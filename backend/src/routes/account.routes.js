import { Router } from "express";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import {
  getAccounts,
  getAccount,
  getCreditCardSummary,
  recordCardRepayment,
  recordCardRefund,
  createAccount,
  updateAccount,
  deleteAccount,
  syncAllAccountBalances,
  syncAccountBalance,
} from "../controllers/account.controller.js";
import {
  createCardStatement,
  deleteCardStatement,
  getBalanceHistoryAnalytics,
  getBillingOverview,
  getCardStatementDetail,
  getCardStatements,
  getSpendingVsRepaymentAnalytics,
  previewCardStatementCheck,
  updateCardStatement,
} from "../controllers/creditCardBilling.controller.js";

const router = Router();

router.route("/").get(verifyJWT, getAccounts).post(verifyJWT, createAccount);

router.post("/sync-balances", verifyJWT, syncAllAccountBalances);
router.get("/billing-overview", verifyJWT, getBillingOverview);
router.get("/analytics/spending-vs-repayment", verifyJWT, getSpendingVsRepaymentAnalytics);
router.get("/analytics/balance-history", verifyJWT, getBalanceHistoryAnalytics);

router
  .route("/:id")
  .get(verifyJWT, getAccount)
  .patch(verifyJWT, updateAccount)
  .delete(verifyJWT, deleteAccount);

router.post("/:id/sync-balance", verifyJWT, syncAccountBalance);
router.get("/:id/credit-summary", verifyJWT, getCreditCardSummary);
router.post("/:id/repayments", verifyJWT, recordCardRepayment);
router.post("/:id/refunds", verifyJWT, recordCardRefund);
router.get("/:id/statements/preview-check", verifyJWT, previewCardStatementCheck);
router.route("/:id/statements").get(verifyJWT, getCardStatements).post(verifyJWT, createCardStatement);
router
  .route("/:id/statements/:statementId")
  .get(verifyJWT, getCardStatementDetail)
  .patch(verifyJWT, updateCardStatement)
  .delete(verifyJWT, deleteCardStatement);

export default router;
