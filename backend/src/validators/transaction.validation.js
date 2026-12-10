import Joi from "joi";
import {
  RESERVED_INTERNAL_METADATA_KEYS,
  VALID_LEDGER_TRANSACTION_TYPES,
  VALID_TRANSACTION_TYPES,
  VALID_TRANSACTION_TYPE_INPUTS,
  VALID_TRANSACTION_SOURCES,
} from "../constants/constants.js";
import { VALID_SAVINGS_MODES } from "../utils/savingsTransaction.js";
import {
  MAX_TRANSACTION_NOTES_RAW_LENGTH,
  normalizeAndValidateTransactionNotes,
} from "../utils/transactionNotes.js";

const validateNotesField = (value, helpers) => {
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    return helpers.error("any.custom", { message: "Notes must be a text string" });
  }
  const { canonical, error } = normalizeAndValidateTransactionNotes(value);
  if (error) {
    return helpers.error("any.custom", { message: error });
  }
  return canonical;
};

const optionalTransactionNotesSchema = Joi.alternatives()
  .try(
    Joi.valid(null),
    Joi.string()
      .allow("")
      .max(MAX_TRANSACTION_NOTES_RAW_LENGTH)
      .messages({ "string.max": `Notes must be at most ${MAX_TRANSACTION_NOTES_RAW_LENGTH} characters` })
  )
  .optional()
  .custom(validateNotesField)
  .messages({
    "alternatives.types": "Notes must be a string or null",
    "any.custom": "{{#message}}",
  });

const validateNoReservedMetadataKeys = (value, helpers) => {
  if (value == null) return value;
  const present = RESERVED_INTERNAL_METADATA_KEYS.filter((key) =>
    Object.prototype.hasOwnProperty.call(value, key)
  );
  if (present.length > 0) {
    return helpers.error("any.custom", {
      message: `Reserved internal metadata keys cannot be set directly: ${present.join(", ")}`,
    });
  }
  return value;
};

/** Schema for creating a transaction. Currency comes from account if not provided. */
const createTransactionSchema = Joi.object({
  account_id: Joi.number().integer().positive().required().messages({
    "number.base": "Account ID must be a number",
    "any.required": "Account ID is required",
  }),
  category_id: Joi.number().integer().positive().required().messages({
    "number.base": "Category ID must be a number",
    "any.required": "Category ID is required",
  }),
  amount_minor: Joi.number().integer().positive().max(999999999999).required().messages({
    "number.base": "Amount (minor units) must be a number",
    "number.integer": "Amount (minor units) must be an integer",
    "number.positive": "Amount must be greater than zero",
    "number.max": "Amount exceeds supported transaction limit",
    "any.required": "Amount is required",
  }),
  currency: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "Currency code must be 3 characters",
  }),
  type: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_TRANSACTION_TYPE_INPUTS)
    .required()
    .messages({
      "any.only": `Type must be one of: ${VALID_TRANSACTION_TYPES.join(", ")}`,
      "any.required": "Type is required",
    }),
  source: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_TRANSACTION_SOURCES)
    .optional()
    .default("manual")
    .messages({
      "any.only": `Source must be one of: ${VALID_TRANSACTION_SOURCES.join(", ")}`,
    }),
  description: Joi.string().trim().allow("").optional(),
  notes: optionalTransactionNotesSchema,
  metadata: Joi.object().optional().custom(validateNoReservedMetadataKeys).messages({
    "any.custom": "{{#message}}",
  }),
  timestamp: Joi.date().iso().optional().messages({
    "date.format": "timestamp must be in ISO 8601 format (e.g. 2026-02-16 or 2026-02-16T10:30:00.000Z)",
  }),
  accounting_date: Joi.date().iso().optional().allow(null).messages({
    "date.format": "accounting_date must be an ISO date (e.g. 2026-07-01)",
  }),
  savings_mode: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_SAVINGS_MODES)
    .optional()
    .default("allocate")
    .messages({
      "any.only": `savings_mode must be one of: ${VALID_SAVINGS_MODES.join(", ")}`,
    }),
  destination_account_id: Joi.number().integer().positive().optional().messages({
    "number.base": "destination_account_id must be a number",
  }),
  amortization_months: Joi.number().integer().min(1).max(24).optional().messages({
    "number.base": "amortization_months must be a number",
    "number.integer": "amortization_months must be an integer",
    "number.min": "amortization_months must be at least 1",
    "number.max": "amortization_months must be at most 24",
  }),
})
  .custom((value, helpers) => {
    const normalizedType = String(value.type || "").toLowerCase();

    if (value.amortization_months && Number(value.amortization_months) > 1) {
      if (normalizedType !== "expense") {
        return helpers.error("any.custom", {
          message: "amortization_months is only supported for expense transactions",
        });
      }
      if (value.savings_mode === "transfer" || value.destination_account_id) {
        return helpers.error("any.custom", {
          message: "amortization_months cannot be combined with savings transfer fields",
        });
      }
    }

    if (normalizedType !== "savings") {
      return value;
    }

    const savingsMode = value.savings_mode || "allocate";
    if (savingsMode === "allocate" && value.destination_account_id) {
      return helpers.error("any.custom", {
        message: "destination_account_id must not be set when savings_mode is allocate",
      });
    }
    if (
      savingsMode === "transfer" &&
      value.destination_account_id &&
      Number(value.destination_account_id) === Number(value.account_id)
    ) {
      return helpers.error("any.custom", {
        message: "destination_account_id must differ from account_id",
      });
    }
    return value;
  })
  .messages({
    "any.custom": "{{#message}}",
  })
  .options({ convert: true });

const transactionFilterFields = {
  account_id: Joi.number().integer().positive().optional().messages({
    "number.base": "Account ID must be a number",
  }),
  category_id: Joi.number().integer().positive().optional().messages({
    "number.base": "Category ID must be a number",
  }),
  type: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_LEDGER_TRANSACTION_TYPES)
    .optional()
    .messages({
      "any.only": `Type must be one of: ${VALID_LEDGER_TRANSACTION_TYPES.join(", ")}`,
    }),
  source: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_TRANSACTION_SOURCES)
    .optional()
    .messages({
      "any.only": `Source must be one of: ${VALID_TRANSACTION_SOURCES.join(", ")}`,
    }),
  amount_min: Joi.number().integer().optional().messages({
    "number.base": "amount_min must be a number",
    "number.integer": "amount_min must be an integer",
  }),
  amount_max: Joi.number().integer().optional().messages({
    "number.base": "amount_max must be a number",
    "number.integer": "amount_max must be an integer",
  }),
  q: Joi.string().trim().max(120).optional().messages({
    "string.max": "Search query must be at most 120 characters",
  }),
  date_from: Joi.date().optional().messages({
    "date.base": "date_from must be a valid date",
  }),
  date_to: Joi.date().optional().messages({
    "date.base": "date_to must be a valid date",
  }),
};

const addFilterRangeValidation = (schema) =>
  schema
    .custom((value, helpers) => {
      if (value.date_from && value.date_to && new Date(value.date_from) > new Date(value.date_to)) {
        return helpers.error("any.invalid", { message: "date_from must be less than or equal to date_to" });
      }
      if (value.amount_min != null && value.amount_max != null && value.amount_min > value.amount_max) {
        return helpers.error("any.invalid", { message: "amount_min must be less than or equal to amount_max" });
      }
      return value;
    })
    .messages({
      "any.invalid": "{{#message}}",
    })
    .options({ convert: true });

/** Used for GET list: optional filters (query params). */
const fetchTransactionsSchema = addFilterRangeValidation(
  Joi.object({
    ...transactionFilterFields,
    page: Joi.number().integer().min(1).optional().default(1).messages({
      "number.base": "page must be a number",
      "number.integer": "page must be an integer",
      "number.min": "page must be at least 1",
    }),
    limit: Joi.number().integer().min(1).max(100).optional().default(20).messages({
      "number.base": "limit must be a number",
      "number.integer": "limit must be an integer",
      "number.min": "limit must be at least 1",
      "number.max": "limit must be at most 100",
    }),
    exclude_mirrors: Joi.boolean().optional().default(false).messages({
      "boolean.base": "exclude_mirrors must be true or false",
    }),
    sort_by: Joi.string()
      .trim()
      .valid("timestamp", "amount_minor", "effective_date")
      .optional()
      .default("timestamp")
      .messages({
        "any.only": "sort_by must be one of: timestamp, amount_minor, effective_date",
      }),
    sort_order: Joi.string().trim().lowercase().valid("asc", "desc").optional().default("desc").messages({
      "any.only": "sort_order must be one of: asc, desc",
    }),
  })
);

/** Used for get-one, update, delete: ?id= (transaction_id). */
const transactionIdQuerySchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    "number.base": "Transaction ID must be a number",
    "number.integer": "Transaction ID must be an integer",
    "number.positive": "Transaction ID must be a positive number",
    "any.required": "Transaction ID is required",
  }),
}).options({ convert: true });

/** Used for PATCH: only safe fields; at least one required. */
const updateTransactionSchema = Joi.object({
  account_id: Joi.number().integer().positive().optional().messages({
    "number.base": "Account ID must be a number",
  }),
  amount_minor: Joi.number().integer().positive().max(999999999999).optional().messages({
    "number.base": "Amount (minor units) must be a number",
    "number.integer": "Amount (minor units) must be an integer",
    "number.positive": "Amount must be greater than zero",
    "number.max": "Amount exceeds supported transaction limit",
  }),
  currency: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "Currency code must be 3 characters",
  }),
  type: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_LEDGER_TRANSACTION_TYPES)
    .optional()
    .messages({
      "any.only": `Type must be one of: ${VALID_LEDGER_TRANSACTION_TYPES.join(", ")}`,
    }),
  description: Joi.string().trim().allow("").optional(),
  notes: optionalTransactionNotesSchema,
  metadata: Joi.object().optional().custom(validateNoReservedMetadataKeys).messages({
    "any.custom": "{{#message}}",
  }),
  source: Joi.string()
    .lowercase()
    .trim()
    .valid(...VALID_TRANSACTION_SOURCES)
    .optional()
    .messages({
      "any.only": `Source must be one of: ${VALID_TRANSACTION_SOURCES.join(", ")}`,
    }),
  category_id: Joi.number().integer().positive().optional().messages({
    "number.base": "Category ID must be a number",
  }),
  timestamp: Joi.date().iso().optional().messages({
    "date.format": "timestamp must be in ISO 8601 format (e.g. 2026-02-16 or 2026-02-16T10:30:00.000Z)",
  }),
  accounting_date: Joi.date().iso().optional().allow(null).messages({
    "date.format": "accounting_date must be an ISO date (e.g. 2026-07-01)",
  }),
})
  .min(1)
  .messages({
    "object.min": "At least one field must be provided for update",
  })
  .options({ convert: true });

const MAX_BULK_IDS = 1000;

const bulkFilterSchema = addFilterRangeValidation(Joi.object({ ...transactionFilterFields }));

const buildBulkScopeSchema = ({ requireExpectedTotal = false } = {}) => {
  const expectedTotalSchema = requireExpectedTotal
    ? Joi.number().integer().min(1).required().messages({
        "number.base": "expected_total must be a number",
        "number.integer": "expected_total must be an integer",
        "number.min": "expected_total must be at least 1",
        "any.required": "expected_total is required for filter-based bulk mutations",
      })
    : Joi.number().integer().min(1).optional().messages({
        "number.base": "expected_total must be a number",
        "number.integer": "expected_total must be an integer",
        "number.min": "expected_total must be at least 1",
      });

  return Joi.alternatives()
    .try(
      Joi.object({
        mode: Joi.valid("ids").required(),
        transaction_ids: Joi.array()
          .items(Joi.number().integer().positive())
          .min(1)
          .max(MAX_BULK_IDS)
          .required()
          .messages({
            "array.min": "Select at least 1 transaction",
            "array.max": `At most ${MAX_BULK_IDS} transactions can be targeted per bulk request`,
            "any.required": "transaction_ids is required when mode is ids",
          }),
      }).options({ convert: true }),
      Joi.object({
        mode: Joi.valid("filter").required(),
        filters: bulkFilterSchema.optional().default({}),
        exclude_ids: Joi.array()
          .items(Joi.number().integer().positive())
          .max(MAX_BULK_IDS)
          .optional()
          .default([])
          .messages({
            "array.max": `At most ${MAX_BULK_IDS} excluded IDs can be supplied per request`,
          }),
        expected_total: expectedTotalSchema,
      }).options({ convert: true })
    )
    .messages({
      "alternatives.match": "Selection scope must specify either mode='ids' with transaction_ids or mode='filter'",
    });
};

const bulkPreviewSchema = Joi.object({
  scope: buildBulkScopeSchema({ requireExpectedTotal: false }).required(),
}).options({ convert: true });

const bulkCategorySchema = Joi.object({
  scope: buildBulkScopeSchema({ requireExpectedTotal: true }).required(),
  category_id: Joi.number().integer().positive().required().messages({
    "number.base": "Category ID must be a number",
    "any.required": "Category ID is required",
  }),
}).options({ convert: true });

const bulkDeleteSchema = Joi.object({
  scope: buildBulkScopeSchema({ requireExpectedTotal: true }).required(),
}).options({ convert: true });

const exportTransactionsSchema = Joi.object({
  scope: buildBulkScopeSchema({ requireExpectedTotal: false }).required(),
  sort_by: Joi.string().trim().valid("timestamp", "amount_minor").optional().default("timestamp").messages({
    "any.only": "sort_by must be one of: timestamp, amount_minor",
  }),
  sort_order: Joi.string().trim().lowercase().valid("asc", "desc").optional().default("desc").messages({
    "any.only": "sort_order must be one of: asc, desc",
  }),
}).options({ convert: true });

const monthlyAnalyticsQuerySchema = Joi.object({
  end_yyyy_mm: Joi.number()
    .integer()
    .min(200001)
    .max(210012)
    .optional()
    .custom((value, helpers) => {
      const monthPart = Number(value) % 100;
      if (monthPart < 1 || monthPart > 12) {
        return helpers.error("any.custom", { message: "end_yyyy_mm must be a valid YYYYMM calendar month" });
      }
      return value;
    })
    .messages({
      "number.base": "end_yyyy_mm must be a number in YYYYMM format",
      "number.integer": "end_yyyy_mm must be an integer in YYYYMM format",
      "number.min": "end_yyyy_mm must be at least 200001",
      "number.max": "end_yyyy_mm must be at most 210012",
      "any.custom": "{{#message}}",
    }),
  months: Joi.number().integer().valid(3, 6, 12).optional().default(6).messages({
    "number.base": "months must be a number",
    "number.integer": "months must be an integer",
    "any.only": "months must be one of: 3, 6, 12",
  }),
  currency_code: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "currency_code must be a 3-letter ISO currency code",
  }),
}).options({ convert: true });

const validateCreateTransaction = (data) => {
  return createTransactionSchema.validate(data, { abortEarly: false });
};

const validateFetchTransactions = (data) => {
  return fetchTransactionsSchema.validate(data, { abortEarly: false });
};

const validateTransactionIdQuery = (data) => {
  return transactionIdQuerySchema.validate(data, { abortEarly: false });
};

const validateUpdateTransaction = (data) => {
  return updateTransactionSchema.validate(data, { abortEarly: false });
};

const validateBulkPreview = (data) => {
  return bulkPreviewSchema.validate(data, { abortEarly: false });
};

const validateBulkCategory = (data) => {
  return bulkCategorySchema.validate(data, { abortEarly: false });
};

const validateBulkDelete = (data) => {
  return bulkDeleteSchema.validate(data, { abortEarly: false });
};

const validateExportTransactions = (data) => {
  return exportTransactionsSchema.validate(data, { abortEarly: false });
};

const validateMonthlyAnalyticsQuery = (data) => {
  return monthlyAnalyticsQuerySchema.validate(data, { abortEarly: false });
};

export {
  MAX_BULK_IDS,
  validateBulkCategory,
  validateBulkDelete,
  validateBulkPreview,
  validateCreateTransaction,
  validateExportTransactions,
  validateFetchTransactions,
  validateMonthlyAnalyticsQuery,
  validateTransactionIdQuery,
  validateUpdateTransaction,
};
