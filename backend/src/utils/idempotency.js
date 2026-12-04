import { createHash } from "node:crypto";
import { sequelize } from "../db/sequelize.js";
import { IdempotencyKey } from "../models/index.js";
import ApiError from "./ApiError.js";

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:/-]{1,128}$/;

function canonicalizeValue(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalizeValue);
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      const normalized = canonicalizeValue(value[key]);
      if (normalized !== undefined) {
        out[key] = normalized;
      }
    }
    return out;
  }
  return value;
}

export function resolveIdempotencyKey(req) {
  const headerKey = typeof req?.get === "function" ? req.get("Idempotency-Key") : req?.headers?.["idempotency-key"];
  const raw = headerKey !== undefined && headerKey !== null && String(headerKey).trim() !== ""
    ? headerKey
    : req?.body?.idempotency_key;

  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return null;
  }

  const trimmed = String(raw).trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
    throw new ApiError(
      400,
      "Idempotency-Key must be 1-128 characters using letters, numbers, or . _ : / -"
    );
  }
  return trimmed;
}

export function computeRequestHash(operation, userId, targetId, payload) {
  const canonical = JSON.stringify(
    canonicalizeValue({
      operation,
      user_id: Number(userId),
      target_id: Number(targetId),
      payload,
    })
  );
  return createHash("sha256").update(canonical).digest("hex");
}

function isUniqueConstraintError(error) {
  return (
    error?.name === "SequelizeUniqueConstraintError" ||
    error?.parent?.code === "23505" ||
    error?.original?.code === "23505"
  );
}

/**
 * Execute an account-mutating operation atomically with optional persistent PostgreSQL idempotency.
 */
export async function executeWithIdempotency({
  userId,
  operation,
  targetId,
  idempotencyKey,
  payloadForHash,
  executor,
}) {
  if (!idempotencyKey) {
    const result = await sequelize.transaction(async (dbTransaction) => executor(dbTransaction));
    return {
      replay: false,
      statusCode: result.statusCode || 201,
      payload: result.payload,
    };
  }

  const requestHash = computeRequestHash(operation, userId, targetId, payloadForHash);

  const existing = await IdempotencyKey.findOne({
    where: {
      user_id: userId,
      operation,
      idempotency_key: idempotencyKey,
    },
  });

  if (existing && Number(existing.response_status) > 0) {
    if (existing.request_hash !== requestHash) {
      throw new ApiError(409, "Idempotency-Key was already used with a different request payload");
    }
    return {
      replay: true,
      statusCode: Number(existing.response_status) || 201,
      payload: existing.response_payload,
    };
  }

  try {
    const result = await sequelize.transaction(async (dbTransaction) => {
      const reserved = await IdempotencyKey.create(
        {
          user_id: userId,
          operation,
          idempotency_key: idempotencyKey,
          request_hash: requestHash,
          transfer_group_id: null,
          response_status: 0,
          response_payload: {},
        },
        { transaction: dbTransaction }
      );

      const executionResult = await executor(dbTransaction);
      const statusCode = executionResult.statusCode || 201;

      await reserved.update(
        {
          transfer_group_id: executionResult.transferGroupId ?? null,
          response_status: statusCode,
          response_payload: executionResult.payload,
        },
        { transaction: dbTransaction }
      );

      return executionResult;
    });

    return {
      replay: false,
      statusCode: result.statusCode || 201,
      payload: result.payload,
    };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (isUniqueConstraintError(error)) {
      const committed = await IdempotencyKey.findOne({
        where: {
          user_id: userId,
          operation,
          idempotency_key: idempotencyKey,
        },
      });
      if (committed && Number(committed.response_status) > 0) {
        if (committed.request_hash !== requestHash) {
          throw new ApiError(409, "Idempotency-Key was already used with a different request payload");
        }
        return {
          replay: true,
          statusCode: Number(committed.response_status) || 201,
          payload: committed.response_payload,
        };
      }
      throw new ApiError(409, "A request with this Idempotency-Key is already in progress or conflicting");
    }
    throw error;
  }
}
