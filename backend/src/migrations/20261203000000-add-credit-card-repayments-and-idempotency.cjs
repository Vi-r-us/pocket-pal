"use strict";

module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      ALTER TABLE transactions
      ALTER COLUMN category_id DROP NOT NULL;
    `);

    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'chk_transactions_category_required_unless_transfer'
        ) THEN
          ALTER TABLE transactions
          ADD CONSTRAINT chk_transactions_category_required_unless_transfer
          CHECK (type = 'transfer' OR category_id IS NOT NULL);
        END IF;
      END $$;
    `);

    await sequelize.query(`
      ALTER TABLE transactions
      ADD COLUMN IF NOT EXISTS transfer_group_id UUID NULL;
    `);

    await sequelize.query(`
      UPDATE transactions
      SET transfer_group_id = (metadata->>'transfer_group_id')::uuid
      WHERE transfer_group_id IS NULL
        AND metadata ? 'transfer_group_id'
        AND metadata->>'transfer_group_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_transactions_user_transfer_group
      ON transactions (user_id, transfer_group_id)
      WHERE transfer_group_id IS NOT NULL AND deleted_at IS NULL;
    `);

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS idempotency_keys (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        operation VARCHAR(64) NOT NULL,
        idempotency_key VARCHAR(128) NOT NULL,
        request_hash CHAR(64) NOT NULL,
        transfer_group_id UUID NULL,
        response_status INTEGER NOT NULL DEFAULT 0,
        response_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_idempotency_user_op_key UNIQUE (user_id, operation, idempotency_key)
      );
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_idempotency_keys_created_at
      ON idempotency_keys (created_at);
    `);
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_idempotency_keys_created_at;
    `);

    await sequelize.query(`
      DROP TABLE IF EXISTS idempotency_keys;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_transactions_user_transfer_group;
    `);

    await sequelize.query(`
      ALTER TABLE transactions
      DROP COLUMN IF EXISTS transfer_group_id;
    `);

    await sequelize.query(`
      ALTER TABLE transactions
      DROP CONSTRAINT IF EXISTS chk_transactions_category_required_unless_transfer;
    `);

    await sequelize.query(`
      ALTER TABLE transactions
      ALTER COLUMN category_id SET NOT NULL;
    `);
  },
};
