---
trigger: glob
globs: "**/backend/src/models/**/*.js, **/backend/src/db/**/*.js, **/backend/src/migrations/**/*.cjs, **/backend/src/seeders/**/*.cjs"
---

# Backend: Sequelize, Models, Migrations, and Seeders

## Models (`backend/src/models/*.model.js`)
- Follow `class ModelName extends Model {}`, `ModelName.init({ ... }, { underscored: true, tableName: "...", ... })`, and `ModelName.associate = (models) => { ... }`.
- Register all models and associations in `backend/src/models/index.js`.
- Use `snake_case` for DB columns and model attributes to match `underscored: true` (e.g., `user_id`, `category_id`, `accounting_date`). Prefer explicit `createdAt`/`updatedAt` mappings when `timestamps: true`.
- Preserve existing `as` association aliases (e.g., Category `as: "group"` / `as: "user"`, CategoryGroup `as: "categories"`) when writing `include` queries.

## Database Connections (`backend/src/db/`)
- `sequelize.js` prefers `DATABASE_URL` (with SSL enabled for non-local hosts) and falls back to discrete `DB_*` env vars.
- `pool.js` / `healthCheck.js` use a lightweight `pg` Pool for health checks.

## Migrations and Seeders (`.cjs`)
- Migrations (`backend/src/migrations/*.cjs`) and seeders (`backend/src/seeders/*.cjs`) use CommonJS for `sequelize-cli` compatibility.
- Use migrations via `sequelize-cli` for schema changes; never rely on `sequelize.sync({ alter: true })` in staging or production.
- Add indexes for foreign keys (`user_id`, `category_id`, etc.) and common query filters/composites (e.g., `(user_id, type)`, `accounting_date`).
- Keep seeders idempotent (check existing rows before inserting) and never delete user-owned data in `down()`.
