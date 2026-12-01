---
name: pocketpal-financial-review
description: Reviews PocketPal changes involving financial calculations, transactions, balances, budgets, savings, transfers, goals, and currency handling. Use during implementation and verification of related features.
---

# PocketPal Financial Review

## Step 1: Inspect the implementation

Read the relevant models, services, controllers,
validators, frontend hooks, and utilities.

Identify established financial invariants.

## Step 2: Analyze affected behavior

Check:
- Transaction creation, edits, and deletion
- Account balance updates
- Transfers between accounts
- Savings and goal calculations
- Budget period calculations
- Accounting dates and timezone handling
- Currency conversion and amount precision
- User ownership and authorization

Only evaluate behavior relevant to the change.

## Step 3: Verify

Use existing project test tooling where available.

Test relevant happy paths, failures, boundary cases,
and regression scenarios.

Never execute tests against production financial data.

## Step 4: Report

Summarize:
1. Verified invariants
2. Potential defects
3. Tests executed and results
4. Missing coverage
5. Recommended fixes

Never report a check as passed unless it was executed.