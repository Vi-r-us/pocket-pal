import type { BudgetCategoryType } from "@/features/budgets/types"
import type { AccountType } from "@/types/account"

export type CreateEntityKind = "transaction" | "account" | "budget" | "goal"

export type CreateLaunchSource = "universal-launcher" | "page-primary"

export type CreateLaunchContext = {
  initialBudgetYyyyMm?: number
  preferredCurrencyCode?: string | null
  defaultAccountType?: AccountType
  defaultBudgetType?: BudgetCategoryType
  source?: CreateLaunchSource
}

export type CreateContextDefaults = {
  initialBudgetYyyyMm?: number
  preferredCurrencyCode?: string | null
}

export type ActiveCreateSession = {
  kind: CreateEntityKind
  context: CreateLaunchContext
  sessionKey: number
}

export type CreatedEntityOutcome =
  | { kind: "transaction" }
  | { kind: "account"; accountId?: number }
  | { kind: "budget"; yyyyMm: number }
  | { kind: "goal"; goalPublicId?: string; goalName?: string }

export type LastCreatedResult = CreatedEntityOutcome & {
  seq: number
}

export type CreateSessionState = {
  isLauncherOpen: boolean
  activeSession: ActiveCreateSession | null
  nextSessionKey: number
  revisions: Record<CreateEntityKind, number>
  lastCreatedResult: LastCreatedResult | null
}

export type CreateEntityTone = "mint" | "blue" | "amber" | "violet"

export type LauncherActionOption = {
  kind: CreateEntityKind
  title: string
  description: string
  tone: CreateEntityTone
}

export const LAUNCHER_OPTIONS: readonly LauncherActionOption[] = [
  {
    kind: "transaction",
    title: "Transaction",
    description: "Record money",
    tone: "mint",
  },
  {
    kind: "account",
    title: "Account",
    description: "Track a balance",
    tone: "blue",
  },
  {
    kind: "budget",
    title: "Budget",
    description: "Plan spending",
    tone: "amber",
  },
  {
    kind: "goal",
    title: "Goal",
    description: "Save with purpose",
    tone: "violet",
  },
] as const
