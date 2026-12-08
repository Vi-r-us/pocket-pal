# Spec Delta

## Purpose
Defines deterministic, explainable rule-based goal insights ("Things worth a look"), Phase 1 health-rule consistency, priority precedence, contextual goal actions, and non-interactive future-feature disclosures.

## ADDED Requirements

### Requirement: Smart insights evaluate deterministic rules aligned cleanly with Phase 1 goal health
The "Things worth a look" panel SHALL derive compact, explainable insights exclusively from live authenticated goal data and analytics rules—using the same `attribution_warning`, `is_overdue`, `health_status`, `not_started`, and `is_completed` criteria established in Phase 1 without AI inference, external APIs, or persisted generated prose.

#### Scenario: Goals span plan shortfalls, approaching deadlines, not-started, ahead-of-pace, and completed states
- **WHEN** active goals contain a mix of a monthly-plan shortfall, an overdue or approaching deadline, a `not_started` goal, a goal ahead of straight-line pace, or a `completed` milestone
- **THEN** deterministic rules generate concise title, numeric evidence, non-color status badge, and severity ordered by urgency (attribution warnings -> overdue -> monthly-plan shortfall -> approaching deadline -> not started -> ahead of pace -> completed milestones)

#### Scenario: User has only healthy open-ended goals or zero goals
- **WHEN** zero active goals trigger urgent signals or the workspace has no goals
- **THEN** the insights card renders a calm "Looking good" status (or onboarding zero-state guidance when zero goals exist) without fabricating false urgency

### Requirement: Insights prevent duplication, negative completed messaging, and misleading balance claims
The insights rule engine SHALL emit at most one primary insight per goal, suppress deficit/warning signals on `is_completed` or `archived` goals, never claim that allocated savings reside in separate bank reserve accounts, and exclude missing-data signals cleanly.

#### Scenario: A goal is completed or funded via Allocate mode
- **WHEN** an active goal reaches 100% (`is_completed === true`) or was funded via allocated savings
- **THEN** no behind-pace or shortfall warning is raised for that goal, and any positive milestone copy stays factual without claiming separate bank segregation

### Requirement: Every insight provides a functional contextual action or clean status outcome
Each actionable insight SHALL trigger the matching Phase 2/3 workflow directly (`Inspect Goal` details sheet, `Adjust Plan` opening the `Plan` tab, `Add Savings`, or `Try in What-If Planner` selecting that goal cleanly without broken links), and the workspace footer MAY present informational-only Phase 4/future-release labels marked clearly as unavailable.

#### Scenario: User selects an insight action or encounters future-release tags
- **WHEN** a user clicks an insight CTA button (for example `Open in What-If planner` or `Adjust this plan`)
- **THEN** the target goal is selected in the planner or opened in its Detail drawer on the requested tab; non-implemented future concepts remain visually distinct informational tags with zero fake interactive triggers
