import { DataTypes, Model } from "sequelize";

class CreditCardStatement extends Model {}

/**
 * Define CreditCardStatement model
 * @param {import("sequelize").Sequelize} sequelize
 * @returns {typeof CreditCardStatement}
 */
const defineCreditCardStatementModel = (sequelize) => {
  CreditCardStatement.init(
    {
      statement_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "users", key: "user_id" } },
      account_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "accounts", key: "account_id" } },
      currency_code: { type: DataTypes.STRING(3), allowNull: false, references: { model: "currencies", key: "code" } },
      period_start: { type: DataTypes.DATEONLY, allowNull: false },
      period_end: { type: DataTypes.DATEONLY, allowNull: false },
      statement_date: { type: DataTypes.DATEONLY, allowNull: false },
      due_date: { type: DataTypes.DATEONLY, allowNull: false },
      billed_amount_minor: {
        type: DataTypes.BIGINT,
        allowNull: false,
        validate: { min: 0 },
      },
      minimum_due_minor: {
        type: DataTypes.BIGINT,
        allowNull: true,
        validate: { min: 0 },
      },
      ledger_cycle_net_minor: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0,
      },
      discrepancy_minor: {
        type: DataTypes.BIGINT,
        allowNull: false,
        defaultValue: 0,
      },
      source: {
        type: DataTypes.STRING(32),
        allowNull: false,
        defaultValue: "manual",
      },
      notes: { type: DataTypes.TEXT, allowNull: true },
    },
    {
      sequelize,
      modelName: "CreditCardStatement",
      tableName: "credit_card_statements",
      underscored: true,
      paranoid: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
      validate: {
        validDateOrdering() {
          const pStart = String(this.period_start || "").slice(0, 10);
          const pEnd = String(this.period_end || "").slice(0, 10);
          const sDate = String(this.statement_date || "").slice(0, 10);
          const dDate = String(this.due_date || "").slice(0, 10);
          if (pStart && pEnd && pStart > pEnd) {
            throw new Error("period_start must be on or before period_end");
          }
          if (pEnd && sDate && pEnd > sDate) {
            throw new Error("statement_date must be on or after period_end");
          }
          if (sDate && dDate && sDate > dDate) {
            throw new Error("due_date must be on or after statement_date");
          }
        },
        minimumDoesNotExceedBilled() {
          if (
            this.minimum_due_minor != null &&
            this.billed_amount_minor != null &&
            Number(this.minimum_due_minor) > Number(this.billed_amount_minor)
          ) {
            throw new Error("minimum_due_minor cannot exceed billed_amount_minor");
          }
        },
      },
    }
  );

  CreditCardStatement.associate = (models) => {
    CreditCardStatement.belongsTo(models.User, { foreignKey: "user_id", as: "user" });
    CreditCardStatement.belongsTo(models.Account, { foreignKey: "account_id", as: "account" });
    CreditCardStatement.belongsTo(models.Currency, { foreignKey: "currency_code", as: "currency" });
    CreditCardStatement.hasMany(models.CreditCardStatementAllocation, {
      foreignKey: "statement_id",
      as: "allocations",
    });
  };

  return CreditCardStatement;
};

export default defineCreditCardStatementModel;
