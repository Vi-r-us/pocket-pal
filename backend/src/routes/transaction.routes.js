import { Router } from "express";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import {
  getTransactions,
  getTransactionSummary,
  getMonthlyAnalytics,
  getTransaction,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  previewBulkTransactions,
  bulkUpdateCategory,
  bulkDeleteTransactions,
  exportTransactions,
} from "../controllers/transaction.controller.js";
import { upload } from "../middlewares/multer.middleware.js";

const router = Router();

router.route("/").get(verifyJWT, getTransactions).post(verifyJWT, upload.none(), createTransaction);
router.route("/summary").get(verifyJWT, getTransactionSummary);
router.route("/analytics/monthly").get(verifyJWT, getMonthlyAnalytics);
router.route("/bulk/preview").post(verifyJWT, previewBulkTransactions);
router.route("/bulk/category").patch(verifyJWT, bulkUpdateCategory);
router.route("/bulk/delete").post(verifyJWT, bulkDeleteTransactions);
router.route("/export").post(verifyJWT, exportTransactions);

router
  .route("/:id")
  .get(verifyJWT, getTransaction)
  .patch(verifyJWT, upload.none(), updateTransaction)
  .delete(verifyJWT, deleteTransaction);

export default router;
