import { DataTypes, Model } from "sequelize";

class IdempotencyKey extends Model {}

const defineIdempotencyKeyModel = (sequelize) => {
  IdempotencyKey.init(
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      user_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: "users", key: "user_id" } },
      operation: { type: DataTypes.STRING(64), allowNull: false },
      idempotency_key: { type: DataTypes.STRING(128), allowNull: false },
      request_hash: { type: DataTypes.STRING(64), allowNull: false },
      transfer_group_id: { type: DataTypes.UUID, allowNull: true },
      response_status: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      response_payload: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
    },
    {
      sequelize,
      modelName: "IdempotencyKey",
      tableName: "idempotency_keys",
      underscored: true,
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      indexes: [
        {
          unique: true,
          fields: ["user_id", "operation", "idempotency_key"],
          name: "uq_idempotency_user_op_key",
        },
      ],
    }
  );

  IdempotencyKey.associate = (models) => {
    IdempotencyKey.belongsTo(models.User, { foreignKey: "user_id", as: "user" });
  };

  return IdempotencyKey;
};

export default defineIdempotencyKeyModel;
