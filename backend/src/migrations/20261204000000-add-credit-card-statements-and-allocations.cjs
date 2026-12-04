"use strict";

module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS credit_card_statements (
        statement_id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        account_id INTEGER NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
        currency_code VARCHAR(3) NOT NULL REFERENCES currencies(code),
        period_start DATE NOT NULL,
        period_end DATE NOT NULL,
        statement_date DATE NOT NULL,
        due_date DATE NOT NULL,
        billed_amount_minor BIGINT NOT NULL,
        minimum_due_minor BIGINT NULL,
        ledger_cycle_net_minor BIGINT NOT NULL DEFAULT 0,
        discrepancy_minor BIGINT NOT NULL DEFAULT 0,
        source VARCHAR(32) NOT NULL DEFAULT 'manual',
        notes TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        deleted_at TIMESTAMPTZ NULL,
        CONSTRAINT chk_cc_stmt_dates
          CHECK (period_start <= period_end AND period_end <= statement_date AND statement_date <= due_date),
        CONSTRAINT chk_cc_stmt_billed_nonneg
          CHECK (billed_amount_minor >= 0),
        CONSTRAINT chk_cc_stmt_min_due
          CHECK (minimum_due_minor IS NULL OR (minimum_due_minor >= 0 AND minimum_due_minor <= billed_amount_minor))
      );
    `);

    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_cc_stmt_account_period
      ON credit_card_statements (account_id, period_start, period_end)
      WHERE deleted_at IS NULL;
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_cc_stmt_user_acct_due
      ON credit_card_statements (user_id, account_id, due_date)
      WHERE deleted_at IS NULL;
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_cc_stmt_user_due
      ON credit_card_statements (user_id, due_date)
      WHERE deleted_at IS NULL;
    `);

    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS credit_card_statement_allocations (
        allocation_id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
        statement_id INTEGER NOT NULL REFERENCES credit_card_statements(statement_id) ON DELETE CASCADE,
        repayment_transaction_id INTEGER NOT NULL REFERENCES transactions(transaction_id) ON DELETE CASCADE,
        transfer_group_id UUID NULL,
        allocated_amount_minor BIGINT NOT NULL,
        allocation_source VARCHAR(24) NOT NULL DEFAULT 'auto_oldest',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_cc_stmt_alloc_positive
          CHECK (allocated_amount_minor > 0),
        CONSTRAINT uq_cc_stmt_alloc_stmt_tx
          UNIQUE (statement_id, repayment_transaction_id)
      );
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_cc_stmt_alloc_user_stmt
      ON credit_card_statement_allocations (user_id, statement_id);
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_cc_stmt_alloc_tx
      ON credit_card_statement_allocations (repayment_transaction_id);
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS idx_cc_stmt_alloc_group
      ON credit_card_statement_allocations (transfer_group_id);
    `);
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_cc_stmt_alloc_group;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_cc_stmt_alloc_tx;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_cc_stmt_alloc_user_stmt;
    `);

    await sequelize.query(`
      DROP TABLE IF EXISTS credit_card_statement_allocations;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_cc_stmt_user_due;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS idx_cc_stmt_user_acct_due;
    `);

    await sequelize.query(`
      DROP INDEX IF EXISTS uq_cc_stmt_account_period;
    `);

    await sequelize.query(`
      DROP TABLE IF EXISTS credit_card_statements;
    `);
  },
};
