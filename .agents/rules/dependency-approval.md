---
trigger: model_decision
description: Apply whenever considering, proposing, installing, or updating any npm package or dependency in backend/ or frontend/.
---

# Dependency Approval Gate

Do not add any new npm dependency to `backend/package.json` or `frontend/package.json` without explicit user approval first.

Before writing code that imports a new library:
1. Check whether existing dependencies already cover the need (for example, `frontend/` already includes `axios`, `zustand`, `react-router-dom`, `@tanstack/react-query`, `react-hook-form`, `zod`, `date-fns`, `recharts`, `lucide-react`, `sonner`, and `tw-animate-css`; `backend/` already includes `express`, `sequelize`, `joi`, `pino`, `multer`, `csv-parse`, and `exceljs`).
2. Ask the user for approval and provide:
   - Why the library is needed
   - Alternatives using existing dependencies or standard APIs
   - Tradeoffs (bundle size, maintenance, complexity)
   - Exact files that will change
3. If the user declines, implement using existing tools.
