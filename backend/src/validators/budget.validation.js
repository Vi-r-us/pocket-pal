import Joi from "joi";

/** Validate yyyyMm as 6-digit YYYYMM (e.g. 202602). */
const yyyyMmParamSchema = Joi.string()
  .pattern(/^(20\d{2})(0[1-9]|1[0-2])$/)
  .required()
  .messages({
    "string.pattern.base": "yyyyMm must be a valid 6-digit YYYYMM (e.g. 202602)",
    "any.required": "yyyyMm is required",
  });

/** Validate categoryId as a positive integer. */
const categoryIdParamSchema = Joi.number().integer().positive().required().messages({
  "number.base": "categoryId must be a number",
  "number.integer": "categoryId must be a positive integer",
  "number.positive": "categoryId must be a positive integer",
  "any.required": "categoryId is required",
});

/** Schema for PUT body: categoryBudgets array. */
const putBudgetSchema = Joi.object({
  categoryBudgets: Joi.array()
    .items(
      Joi.object({
        category_id: Joi.number().integer().positive().required().messages({
          "number.base": "category_id must be a number",
          "any.required": "category_id is required",
        }),
        amount_minor: Joi.number().integer().min(0).required().messages({
          "number.base": "amount_minor must be a number",
          "any.required": "amount_minor is required",
        }),
      })
    )
    .min(1)
    .unique("category_id")
    .required()
    .messages({
      "array.min": "At least one category budget is required",
      "array.unique": "Duplicate category_id in categoryBudgets",
      "any.required": "categoryBudgets is required",
    }),
}).options({ convert: true });

/** Schema for paginated budget drill-down transaction queries. */
const budgetTransactionsQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional().default(1).messages({
    "number.base": "page must be a number",
    "number.integer": "page must be an integer",
    "number.min": "page must be at least 1",
  }),
  limit: Joi.number().integer().min(1).max(50).optional().default(10).messages({
    "number.base": "limit must be a number",
    "number.integer": "limit must be an integer",
    "number.min": "limit must be at least 1",
    "number.max": "limit must be at most 50",
  }),
  sort_order: Joi.string()
    .trim()
    .lowercase()
    .valid("asc", "desc")
    .optional()
    .default("desc")
    .messages({
      "any.only": "sort_order must be one of: asc, desc",
    }),
}).options({ convert: true });

const validateYyyyMmParam = (data) => yyyyMmParamSchema.validate(data, { abortEarly: false });

const validateCategoryIdParam = (data) =>
  categoryIdParamSchema.validate(data, { abortEarly: false, convert: true });

const validatePutBudget = (data) => putBudgetSchema.validate(data, { abortEarly: false });

const validateBudgetTransactionsQuery = (data) =>
  budgetTransactionsQuerySchema.validate(data || {}, { abortEarly: false });

export {
  validateYyyyMmParam,
  validateCategoryIdParam,
  validatePutBudget,
  validateBudgetTransactionsQuery,
};
