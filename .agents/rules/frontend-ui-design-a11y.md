---
trigger: glob
globs: "**/frontend/src/**/*.ts, **/frontend/src/**/*.tsx, **/frontend/src/index.css, **/frontend/tailwind.config.js"
---

# Frontend: Design Language, UI Primitives, and Accessibility

Follow `DESIGN.md` and `frontend/DESIGN_LANGUAGE.md` as the normative UI/motion specification without duplicating token values here.

## Tokens, Surfaces, and Components
- Use semantic tokens (`primary`, `muted`, `destructive`, `card`, `glass-*`, `chart-1..5`, `sidebar-*`) and finance-intent utilities (`text-/bg-trend-positive|trend-negative`, `type-income|type-expense|type-savings`, `status-active|status-inactive`). Never hardcode raw hex/oklch values in components; support light and dark modes.
- Reserve `destructive`/red for errors and destructive actions; color metrics by intent rather than making every icon green.
- Use `tabular-nums` on all monetary values, percentages, counts, KPIs, and right-aligned table numeric columns.
- Decide surface material by density: `.liquid-glass` / `.liquid-glass-strong` / `.liquid-glass-refract` (backed by `LiquidGlassFilter` in `AppShell`) for shell chrome and floating surfaces; opaque `card` for dense/text-heavy data (tables, forms, KPI cards, settings panels). Never stack `backdrop-blur` on tiny elements.
- Prefer `shadcn/ui` + Radix primitives (`components/ui/*`, `AppModal`, `MetricStatCard`, `DataTableBase`) and `lucide-react` icons exclusively. Never use raw `<input type="checkbox">` where shadcn `Checkbox`/`Switch` applies.

## Motion
- Reuse `--motion-fast` / `--motion-standard` / `--motion-slow` (`duration-fast`/`standard`/`slow`, never >500ms) and `--ease-enter` / `--ease-exit` / `--ease-standard` tokens from `frontend/src/index.css`.
- Animate `transform` and `opacity` only; honor `prefers-reduced-motion` and keep initial-viewport motion within budget using CSS + `tw-animate-css` + Radix `data-[state]`.

## Accessibility (WCAG AA)
- Use `<button>` for actions and `<a>`/`Link` for navigation. Any clickable non-interactive element must provide `role="button"`, `tabIndex={0}`, `aria-label`, and Enter/Space `onKeyDown` handling.
- Ensure visible `focus-visible` rings, `Label` or `aria-label` on all inputs, `aria-hidden` on decorative icons, and tooltips on icon-only controls.
