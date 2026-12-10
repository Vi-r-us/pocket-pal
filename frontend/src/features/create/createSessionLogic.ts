import type { QueryClient } from "@tanstack/react-query"
import { formatYyyyMmLabel, getCurrentYyyyMm } from "@/lib/month"
import type {
  CreateContextDefaults,
  CreateEntityKind,
  CreateLaunchContext,
  CreateSessionState,
  CreatedEntityOutcome,
} from "./types"

export const INITIAL_CREATE_SESSION_STATE: CreateSessionState = {
  isLauncherOpen: false,
  activeSession: null,
  nextSessionKey: 1,
  revisions: {
    transaction: 0,
    account: 0,
    budget: 0,
    goal: 0,
  },
  lastCreatedResult: null,
}

const isValidYyyyMm = (value: number | undefined): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 200001 &&
  value <= 219912 &&
  value % 100 >= 1 &&
  value % 100 <= 12

export const mergeCreateContext = (
  defaults: CreateContextDefaults,
  explicit?: CreateLaunchContext,
): CreateLaunchContext => {
  const initialBudgetYyyyMm = isValidYyyyMm(explicit?.initialBudgetYyyyMm)
    ? explicit.initialBudgetYyyyMm
    : isValidYyyyMm(defaults.initialBudgetYyyyMm)
      ? defaults.initialBudgetYyyyMm
      : getCurrentYyyyMm()

  const preferredCurrencyCode =
    explicit?.preferredCurrencyCode ?? defaults.preferredCurrencyCode ?? undefined

  return {
    ...explicit,
    initialBudgetYyyyMm,
    preferredCurrencyCode,
  }
}

export const openLauncherState = (
  state: CreateSessionState,
): CreateSessionState => {
  if (state.activeSession !== null || state.isLauncherOpen) {
    return state
  }
  return {
    ...state,
    isLauncherOpen: true,
  }
}

export const closeLauncherState = (
  state: CreateSessionState,
): CreateSessionState => {
  if (!state.isLauncherOpen) {
    return state
  }
  return {
    ...state,
    isLauncherOpen: false,
  }
}

export const toggleLauncherState = (
  state: CreateSessionState,
): CreateSessionState =>
  state.isLauncherOpen
    ? closeLauncherState(state)
    : openLauncherState(state)

export const openCreateSessionState = (
  state: CreateSessionState,
  kind: CreateEntityKind,
  explicitContext?: CreateLaunchContext,
  defaults: CreateContextDefaults = {},
): CreateSessionState => {
  if (state.activeSession !== null) {
    return state
  }

  return {
    ...state,
    isLauncherOpen: false,
    activeSession: {
      kind,
      context: mergeCreateContext(defaults, explicitContext),
      sessionKey: state.nextSessionKey,
    },
    nextSessionKey: state.nextSessionKey + 1,
  }
}

export const closeCreateSessionState = (
  state: CreateSessionState,
): CreateSessionState => {
  if (state.activeSession === null) {
    return state
  }
  return {
    ...state,
    activeSession: null,
  }
}

export const recordCreateSuccessState = (
  state: CreateSessionState,
  outcome: CreatedEntityOutcome,
): CreateSessionState => {
  const nextRevision = state.revisions[outcome.kind] + 1
  return {
    ...state,
    isLauncherOpen: false,
    activeSession: null,
    revisions: {
      ...state.revisions,
      [outcome.kind]: nextRevision,
    },
    lastCreatedResult: {
      ...outcome,
      seq: nextRevision,
    },
  }
}

export const formatCreateSuccessMessage = (
  outcome: CreatedEntityOutcome,
): string => {
  if (outcome.kind === "transaction") {
    return "Transaction created"
  }
  if (outcome.kind === "account") {
    return "Account created"
  }
  if (outcome.kind === "budget") {
    return `Budgets saved for ${formatYyyyMmLabel(outcome.yyyyMm)}`
  }
  return outcome.goalName?.trim()
    ? `Created "${outcome.goalName.trim()}".`
    : "Goal created"
}

export const invalidateFinancialWorkspaceQueries = async (
  queryClient: Pick<QueryClient, "invalidateQueries">,
): Promise<void> => {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["accounts"] }),
    queryClient.invalidateQueries({ queryKey: ["transactions"] }),
    queryClient.invalidateQueries({ queryKey: ["budgets"] }),
    queryClient.invalidateQueries({ queryKey: ["goals"] }),
    queryClient.invalidateQueries({ queryKey: ["categories"] }),
  ])
}

export type ModalDismissDecision = "allow" | "prompt-discard" | "block"

export const evaluateModalDismissAttempt = (params: {
  isSubmitting: boolean
  isDiscardConfirmOpen: boolean
  isDirty: boolean
  isNestedPortalTarget?: boolean
}): ModalDismissDecision => {
  if (params.isSubmitting || params.isDiscardConfirmOpen) {
    return "block"
  }
  if (params.isNestedPortalTarget) {
    return "allow"
  }
  if (params.isDirty) {
    return "prompt-discard"
  }
  return "allow"
}

export const getLauncherGridNextIndex = (
  currentIndex: number,
  key: string,
  count = 4,
): number | null => {
  if (count <= 0) return null
  if (key === "ArrowRight") return (currentIndex + 1) % count
  if (key === "ArrowLeft") return (currentIndex + count - 1) % count
  if (key === "ArrowDown" || key === "ArrowUp") return (currentIndex + 2) % count
  if (key === "Home") return 0
  if (key === "End") return count - 1
  return null
}

export const shouldRestoreLauncherFocusOnClose = (params: {
  restoreFocusOption?: boolean
  suppressLauncherCloseFocusRestore: boolean
}): boolean =>
  params.restoreFocusOption !== false && !params.suppressLauncherCloseFocusRestore
