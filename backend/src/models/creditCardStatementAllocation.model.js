import { DataTypes, Model } from "sequelize";

class CreditCardStatementAllocation extends Model {}

/**
 * Define CreditCardStatementAllocation model
 * @param {import("sequelize").Sequelize} sequelize
 * @returns {typeof CreditCardStatementAllocation}
 */
const defineCreditCardStatementAllocationModel = (sequelize) => {
  CreditCardStatementAllocation.init(
    {
      allocation_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "users", key: "user_id" } },
      statement_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "credit_card_statements", key: "statement_id" },
      },
      repayment_transaction_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: "transactions", key: "transaction_id" },
      },
      transfer_group_id: { type: DataTypes.UUID, allowNull: true },
      allocated_amount_minor: {
        type: DataTypes.BIGINT,
        allowNull: false,
        validate: { min: 1 },
      },
      allocation_source: {
        type: DataTypes.STRING(24),
        allowNull: false,
        defaultValue: "auto_oldest",
        validate: { isIn: [["auto_oldest", "statement"]] },
      },
    },
    {
      sequelize,
      modelName: "CreditCardStatementAllocation",
      tableName: "credit_card_statement_allocations",
      underscored: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    }
  );

  CreditCardStatementAllocation.associate = (models) => {
    CreditCardStatementAllocation.belongsTo(models.User, { foreignKey: "user_id", as: "user" });
    CreditCardStatementAllocation.belongsTo(models.CreditCardStatement, {
      foreignKey: "statement_id",
      as: "statement",
    });
    CreditCardStatementAllocation.belongsTo(models.Transaction, {
      foreignKey: "repayment_transaction_id",
      as: "repaymentTransaction",
    });
  };

  return CreditCardStatementAllocation;
};

export default defineCreditCardStatementAllocationModel;
