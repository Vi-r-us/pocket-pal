# Spec Delta

## MODIFIED Requirements

### Requirement: Theme architecture supports Midnight Emerald and Frosted Pearl appearances

The application SHALL apply the Frosted Pearl palette and ambient tints in light mode and the Midnight Emerald palette and ambient glows in dark mode using the existing theme preference controls (`light`, `dark`, and `system`), maintaining WCAG 2.1 AA text contrast and compositor-friendly backdrop rendering without `background-attachment: fixed` scroll jank.

#### Scenario: Switching between light and dark themes updates shell and surface tokens consistently
- **WHEN** the user switches theme preference between light and dark (or OS preference changes while set to `system`)
- **THEN** the page backdrop, floating Liquid Glass navigation surfaces, solid data surfaces, semantic finance colors (income, expense, savings), borders, and elevation shadows switch cleanly between Frosted Pearl and Midnight Emerald without unstyled regions, illegible contrast, or fixed-background scroll repaints

### Requirement: iPhone navigation provides a compact header and safe-area-aware floating bottom dock

On mobile viewports (`< 768px`), the application SHALL hide the sidebar, display a compact native-style header with a circular primary action button and a dedicated route-controls sub-row across the entire `< 768px` mobile band (`320px–767px`), and anchor a floating Liquid Glass bottom dock with safe-area bottom clearance (hiding cleanly during mobile transaction multi-selection).

#### Scenario: Mobile viewport preserves route access and safe-area scroll clearance
- **WHEN** a user navigates on any mobile viewport (`320px–767px`)
- **THEN** the route-injected period/toolbar control sits cleanly in the mobile sub-row below the compact header (no `640px–767px` header crowding), the floating Liquid Glass bottom dock stays anchored above home-indicator safe areas (and hides during transaction selection mode), all sections remain reachable, and no simulated iOS clock/battery status bar renders
