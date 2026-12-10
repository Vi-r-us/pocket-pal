import Joi from "joi";
import { MAX_TRANSACTION_NOTES_RAW_LENGTH, normalizeAndValidateTransactionNotes } from "../utils/transactionNotes.js";

const ISO_DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH_RE = /^\d{4}-\d{2}$/;

function parseStrictDateOnly(value, helpers) {
  if (typeof value !== "string" || !ISO_DATE_ONLY_RE.test(value.trim())) {
    return helpers.error("date.dateOnly");
  }
  const normalized = value.trim();
  const [yearStr, monthStr, dayStr] = normalized.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return helpers.error("date.dateOnly");
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return helpers.error("date.dateOnly");
  }

  return normalized;
}

function parseStrictMonthOnly(value, helpers) {
  if (typeof value !== "string" || !ISO_MONTH_RE.test(value.trim())) {
    return helpers.error("date.monthOnly");
  }
  const normalized = value.trim();
  const [yearStr, monthStr] = normalized.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return helpers.error("date.monthOnly");
  }
  return normalized;
}

const dateOnlySchema = Joi.string().trim().custom(parseStrictDateOnly, "strict YYYY-MM-DD validation").messages({
  "date.dateOnly": "Date must be a valid calendar date in YYYY-MM-DD format",
});

const monthOnlySchema = Joi.string().trim().custom(parseStrictMonthOnly, "strict YYYY-MM validation").messages({
  "date.monthOnly": "Month must be a valid YYYY-MM value",
});

const optionalNotesField = Joi.string()
  .allow(null, "")
  .optional()
  .custom((value, helpers) => {
    if (value == null || value === "") return value === "" ? null : value;
    try {
      return normalizeAndValidateTransactionNotes(value);
    } catch (err) {
      return helpers.error("any.custom", { message: err.message });
    }
  }, "statement notes canonical validation")
  .messages({
    "any.custom": "{{#message}}",
    "string.max": `Notes must be at most ${MAX_TRANSACTION_NOTES_RAW_LENGTH} characters`,
  });

const statementIdParamsSchema = Joi.object({
  id: Joi.number().integer().positive().required().messages({
    "number.base": "Account ID must be a number",
    "number.integer": "Account ID must be an integer",
    "number.positive": "Account ID must be positive",
    "any.required": "Account ID is required",
  }),
  statementId: Joi.number().integer().positive().required().messages({
    "number.base": "Statement ID must be a number",
    "number.integer": "Statement ID must be an integer",
    "number.positive": "Statement ID must be positive",
    "any.required": "Statement ID is required",
  }),
}).options({ convert: true });

const fetchStatementsQuerySchema = Joi.object({
  include_paid: Joi.boolean().optional().default(true).messages({
    "boolean.base": "include_paid must be true or false",
  }),
  as_of: dateOnlySchema.optional(),
}).options({ convert: true });

const statementPreviewCheckSchema = Joi.object({
  period_start: dateOnlySchema.required().messages({
    "any.required": "period_start is required",
  }),
  period_end: dateOnlySchema.required().messages({
    "any.required": "period_end is required",
  }),
  billed_amount_minor: Joi.number().integer().min(0).max(999999999999).optional().messages({
    "number.base": "billed_amount_minor must be a number",
    "number.integer": "billed_amount_minor must be an integer",
    "number.min": "billed_amount_minor must be zero or greater",
    "number.max": "billed_amount_minor exceeds supported limit",
  }),
})
  .custom((value, helpers) => {
    if (value.period_start > value.period_end) {
      return helpers.error("any.custom", {
        message: "period_start must be on or before period_end",
      });
    }
    return value;
  })
  .messages({ "any.custom": "{{#message}}" })
  .options({ convert: true });

const createStatementSchema = Joi.object({
  period_start: dateOnlySchema.required().messages({
    "any.required": "Billing period start date is required",
  }),
  period_end: dateOnlySchema.required().messages({
    "any.required": "Billing period end date is required",
  }),
  statement_date: dateOnlySchema.required().messages({
    "any.required": "Statement issue date is required",
  }),
  due_date: dateOnlySchema.required().messages({
    "any.required": "Payment due date is required",
  }),
  billed_amount_minor: Joi.number().integer().min(0).max(999999999999).required().messages({
    "number.base": "Issued statement amount (minor units) must be a number",
    "number.integer": "Issued statement amount (minor units) must be an integer",
    "number.min": "Issued statement amount cannot be negative",
    "number.max": "Issued statement amount exceeds supported limit",
    "any.required": "Issued statement amount is required",
  }),
  minimum_due_minor: Joi.number().integer().min(0).max(999999999999).optional().allow(null).messages({
    "number.base": "Minimum due (minor units) must be a number",
    "number.integer": "Minimum due (minor units) must be an integer",
    "number.min": "Minimum due cannot be negative",
    "number.max": "Minimum due exceeds supported limit",
  }),
  notes: optionalNotesField,
})
  .custom((value, helpers) => {
    if (value.period_start > value.period_end) {
      return helpers.error("any.custom", {
        message: "period_start must be on or before period_end",
      });
    }
    if (value.statement_date < value.period_end) {
      return helpers.error("any.custom", {
        message: "statement_date must be on or after period_end",
      });
    }
    if (value.due_date < value.statement_date) {
      return helpers.error("any.custom", {
        message: "due_date must be on or after statement_date",
      });
    }
    if (value.minimum_due_minor != null && Number(value.minimum_due_minor) > Number(value.billed_amount_minor)) {
      return helpers.error("any.custom", {
        message: "minimum_due_minor cannot exceed billed_amount_minor",
      });
    }
    return value;
  })
  .messages({ "any.custom": "{{#message}}" })
  .options({ convert: true });

const updateStatementSchema = Joi.object({
  period_start: dateOnlySchema.optional(),
  period_end: dateOnlySchema.optional(),
  statement_date: dateOnlySchema.optional(),
  due_date: dateOnlySchema.optional(),
  billed_amount_minor: Joi.number().integer().min(0).max(999999999999).optional().messages({
    "number.base": "Issued statement amount (minor units) must be a number",
    "number.integer": "Issued statement amount (minor units) must be an integer",
    "number.min": "Issued statement amount cannot be negative",
    "number.max": "Issued statement amount exceeds supported limit",
  }),
  minimum_due_minor: Joi.number().integer().min(0).max(999999999999).optional().allow(null).messages({
    "number.base": "Minimum due (minor units) must be a number",
    "number.integer": "Minimum due (minor units) must be an integer",
    "number.min": "Minimum due cannot be negative",
    "number.max": "Minimum due exceeds supported limit",
  }),
  notes: optionalNotesField,
})
  .min(1)
  .custom((value, helpers) => {
    if (value.period_start && value.period_end && value.period_start > value.period_end) {
      return helpers.error("any.custom", {
        message: "period_start must be on or before period_end",
      });
    }
    if (value.period_end && value.statement_date && value.statement_date < value.period_end) {
      return helpers.error("any.custom", {
        message: "statement_date must be on or after period_end",
      });
    }
    if (value.statement_date && value.due_date && value.due_date < value.statement_date) {
      return helpers.error("any.custom", {
        message: "due_date must be on or after statement_date",
      });
    }
    if (
      value.minimum_due_minor != null &&
      value.billed_amount_minor != null &&
      Number(value.minimum_due_minor) > Number(value.billed_amount_minor)
    ) {
      return helpers.error("any.custom", {
        message: "minimum_due_minor cannot exceed billed_amount_minor",
      });
    }
    return value;
  })
  .messages({
    "object.min": "At least one statement field must be supplied for update",
    "any.custom": "{{#message}}",
  })
  .options({ convert: true });

const billingOverviewQuerySchema = Joi.object({
  currency_code: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "currency_code must be a 3-letter ISO code",
  }),
  as_of: dateOnlySchema.optional(),
}).options({ convert: true });

const spendingVsRepaymentQuerySchema = Joi.object({
  currency_code: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "currency_code must be a 3-letter ISO code",
  }),
  months: Joi.number().integer().valid(3, 6, 12).optional().default(6).messages({
    "any.only": "months must be one of: 3, 6, 12",
  }),
  account_id: Joi.number().integer().positive().optional().messages({
    "number.base": "account_id must be a number",
    "number.integer": "account_id must be an integer",
    "number.positive": "account_id must be positive",
  }),
  end_month: monthOnlySchema.optional(),
}).options({ convert: true });

const balanceHistoryQuerySchema = Joi.object({
  scope: Joi.string().trim().lowercase().valid("portfolio", "account").optional().default("portfolio").messages({
    "any.only": "scope must be portfolio or account",
  }),
  account_id: Joi.number().integer().positive().optional().messages({
    "number.base": "account_id must be a number",
    "number.integer": "account_id must be an integer",
    "number.positive": "account_id must be positive",
  }),
  currency_code: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "currency_code must be a 3-letter ISO code",
  }),
  range: Joi.string().trim().lowercase().valid("1m", "3m", "6m", "1y", "all").optional().default("3m").messages({
    "any.only": "range must be one of: 1m, 3m, 6m, 1y, all",
  }),
  include_inactive: Joi.boolean().optional().default(true).messages({
    "boolean.base": "include_inactive must be true or false",
  }),
  net_worth_only: Joi.boolean().optional().default(false).messages({
    "boolean.base": "net_worth_only must be true or false",
  }),
  as_of: dateOnlySchema.optional(),
})
  .custom((value, helpers) => {
    if (value.scope === "account" && value.account_id == null) {
      return helpers.error("any.custom", {
        message: "account_id is required when scope is account",
      });
    }
    return value;
  })
  .messages({ "any.custom": "{{#message}}" })
  .options({ convert: true });

export const validateStatementIdParams = (data) => statementIdParamsSchema.validate(data, { abortEarly: false });
export const validateFetchStatements = (data) => fetchStatementsQuerySchema.validate(data, { abortEarly: false });
export const validateStatementPreviewCheck = (data) =>
  statementPreviewCheckSchema.validate(data, { abortEarly: false });
export const validateCreateStatement = (data) => createStatementSchema.validate(data, { abortEarly: false });
export const validateUpdateStatement = (data) => updateStatementSchema.validate(data, { abortEarly: false });
export const validateBillingOverviewQuery = (data) => billingOverviewQuerySchema.validate(data, { abortEarly: false });
export const validateSpendingVsRepaymentQuery = (data) =>
  spendingVsRepaymentQuerySchema.validate(data, { abortEarly: false });
export const validateBalanceHistoryQuery = (data) => balanceHistoryQuerySchema.validate(data, { abortEarly: false });
