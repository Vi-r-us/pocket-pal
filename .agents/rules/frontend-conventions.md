---
trigger: glob
globs: "**/frontend/src/**/*.ts, **/frontend/src/**/*.tsx, **/frontend/src/**/*.js, **/frontend/src/**/*.jsx"
---

# Frontend: React, Vite, TypeScript, and Data Conventions

## Architecture and Syntax (`frontend/` only)
- React + Vite + TypeScript SPA (not Next.js — do not use Next-specific conventions).
- Respect feature boundaries: `pages/` (route screens), `features/` (domain modules), `components/` (reusable UI), `stores/` (Zustand: `useAuthStore`, `usePrefsStore`, `useUIStore`), `lib/` (shared utilities, API, error handling), `types/` (shared TypeScript interfaces).
- Code style: no semicolons, TypeScript with typed props/payloads/returns, `const` arrow functions, early returns, descriptive `handle*` event handlers, and `cn()` with boolean conditions instead of nested ternaries in `className`.
- Fully implement requested behavior without TODOs, mocked metrics, fake defaults, or placeholder columns.

## Data Fetching, State, and Errors
- Route HTTP calls through the typed `axios` client in `frontend/src/lib/api.ts` and manage server state with `@tanstack/react-query` (`frontend/src/lib/queryClient.ts`).
- Normalize and report client/API errors using `frontend/src/lib/errors/*` and `AppErrorBoundary`.
- Prefer local `useState` for local component UI state; keep Zustand stores minimal and typed.

## Financial Display and View States
- Every data-driven screen/component must handle **loading** (layout-matching skeletons, spinners only inside pending buttons), **empty** (distinguishing no-data onboarding from no-filter-results with Clear filters), and **error** (shared treatment with retry) states.
- Format currency with `Intl.NumberFormat` using locale derived from currency/user preference (do not hardcode `en-IN` for all currencies). Mask sensitive account numbers (`•••• 1234`).
- Keep authoritative financial math on the backend; do not perform floating-point money calculations in UI components.
