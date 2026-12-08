import Joi from "joi";
import { GOAL_PRIORITIES, GOAL_STATUSES } from "../constants/constants.js";
import { ALLOWED_GOAL_ICON_KEYS } from "../constants/goalIconKeys.js";

export const MAX_GOAL_AMOUNT_MINOR = 999999999999999;

const STRICT_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const UTC_MIDNIGHT_ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.000)?Z$/;

function parseStrictDateOnly(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const match = STRICT_DATE_ONLY_REGEX.exec(trimmed) || UTC_MIDNIGHT_ISO_REGEX.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

const strictDateOnlyRequired = (fieldLabel) =>
  Joi.any()
    .required()
    .custom((value, helpers) => {
      const normalized = parseStrictDateOnly(value);
      if (!normalized) {
        return helpers.error("any.custom", { message: `${fieldLabel} must be a valid YYYY-MM-DD date` });
      }
      return normalized;
    })
    .messages({
      "any.required": `${fieldLabel} is required`,
      "any.custom": "{{#message}}",
    });

const strictDateOnlyOptionalNullable = (fieldLabel) =>
  Joi.any()
    .optional()
    .custom((value, helpers) => {
      if (value === null) return null;
      const normalized = parseStrictDateOnly(value);
      if (!normalized) {
        return helpers.error("any.custom", { message: `${fieldLabel} must be a valid YYYY-MM-DD date` });
      }
      return normalized;
    })
    .messages({
      "any.custom": "{{#message}}",
    });

const optionalIconKeySchema = Joi.alternatives()
  .try(
    Joi.string()
      .trim()
      .valid(...ALLOWED_GOAL_ICON_KEYS),
    Joi.valid(null)
  )
  .optional()
  .messages({
    "alternatives.match": "icon_key must be a valid approved icon key or null",
  });

/** Validate goal public_id (UUID). */
const goalIdParamSchema = Joi.string().guid({ version: "uuidv4" }).required().messages({
  "string.guid": "Goal id must be a valid UUID",
  "any.required": "Goal id is required",
});

/** Schema for POST create goal. Accepts category_id or categoryId. */
const createGoalSchema = Joi.object({
  categoryId: Joi.number().integer().positive().optional().messages({
    "number.base": "categoryId must be a positive integer",
    "number.integer": "categoryId must be a positive integer",
    "number.positive": "categoryId must be a positive integer",
  }),
  category_id: Joi.number().integer().positive().optional().messages({
    "number.base": "category_id must be a positive integer",
    "number.integer": "category_id must be a positive integer",
    "number.positive": "category_id must be a positive integer",
  }),
  name: Joi.string().trim().min(1).max(80).required().messages({
    "string.empty": "Name is required",
    "string.max": "Name must be at most 80 characters",
    "any.required": "Name is required",
  }),
  target_amount_minor: Joi.number().integer().min(1).max(MAX_GOAL_AMOUNT_MINOR).required().messages({
    "number.base": "target_amount_minor must be a positive integer",
    "number.integer": "target_amount_minor must be an integer",
    "number.min": "target_amount_minor must be greater than 0",
    "number.max": "target_amount_minor exceeds supported limit",
    "any.required": "target_amount_minor is required",
  }),
  target_currency: Joi.string().trim().uppercase().length(3).required().messages({
    "string.length": "Currency code must be 3 characters",
    "any.required": "target_currency is required",
  }),
  start_date: strictDateOnlyRequired("start_date"),
  end_date: strictDateOnlyOptionalNullable("end_date"),
  priority: Joi.string()
    .trim()
    .lowercase()
    .valid(...GOAL_PRIORITIES)
    .optional()
    .messages({
      "any.only": `priority must be one of: ${GOAL_PRIORITIES.join(", ")}`,
    }),
  monthly_plan_minor: Joi.number().integer().min(0).max(MAX_GOAL_AMOUNT_MINOR).allow(null).optional().messages({
    "number.base": "monthly_plan_minor must be a non-negative integer or null",
    "number.integer": "monthly_plan_minor must be an integer",
    "number.min": "monthly_plan_minor must be >= 0",
    "number.max": "monthly_plan_minor exceeds supported limit",
  }),
  icon_key: optionalIconKeySchema,
})
  .custom((value, helpers) => {
    if (
      value.categoryId != null &&
      value.category_id != null &&
      Number(value.categoryId) !== Number(value.category_id)
    ) {
      return helpers.error("any.custom", {
        message: "category_id and categoryId must match when both are provided",
      });
    }
    if (value.end_date != null && value.end_date <= value.start_date) {
      return helpers.error("any.custom", {
        message: "end_date must be after start_date",
      });
    }
    return value;
  })
  .messages({
    "any.custom": "{{#message}}",
  })
  .options({ convert: true });

/** Schema for PATCH update goal. */
const updateGoalSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).optional().messages({
    "string.empty": "Name cannot be empty",
    "string.max": "Name must be at most 80 characters",
  }),
  target_amount_minor: Joi.number().integer().min(1).max(MAX_GOAL_AMOUNT_MINOR).optional().messages({
    "number.base": "target_amount_minor must be a positive integer",
    "number.integer": "target_amount_minor must be an integer",
    "number.min": "target_amount_minor must be greater than 0",
    "number.max": "target_amount_minor exceeds supported limit",
  }),
  target_currency: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "Currency code must be 3 characters",
  }),
  end_date: strictDateOnlyOptionalNullable("end_date"),
  status: Joi.string()
    .lowercase()
    .trim()
    .valid(...GOAL_STATUSES)
    .optional()
    .messages({
      "any.only": `status must be one of: ${GOAL_STATUSES.join(", ")}`,
    }),
  priority: Joi.string()
    .trim()
    .lowercase()
    .valid(...GOAL_PRIORITIES)
    .optional()
    .messages({
      "any.only": `priority must be one of: ${GOAL_PRIORITIES.join(", ")}`,
    }),
  monthly_plan_minor: Joi.number().integer().min(0).max(MAX_GOAL_AMOUNT_MINOR).allow(null).optional().messages({
    "number.base": "monthly_plan_minor must be a non-negative integer or null",
    "number.integer": "monthly_plan_minor must be an integer",
    "number.min": "monthly_plan_minor must be >= 0",
    "number.max": "monthly_plan_minor exceeds supported limit",
  }),
  icon_key: optionalIconKeySchema,
})
  .min(1)
  .messages({
    "object.min": "At least one field must be provided for update",
  })
  .options({ convert: true });

const analyticsQuerySchema = Joi.object({
  goal_id: Joi.string().guid({ version: "uuidv4" }).optional().messages({
    "string.guid": "goal_id must be a valid UUID",
  }),
  months: Joi.number().integer().valid(6, 12).default(6).messages({
    "any.only": "months must be 6 or 12",
    "number.base": "months must be 6 or 12",
  }),
  currency: Joi.string().trim().uppercase().length(3).optional().messages({
    "string.length": "currency must be a 3-character currency code",
  }),
  currency_only: Joi.boolean().truthy("true").falsy("false").default(false),
})
  .unknown(false)
  .options({ convert: true });

const validateGoalIdParam = (data) => goalIdParamSchema.validate(data, { abortEarly: false });

const validateCreateGoal = (data) => createGoalSchema.validate(data, { abortEarly: false });

const validateUpdateGoal = (data) => updateGoalSchema.validate(data, { abortEarly: false });

const validateGoalAnalyticsQuery = (data) =>
  analyticsQuerySchema.validate(data ?? {}, { abortEarly: false });

export {
  validateGoalIdParam,
  validateCreateGoal,
  validateUpdateGoal,
  validateGoalAnalyticsQuery,
  parseStrictDateOnly,
};
