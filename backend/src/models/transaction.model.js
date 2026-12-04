import { DataTypes, Model } from "sequelize";
import { VALID_LEDGER_TRANSACTION_TYPES } from "../constants/constants.js";

class Transaction extends Model {}

const defineTransactionModel = (sequelize) => {
  Transaction.init(
    {
      transaction_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "users", key: "user_id" } },
      account_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "accounts", key: "account_id" } },
      fx_rate_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "fx_rates", key: "fx_rate_id" } },
      category_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "categories", key: "category_id" },
      },
      transfer_group_id: { type: DataTypes.UUID, allowNull: true },

      amount_minor: { type: DataTypes.BIGINT, allowNull: false },
      currency: { type: DataTypes.STRING(3), allowNull: false, references: { model: "currencies", key: "code" } },

      base_currency: { type: DataTypes.STRING(3), allowNull: false, references: { model: "currencies", key: "code" } },
      amount_base_minor: { type: DataTypes.BIGINT, allowNull: false },

      // Keep legacy aliases during transition and support paired transfer & refund ledger types.
      type: { type: DataTypes.STRING(20), allowNull: false, validate: { isIn: [VALID_LEDGER_TRANSACTION_TYPES] } },

      source: {
        type: DataTypes.ENUM("manual", "recurring", "transfer", "external"),
        allowNull: false,
        defaultValue: "manual",
      }, // manual, recurring, transfer, external
      description: { type: DataTypes.TEXT, allowNull: true, defaultValue: "" },
      notes: { type: DataTypes.TEXT, allowNull: true, defaultValue: null },
      metadata: { type: DataTypes.JSONB, allowNull: true },

      timestamp: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      accounting_date: { type: DataTypes.DATEONLY, allowNull: true },
    },
    {
      sequelize,
      modelName: "Transaction",
      tableName: "transactions",
      underscored: true,
      paranoid: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      deletedAt: "deleted_at",
      validate: {
        categoryRequiredUnlessTransfer() {
          if (String(this.type || "").toLowerCase() !== "transfer" && this.category_id == null) {
            throw new Error("category_id is required unless transaction type is transfer");
          }
        },
      },
    }
  );

  Transaction.associate = (models) => {
    Transaction.belongsTo(models.Account, { foreignKey: "account_id", as: "account" });
    Transaction.belongsTo(models.FXRate, { foreignKey: "fx_rate_id", as: "fxRate" });
    Transaction.belongsTo(models.Category, { foreignKey: "category_id", as: "category" });
    if (models.CreditCardStatementAllocation) {
      Transaction.hasMany(models.CreditCardStatementAllocation, {
        foreignKey: "repayment_transaction_id",
        as: "statementAllocations",
      });
    }
  };

  return Transaction;
};

export default defineTransactionModel;
