import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  INITIAL_CREATE_SESSION_STATE,
  closeCreateSessionState,
  closeLauncherState,
  evaluateModalDismissAttempt,
  formatCreateSuccessMessage,
  getLauncherGridNextIndex,
  invalidateFinancialWorkspaceQueries,
  mergeCreateContext,
  openCreateSessionState,
  openLauncherState,
  recordCreateSuccessState,
  shouldRestoreLauncherFocusOnClose,
  toggleLauncherState,
} from "@/features/create/createSessionLogic"
import { LAUNCHER_OPTIONS } from "@/features/create/types"

describe("Dashboard v3 Phase 3 — Universal Create Coordinator & Launcher State", () => {
  it("exposes exactly four approved entity launcher options with valid titles and subtitles", () => {
    assert.equal(LAUNCHER_OPTIONS.length, 4)
    assert.deepEqual(
      LAUNCHER_OPTIONS.map((item) => [item.kind, item.title]),
      [
        ["transaction", "Transaction"],
        ["account", "Account"],
        ["budget", "Budget"],
        ["goal", "Goal"],
      ],
    )
  })

  it("toggles launcher cleanly and blocks opening launcher while a creation dialog is active", () => {
    const opened = openLauncherState(INITIAL_CREATE_SESSION_STATE)
    assert.equal(opened.isLauncherOpen, true)

    const closed = toggleLauncherState(opened)
    assert.equal(closed.isLauncherOpen, false)

    const launched = openCreateSessionState(opened, "transaction", {
      source: "universal-launcher",
    })
    assert.equal(launched.isLauncherOpen, false)
    assert.equal(launched.activeSession?.kind, "transaction")

    // Attempting to open launcher while dialog is active is a no-op
    const blockedLauncher = openLauncherState(launched)
    assert.equal(blockedLauncher.isLauncherOpen, false)
  })

  it("enforces single-active-session lock across rapid repeated openCreate calls", () => {
    const first = openCreateSessionState(
      openLauncherState(INITIAL_CREATE_SESSION_STATE),
      "account",
      { source: "universal-launcher" },
    )
    assert.equal(first.activeSession?.kind, "account")
    assert.equal(first.activeSession?.sessionKey, 1)

    const duplicate = openCreateSessionState(first, "goal", {
      source: "universal-launcher",
    })
    assert.equal(duplicate.activeSession?.kind, "account")
    assert.equal(duplicate.activeSession?.sessionKey, 1)

    const closed = closeCreateSessionState(duplicate)
    assert.equal(closed.activeSession, null)

    const next = openCreateSessionState(closed, "goal")
    assert.equal(next.activeSession?.kind, "goal")
    assert.equal(next.activeSession?.sessionKey, 2)
  })

  it("inherits Dashboard selected reporting month and currency defaults into launch context safely", () => {
    const mergedFromDashboard = mergeCreateContext(
      { initialBudgetYyyyMm: 202610, preferredCurrencyCode: "USD" },
      { source: "universal-launcher" },
    )
    assert.equal(mergedFromDashboard.initialBudgetYyyyMm, 202610)
    assert.equal(mergedFromDashboard.preferredCurrencyCode, "USD")

    const explicitOverride = mergeCreateContext(
      { initialBudgetYyyyMm: 202610, preferredCurrencyCode: "USD" },
      { initialBudgetYyyyMm: 202612, preferredCurrencyCode: "EUR", source: "page-primary" },
    )
    assert.equal(explicitOverride.initialBudgetYyyyMm, 202612)
    assert.equal(explicitOverride.preferredCurrencyCode, "EUR")

    // Rejects invalid YYYYMM defaults safely
    const safeFallback = mergeCreateContext({ initialBudgetYyyyMm: 202613 })
    assert.ok(safeFallback.initialBudgetYyyyMm)
    assert.notEqual(safeFallback.initialBudgetYyyyMm, 202613)
  })

  it("records entity creation outcomes, bumps revisions, formats toasts, and closes cleanly", () => {
    const opened = openCreateSessionState(INITIAL_CREATE_SESSION_STATE, "budget", {
      initialBudgetYyyyMm: 202609,
    })
    const completed = recordCreateSuccessState(opened, {
      kind: "budget",
      yyyyMm: 202609,
    })
    assert.equal(completed.activeSession, null)
    assert.equal(completed.isLauncherOpen, false)
    assert.equal(completed.revisions.budget, 1)
    assert.equal(completed.revisions.transaction, 0)
    assert.equal(completed.lastCreatedResult?.kind, "budget")

    assert.equal(
      formatCreateSuccessMessage({ kind: "transaction" }),
      "Transaction created",
    )
    assert.equal(formatCreateSuccessMessage({ kind: "account" }), "Account created")
    assert.equal(
      formatCreateSuccessMessage({ kind: "budget", yyyyMm: 202609 }),
      "Budgets saved for September 2026",
    )
    assert.equal(
      formatCreateSuccessMessage({ kind: "goal", goalName: "Emergency Fund" }),
      'Created "Emergency Fund".',
    )
  })

  it("invalidates all financial workspace query domains cleanly", async () => {
    const seenKeys: string[] = []
    await invalidateFinancialWorkspaceQueries({
      invalidateQueries: async (arg) => {
        if (Array.isArray(arg?.queryKey)) {
          seenKeys.push(String(arg.queryKey[0]))
        }
      },
    })
    assert.deepEqual(seenKeys.sort(), [
      "accounts",
      "budgets",
      "categories",
      "goals",
      "transactions",
    ])

    const closed = closeLauncherState(openLauncherState(INITIAL_CREATE_SESSION_STATE))
    assert.equal(closed.isLauncherOpen, false)
  })

  it("evaluates dirty, submitting, nested portal, and discard-confirm modal dismiss guards safely", () => {
    assert.equal(
      evaluateModalDismissAttempt({
        isSubmitting: true,
        isDiscardConfirmOpen: false,
        isDirty: false,
      }),
      "block",
    )
    assert.equal(
      evaluateModalDismissAttempt({
        isSubmitting: false,
        isDiscardConfirmOpen: true,
        isDirty: true,
      }),
      "block",
    )
    assert.equal(
      evaluateModalDismissAttempt({
        isSubmitting: false,
        isDiscardConfirmOpen: false,
        isDirty: true,
        isNestedPortalTarget: true,
      }),
      "allow",
    )
    assert.equal(
      evaluateModalDismissAttempt({
        isSubmitting: false,
        isDiscardConfirmOpen: false,
        isDirty: true,
      }),
      "prompt-discard",
    )
    assert.equal(
      evaluateModalDismissAttempt({
        isSubmitting: false,
        isDiscardConfirmOpen: false,
        isDirty: false,
      }),
      "allow",
    )
  })

  it("navigates the 2x2 launcher grid with keyboard arrows, Home, and End", () => {
    assert.equal(getLauncherGridNextIndex(0, "ArrowRight"), 1)
    assert.equal(getLauncherGridNextIndex(3, "ArrowRight"), 0)
    assert.equal(getLauncherGridNextIndex(0, "ArrowLeft"), 3)
    assert.equal(getLauncherGridNextIndex(0, "ArrowDown"), 2)
    assert.equal(getLauncherGridNextIndex(2, "ArrowUp"), 0)
    assert.equal(getLauncherGridNextIndex(1, "Home"), 0)
    assert.equal(getLauncherGridNextIndex(1, "End"), 3)
    assert.equal(getLauncherGridNextIndex(1, "Enter"), null)
  })

  it("suppresses launcher close focus restore only when transitioning to a creation form", () => {
    assert.equal(
      shouldRestoreLauncherFocusOnClose({
        restoreFocusOption: undefined,
        suppressLauncherCloseFocusRestore: true,
      }),
      false,
    )
    assert.equal(
      shouldRestoreLauncherFocusOnClose({
        restoreFocusOption: false,
        suppressLauncherCloseFocusRestore: false,
      }),
      false,
    )
    assert.equal(
      shouldRestoreLauncherFocusOnClose({
        restoreFocusOption: undefined,
        suppressLauncherCloseFocusRestore: false,
      }),
      true,
    )
  })

  it("supports direct-page launches with explicit entity context and preserves revision isolation", () => {
    const withPageDefault = openCreateSessionState(
      INITIAL_CREATE_SESSION_STATE,
      "account",
      {
        source: "page-primary",
        defaultAccountType: "credit_card",
        preferredCurrencyCode: "EUR",
      },
      { initialBudgetYyyyMm: 202611, preferredCurrencyCode: "USD" },
    )
    assert.equal(withPageDefault.activeSession?.kind, "account")
    assert.equal(withPageDefault.activeSession?.context.defaultAccountType, "credit_card")
    assert.equal(withPageDefault.activeSession?.context.preferredCurrencyCode, "EUR")
    assert.equal(withPageDefault.isLauncherOpen, false)

    const afterAccount = recordCreateSuccessState(withPageDefault, {
      kind: "account",
      accountId: 42,
    })
    assert.equal(afterAccount.revisions.account, 1)
    assert.equal(afterAccount.revisions.transaction, 0)
    assert.equal(afterAccount.revisions.budget, 0)
    assert.equal(afterAccount.revisions.goal, 0)
    assert.equal(afterAccount.lastCreatedResult?.kind, "account")
    assert.equal(
      afterAccount.lastCreatedResult?.kind === "account"
        ? afterAccount.lastCreatedResult.accountId
        : null,
      42,
    )
  })
})
