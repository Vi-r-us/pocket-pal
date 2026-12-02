# liquid-glass-shell-theme Specification

## Purpose

Defines the Midnight Emerald (dark) and Frosted Pearl (light) Liquid Glass v3 theme architecture, surface hierarchy, accessibility fallbacks, and responsive navigation shell across desktop, tablet (iPad portrait and landscape), and mobile (iPhone) viewports for all authenticated PocketPal routes.

## Requirements

### Requirement: Theme architecture supports Midnight Emerald and Frosted Pearl appearances

The application SHALL apply the Frosted Pearl palette and ambient tints in light mode and the Midnight Emerald palette and ambient glows in dark mode using the existing theme preference controls (`light`, `dark`, and `system`), maintaining WCAG 2.1 AA text contrast and compositor-friendly backdrop rendering without `background-attachment: fixed` scroll jank.

#### Scenario: Switching between light and dark themes updates shell and surface tokens consistently
- **WHEN** the user switches theme preference between light and dark (or OS preference changes while set to `system`)
- **THEN** the page backdrop, floating Liquid Glass navigation surfaces, solid data surfaces, semantic finance colors (income, expense, savings), borders, and elevation shadows switch cleanly between Frosted Pearl and Midnight Emerald without unstyled regions, illegible contrast, or fixed-background scroll repaints

### Requirement: Liquid Glass surfaces honor accessibility and density rules

Liquid Glass translucency, blur, and specular edge highlights SHALL be restricted to navigation chrome and floating surfaces, while dense tabular and form content remains on legible solid card surfaces; accessibility media preferences SHALL degrade translucency and motion gracefully.

#### Scenario: Reduced transparency or increased contrast disables translucent blur
- **WHEN** the user's environment sets `prefers-reduced-transparency: reduce` or `prefers-contrast: more`
- **THEN** Liquid Glass navigation and overlay surfaces fall back to near-opaque surfaces with visible borders and zero backdrop blur

#### Scenario: Reduced motion suppresses non-essential transitions
- **WHEN** the user's environment sets `prefers-reduced-motion: reduce`
- **THEN** hover lifts, route mount transitions, and panel transitions resolve immediately without decorative motion

### Requirement: Desktop navigation uses a floating Liquid Glass sidebar and inline page header

On desktop viewports (`1280px` and wider, and collapsible on `1024px+` when expanded), the application SHALL present a floating rounded Liquid Glass sidebar with brand header, workspace navigation items with a glowing active accent indicator, and an interactive bottom user summary trigger, paired with an inline page header inside the scrollable main region.

#### Scenario: Desktop sidebar highlights active route and preserves header controls
- **WHEN** a user views any authenticated route on a desktop viewport
- **THEN** the floating Liquid Glass sidebar displays all six navigation routes with the active route emphasized by a chip surface and accent indicator bar, the inline header shows the page title, subtitle, route-specific toolbar controls, primary creation button (when configured), and header profile menu trigger, and no simulated device bezel or browser studio controls appear

#### Scenario: Clicking sidebar user summary opens the account profile menu
- **WHEN** a user activates the bottom profile trigger in the expanded desktop sidebar or collapsed tablet rail (`>= 768px`)
- **THEN** the compact account profile popover opens anchored cleanly inside the viewport and restores focus to that trigger on Escape or dismissal

### Requirement: iPad navigation adapts to portrait and landscape tablet viewports

On tablet viewports (`768px` through `1279px`), the application SHALL render a compact floating Liquid Glass icon-rail sidebar with accessible labels and tooltips instead of the mobile bottom dock, supporting both portrait and landscape orientations without horizontal overflow.

#### Scenario: Tablet viewport renders floating icon rail without bottom dock overlap
- **WHEN** a user opens PocketPal on a tablet viewport in portrait (`768px`) or landscape (`1024px–1194px`)
- **THEN** navigation renders as a compact floating Liquid Glass icon rail on the left edge, each icon control exposes an accessible name and visible focus ring, the mobile bottom dock is hidden, and page content across Dashboard, Accounts, Transactions, Budgets, Goals, and Settings renders without horizontal clipping

### Requirement: iPhone navigation provides a compact header and safe-area-aware floating bottom dock

On mobile viewports (`< 768px`, `320px–767px`), the application SHALL hide the sidebar, display a compact native-style header with a circular primary action button, profile avatar trigger, and a dedicated route-controls sub-row, and anchor a high-legibility Liquid Glass bottom dock with darker Midnight Emerald / Frosted Pearl translucent fills, specular rim highlights, and generous safe-area bottom scroll clearance so the last list item clears the dock completely.

#### Scenario: Mobile viewport preserves route access and safe-area scroll clearance
- **WHEN** a user navigates or scrolls long content on a mobile viewport (`320px–767px`) in Midnight Emerald or Frosted Pearl
- **THEN** the route-injected period/toolbar control sits cleanly in the mobile sub-row below the compact header (no `640px–767px` header crowding), the floating Liquid Glass bottom dock renders with substantial theme-tinted backdrop opacity, specular rim highlight, higher-contrast `--soft` inactive labels, and clear active-tab treatment above the device home-indicator inset, all authenticated sections (including Settings) remain reachable from mobile navigation or header profile controls, the dock yields cleanly during mobile transaction selection mode, accessibility media preferences disable blur cleanly, the main scroll area provides `136px` plus safe-area bottom clearance so the last item scrolls past the dock, and no simulated iOS status bar is rendered

### Requirement: Shared shell preserves existing cross-route header and layout contracts

Updates to the shell, cards, or table primitives SHALL NOT regress layout, header month pickers, overflow actions, or primary creation buttons on Dashboard, Accounts, Budgets, Goals, or Settings.

#### Scenario: Route-injected header controls and primary actions continue to work on other pages
- **WHEN** a user visits Budgets or Accounts and interacts with the header month picker, overflow menu (`Copy month`), or primary header action button (`Add Account`, `Add Budget`, `Add Transaction`)
- **THEN** the controls render cleanly at all responsive breakpoints and trigger the exact existing page behaviors

### Requirement: Account profile menu provides a compact identity card and responsive overlay

The header avatar trigger and desktop/tablet sidebar profile trigger SHALL open an accessible account menu displaying only the authenticated user's avatar, display name, and email above Settings and Log out actions, using an anchored collision-safe translucent card on desktop/tablet and a bottom sheet on mobile (`< 768px`).

#### Scenario: Profile menu displays live account identity without joined date or username clutter
- **WHEN** an authenticated user opens the account menu from the header avatar or sidebar footer (`>= 768px`)
- **THEN** the menu displays the user's avatar image or initials fallback, display name, and email (plus live refresh or error status if active) without showing joined date or username metadata

#### Scenario: Settings and Log out actions preserve real navigation and session termination
- **WHEN** the user activates Settings or Log out inside the profile menu
- **THEN** Settings closes the menu and navigates to `/settings`, while Log out executes the live logout request, surfaces inline logout failures on error, clears auth state, and redirects to `/login` on success

#### Scenario: Mobile and desktop overlays handle viewport bounds cleanly
- **WHEN** the user opens the account menu on mobile (`< 768px`) versus desktop/tablet (`>= 768px`)
- **THEN** desktop/tablet anchors a compact translucent popover within viewport collision margins (`285px` target width) and mobile presents a safe-area-aware bottom sheet with drag handle, focus return, and `prefers-reduced-transparency` opaque fallback
