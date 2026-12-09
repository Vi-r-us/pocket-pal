import "./helpers/testEnv.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const migrationsDir = path.resolve("src", "migrations");
const seedersDir = path.resolve("src", "seeders");

describe("database migrations and seeders structural contracts", () => {
  it("loads all migrations in order and runs up/down cleanly against a mock queryInterface", async () => {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".cjs"))
      .sort();

    assert.ok(files.length >= 6, "Expected existing migration files to be discovered");

    for (const file of files) {
      const migration = require(path.join(migrationsDir, file));
      assert.equal(typeof migration.up, "function", `${file} must export up()`);
      assert.equal(typeof migration.down, "function", `${file} must export down()`);

      const executedSql = [];
      const mockQueryInterface = {
        sequelize: {
          async query(sql) {
            executedSql.push(String(sql));
            return [[], {}];
          },
        },
      };

      await migration.up(mockQueryInterface, {});
      assert.ok(executedSql.length > 0, `${file} up() should execute SQL statements`);

      const downSql = [];
      await migration.down(
        {
          sequelize: {
            async query(sql) {
              downSql.push(String(sql));
              return [[], {}];
            },
          },
        },
        {}
      );
      assert.ok(downSql.length > 0, `${file} down() should execute rollback SQL statements`);
    }
  });

  it("ensures accounting_date migration avoids non-immutable COALESCE expression indexes", async () => {
    const migration = require(path.join(migrationsDir, "20260621000000-add-transaction-accounting-date.cjs"));
    const upQueries = [];
    const downQueries = [];

    await migration.up({ sequelize: { query: async (sql) => upQueries.push(sql) } }, {});
    await migration.down({ sequelize: { query: async (sql) => downQueries.push(sql) } }, {});

    const joinedUp = upQueries.join("\n");
    assert.match(joinedUp, /ADD COLUMN IF NOT EXISTS accounting_date DATE/i);
    assert.match(joinedUp, /idx_transactions_user_accounting_date/i);
    assert.doesNotMatch(joinedUp, /CREATE INDEX[^;]*COALESCE/i);

    const joinedDown = downQueries.join("\n");
    assert.match(joinedDown, /DROP INDEX IF EXISTS idx_transactions_user_accounting_date/i);
    assert.match(joinedDown, /DROP COLUMN IF EXISTS accounting_date/i);
  });

  it("ensures Phase 3 credit card billing migration creates and rolls back statements and allocations cleanly", async () => {
    const migration = require(
      path.join(migrationsDir, "20261204000000-add-credit-card-statements-and-allocations.cjs")
    );
    const upQueries = [];
    const downQueries = [];

    await migration.up({ sequelize: { query: async (sql) => upQueries.push(sql) } }, {});
    await migration.down({ sequelize: { query: async (sql) => downQueries.push(sql) } }, {});

    const joinedUp = upQueries.join("\n");
    assert.match(joinedUp, /CREATE TABLE IF NOT EXISTS credit_card_statements/i);
    assert.match(joinedUp, /CREATE TABLE IF NOT EXISTS credit_card_statement_allocations/i);
    assert.match(joinedUp, /uq_cc_stmt_account_period/i);
    assert.match(joinedUp, /uq_cc_stmt_alloc_stmt_tx/i);

    const joinedDown = downQueries.join("\n");
    const allocDropIdx = joinedDown.indexOf("DROP TABLE IF EXISTS credit_card_statement_allocations");
    const stmtDropIdx = joinedDown.indexOf("DROP TABLE IF EXISTS credit_card_statements");
    assert.ok(allocDropIdx >= 0 && stmtDropIdx > allocDropIdx, "Must drop allocations before statements");
  });

  it("ensures Goals Phase 1 migration extends goals safely without rewriting history and rolls back cleanly", async () => {
    const migration = require(path.join(migrationsDir, "20261208000000-extend-goals-foundation.cjs"));
    const upQueries = [];
    const downQueries = [];

    await migration.up({ sequelize: { query: async (sql) => upQueries.push(sql) } }, {});
    await migration.down({ sequelize: { query: async (sql) => downQueries.push(sql) } }, {});

    const joinedUp = upQueries.join("\n");
    assert.match(joinedUp, /ADD COLUMN IF NOT EXISTS priority VARCHAR\(16\) NOT NULL DEFAULT 'medium'/i);
    assert.match(joinedUp, /chk_goals_priority/i);
    assert.match(joinedUp, /ADD COLUMN IF NOT EXISTS monthly_plan_minor BIGINT NULL/i);
    assert.match(joinedUp, /chk_goals_monthly_plan_nonneg/i);
    assert.match(joinedUp, /ADD COLUMN IF NOT EXISTS icon_key VARCHAR\(64\) NULL/i);
    assert.match(joinedUp, /idx_goals_user_status/i);
    assert.match(joinedUp, /idx_goals_category_id/i);
    assert.match(joinedUp, /uq_goals_category_id/i);
    assert.match(joinedUp, /idx_transactions_user_category_type/i);
    assert.doesNotMatch(joinedUp, /\b(UPDATE|DELETE)\s+(goals|transactions|accounts|categories)\b/i);

    const joinedDown = downQueries.join("\n");
    assert.match(joinedDown, /DROP INDEX IF EXISTS uq_goals_category_id/i);
    assert.match(joinedDown, /DROP INDEX IF EXISTS idx_goals_category_id/i);
    assert.match(joinedDown, /DROP INDEX IF EXISTS idx_goals_user_status/i);
    assert.match(joinedDown, /DROP INDEX IF EXISTS idx_transactions_user_category_type/i);
    assert.match(joinedDown, /DROP COLUMN IF EXISTS icon_key/i);
    assert.match(joinedDown, /DROP COLUMN IF EXISTS monthly_plan_minor/i);
    assert.match(joinedDown, /DROP COLUMN IF EXISTS priority/i);
  });

  it("verifies all CommonJS seeders export up() and down()", () => {
    const files = fs
      .readdirSync(seedersDir)
      .filter((name) => name.endsWith(".cjs"))
      .sort();

    assert.ok(files.length >= 3, "Expected existing seeder files to be discovered");
    for (const file of files) {
      const seeder = require(path.join(seedersDir, file));
      assert.equal(typeof seeder.up, "function", `${file} must export up()`);
      assert.equal(typeof seeder.down, "function", `${file} must export down()`);
    }
  });
});
