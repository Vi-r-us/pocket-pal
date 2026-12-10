import {
  createContext,
  useContext,
  useEffect,
  type MutableRefObject,
} from "react"
import type {
  ActiveCreateSession,
  CreateContextDefaults,
  CreateEntityKind,
  CreateLaunchContext,
  CreatedEntityOutcome,
  LastCreatedResult,
} from "./types"

export type CreateSessionContextValue = {
  isLauncherOpen: boolean
  activeSession: ActiveCreateSession | null
  revisions: Record<CreateEntityKind, number>
  lastCreatedResult: LastCreatedResult | null
  launcherTriggerRef: MutableRefObject<HTMLButtonElement | null>
  suppressLauncherCloseFocusRestoreRef: MutableRefObject<boolean>
  openLauncher: () => void
  closeLauncher: (options?: { restoreFocus?: boolean }) => void
  toggleLauncher: () => void
  openCreate: (kind: CreateEntityKind, context?: CreateLaunchContext) => void
  closeCreate: () => void
  completeCreate: (outcome: CreatedEntityOutcome) => Promise<void>
  setContextDefaults: (defaults: CreateContextDefaults) => void
  subscribeCreateSuccess: (
    listener: (outcome: CreatedEntityOutcome) => void,
  ) => () => void
}

export const CreateSessionContext =
  createContext<CreateSessionContextValue | null>(null)

export const useCreateSession = (): CreateSessionContextValue => {
  const ctx = useContext(CreateSessionContext)
  if (!ctx) {
    throw new Error(
      "useCreateSession must be used inside CreateSessionProvider",
    )
  }
  return ctx
}

/**
 * Registers transient contextual defaults (e.g. Dashboard selected reporting month)
 * for the active route and resets cleanly when the route unmounts.
 */
export const useCreateContextDefaults = ({
  initialBudgetYyyyMm,
  preferredCurrencyCode,
}: CreateContextDefaults) => {
  const { setContextDefaults } = useCreateSession()

  useEffect(() => {
    setContextDefaults({
      initialBudgetYyyyMm,
      preferredCurrencyCode,
    })
    return () => {
      setContextDefaults({})
    }
  }, [initialBudgetYyyyMm, preferredCurrencyCode, setContextDefaults])
}
