"use strict";

module.exports = {
  async up(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      ALTER TABLE transactions
      ADD COLUMN IF NOT EXISTS notes TEXT;
    `);
  },

  async down(queryInterface) {
    const { sequelize } = queryInterface;

    await sequelize.query(`
      ALTER TABLE transactions
      DROP COLUMN IF EXISTS notes;
    `);
  },
};
