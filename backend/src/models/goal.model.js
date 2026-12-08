import { DataTypes, Model } from "sequelize";
import { GOAL_PRIORITIES, GOAL_STATUSES } from "../constants/constants.js";
import { isAllowedGoalIconKey } from "../constants/goalIconKeys.js";

class Goal extends Model {}

/**
 * Define Goal model
 * Savings goal with target amount. Linked to a dedicated user-owned savings category for progress tracking.
 */
const defineGoalModel = (sequelize) => {
  Goal.init(
    {
      goal_id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      public_id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        unique: true,
        allowNull: false,
      },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "users", key: "user_id" } },
      name: { type: DataTypes.STRING(80), allowNull: false },
      target_amount_minor: { type: DataTypes.BIGINT, allowNull: false },
      target_currency: {
        type: DataTypes.STRING(3),
        allowNull: false,
        references: { model: "currencies", key: "code" },
      },
      category_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: "categories", key: "category_id" },
      },
      start_date: { type: DataTypes.DATEONLY, allowNull: false },
      end_date: { type: DataTypes.DATEONLY, allowNull: true },
      priority: {
        type: DataTypes.STRING(16),
        allowNull: false,
        defaultValue: "medium",
        validate: {
          isIn: [GOAL_PRIORITIES],
        },
      },
      monthly_plan_minor: {
        type: DataTypes.BIGINT,
        allowNull: true,
        defaultValue: null,
        validate: {
          isNonNegativeWhenPresent(value) {
            if (value !== null && value !== undefined && Number(value) < 0) {
              throw new Error("monthly_plan_minor must be >= 0");
            }
          },
        },
      },
      icon_key: {
        type: DataTypes.STRING(64),
        allowNull: true,
        defaultValue: null,
        validate: {
          isValidGoalIconKey(value) {
            if (!isAllowedGoalIconKey(value)) {
              throw new Error("icon_key must be an approved goal icon key or null");
            }
          },
        },
      },
      status: {
        type: DataTypes.ENUM(...GOAL_STATUSES),
        allowNull: false,
        defaultValue: "active",
      },
    },
    {
      sequelize,
      underscored: true,
      modelName: "Goal",
      tableName: "goals",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      indexes: [
        { fields: ["user_id"], name: "idx_goals_user_id" },
        { fields: ["public_id"], name: "idx_goals_public_id" },
        { fields: ["status"], name: "idx_goals_status" },
        { fields: ["user_id", "status"], name: "idx_goals_user_status" },
        { fields: ["category_id"], name: "idx_goals_category_id" },
      ],
    }
  );

  Goal.associate = (models) => {
    Goal.belongsTo(models.User, { foreignKey: "user_id", as: "user" });
    Goal.belongsTo(models.Category, { foreignKey: "category_id", as: "category" });
    Goal.belongsTo(models.Currency, { foreignKey: "target_currency", as: "currency" });
  };

  return Goal;
};

export default defineGoalModel;
