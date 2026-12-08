"use strict";

/**
 * Extend goals table for Phase 1 foundation:
 * - Add priority, monthly_plan_minor, and icon_key with backward-compatible defaults.
 * - Add goal lookup indexes and guarded partial unique index on goals.category_id.
 * - Add partial index on transactions(user_id, category_id, type) for goal/category reads.
 */
module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      ALTER TABLE goals
      ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'medium';
    `);

    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'chk_goals_priority'
        ) THEN
          ALTER TABLE goals
          ADD CONSTRAINT chk_goals_priority
          CHECK (priority IN ('high', 'medium', 'low'));
        END IF;
      END $$;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      ADD COLUMN IF NOT EXISTS monthly_plan_minor BIGINT NULL;
    `);

    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'chk_goals_monthly_plan_nonneg'
        ) THEN
          ALTER TABLE goals
          ADD CONSTRAINT chk_goals_monthly_plan_nonneg
          CHECK (monthly_plan_minor IS NULL OR monthly_plan_minor >= 0);
        END IF;
      END $$;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      ADD COLUMN IF NOT EXISTS icon_key VARCHAR(64) NULL;
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_goals_user_status
      ON goals (user_id, status);
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_goals_category_id
      ON goals (category_id)
      WHERE category_id IS NOT NULL;
    `);

    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM goals
          WHERE category_id IS NOT NULL
          GROUP BY category_id
          HAVING COUNT(*) > 1
        ) THEN
          CREATE UNIQUE INDEX IF NOT EXISTS uq_goals_category_id
          ON goals (category_id)
          WHERE category_id IS NOT NULL;
        ELSE
          RAISE NOTICE 'Skipped uq_goals_category_id creation because legacy goals share a category_id.';
        END IF;
      END $$;
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_transactions_user_category_type
      ON transactions (user_id, category_id, type)
      WHERE deleted_at IS NULL;
    `);
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_transactions_user_category_type;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS uq_goals_category_id;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_goals_category_id;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_goals_user_status;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      DROP CONSTRAINT IF EXISTS chk_goals_monthly_plan_nonneg;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      DROP CONSTRAINT IF EXISTS chk_goals_priority;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      DROP COLUMN IF EXISTS icon_key;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      DROP COLUMN IF EXISTS monthly_plan_minor;
    `);

    await sequelize.query(`
      ALTER TABLE goals
      DROP COLUMN IF EXISTS priority;
    `);
  },
};
