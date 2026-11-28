---
name: pocketpal-frontend
description: Builds and updates PocketPal React, Vite, and TypeScript UI screens, feature modules, API integrations, and styling in frontend/. Use when implementing pages, modals, tables, charts, forms, state stores, or design-system updates.
---

# PocketPal Frontend

## Step 1: Inspect feature boundaries and design specs

Read the relevant frontend modules and specs before editing:
- Routing and shell: `frontend/src/main.tsx`, `frontend/src/App.tsx`, `frontend/src/components/routing/AuthGuard.tsx`, `frontend/src/components/layout/AppShell.tsx`, `frontend/src/contexts/PageHeaderControlsContext.tsx`
- Domain and shared UI: `frontend/src/pages/`, `frontend/src/features/<domain>/`, `frontend/src/components/` (`cards/`, `charts/`, `data-table/`, `modals/`, `ui/`)
- State, API, errors, types: `frontend/src/stores/` (`useAuthStore.ts`, `usePrefsStore.ts`, `useUIStore.ts`), `frontend/src/lib/api.ts`, `frontend/src/lib/queryClient.ts`, `frontend/src/lib/errors/`, `frontend/src/types/`
- Design system: `DESIGN.md`, `frontend/DESIGN_LANGUAGE.md`, `frontend/src/index.css`, `frontend/tailwind.config.js`

## Step 2: Implement UI, state, and API integration

1. **Syntax & TypeScript (`frontend/tsconfig.app.json`)**:
   - Use TypeScript with typed props, API envelopes (`ApiEnvelope<TData>`), and return types; import via the `@/` alias (`frontend/vite.config.ts`).
   - Follow frontend formatting: no semicolons, `const` arrow functions, early returns, `handle*` event handlers, and `cn()` with boolean conditions instead of nested ternaries in `className`.
2. **Data fetching, state, and errors**:
   - Call backend endpoints through `api` in `frontend/src/lib/api.ts` (uses `axios` with `withCredentials: true`, 401 refresh retry, and `ApiError` normalization) and `@tanstack/react-query` (`queryClient.ts`) or existing domain hooks.
   - Normalize inline/runtime errors using `frontend/src/lib/errors/normalize.ts` (`getInlineErrorMessage`, `toAppError`) and let unexpected render errors hit `AppErrorBoundary`.
   - Use `useState` for local component state and existing Zustand stores (`useAuthStore`, `usePrefsStore`, `useUIStore`) for shared auth, theme/currency preferences, and overlay/sidebar state.
3. **Design language & financial display**:
   - Use semantic tokens and intent utilities (`trend-positive`/`trend-negative`, `type-income`/`type-expense`/`type-savings`, `status-active`/`status-inactive`) in light and dark modes; never hardcode raw hex/oklch values in components.
   - Apply `.liquid-glass` / `.liquid-glass-strong` / `.liquid-glass-refract` (with `LiquidGlassFilter` in `AppShell`) to shell chrome and floating overlays only; keep tables, forms, KPI cards, and settings panels on opaque `card`.
   - Compose `shadcn/ui` + Radix primitives (`components/ui/*`, `AppModal`, `MetricStatCard`, `DataTableBase`) and `lucide-react` icons exclusively; avoid raw `<input type="checkbox">`.
   - Format monetary values with `Intl.NumberFormat` (locale derived from currency/user preference), apply `tabular-nums` and right-alignment in tables, mask account numbers (`•••• 1234`), and leave authoritative money math to the backend.
   - Reuse `--motion-fast`/`standard`/`slow` and `--ease-enter`/`exit`/`standard` tokens (animate `transform`/`opacity` only, honor `prefers-reduced-motion`).
4. **View states & accessibility**:
   - Provide layout-matching loading skeletons (spinners only inside pending buttons), actionable empty states (onboarding vs. filtered-empty with Clear filters), and consistent error-retry states.
   - Ensure semantic `<button>` / `<a>`, visible `focus-visible` rings, `Label` or `aria-label` on inputs, `aria-hidden` on decorative icons, and tooltips on icon-only controls.

## Step 3: Verify

1. From `frontend/`, run:
   - `npm run lint` (`eslint .`)
   - `npm run build` (`tsc -b && vite build`) to catch strict TypeScript errors (`noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`) and Vite bundling issues.
2. Inspect modified screens/components for light and dark theme contrast, desktop/mobile responsiveness, loading/empty/error states, and keyboard navigation. Note that `frontend/package.json` currently defines no `test` script.
