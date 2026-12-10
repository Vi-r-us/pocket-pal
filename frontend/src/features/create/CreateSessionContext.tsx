import { useCallback, useMemo, useRef, useState, type ReactNode } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  INITIAL_CREATE_SESSION_STATE,
  closeCreateSessionState,
  closeLauncherState,
  formatCreateSuccessMessage,
  invalidateFinancialWorkspaceQueries,
  openCreateSessionState,
  openLauncherState,
  recordCreateSuccessState,
  shouldRestoreLauncherFocusOnClose,
  toggleLauncherState,
} from "./createSessionLogic"
import type {
  CreateContextDefaults,
  CreateEntityKind,
  CreateLaunchContext,
  CreateSessionState,
  CreatedEntityOutcome,
} from "./types"
import {
  CreateSessionContext,
  type CreateSessionContextValue,
} from "./useCreateSession"

export const CreateSessionProvider = ({
  children,
}: {
  children: ReactNode
}) => {
  const queryClient = useQueryClient()
  const [state, setState] = useState<CreateSessionState>(
    INITIAL_CREATE_SESSION_STATE,
  )
  const defaultsRef = useRef<CreateContextDefaults>({})
  const launcherTriggerRef = useRef<HTMLButtonElement | null>(null)
  const returnFocusElementRef = useRef<HTMLElement | null>(null)
  const suppressLauncherCloseFocusRestoreRef = useRef(false)
  const successListenersRef = useRef<
    Set<(outcome: CreatedEntityOutcome) => void>
  >(new Set())

  const restoreFocusTarget = useCallback(() => {
    requestAnimationFrame(() => {
      const target =
        returnFocusElementRef.current && returnFocusElementRef.current.isConnected
          ? returnFocusElementRef.current
          : launcherTriggerRef.current
      returnFocusElementRef.current = null
      if (target && target.isConnected) {
        target.focus({ preventScroll: true })
      }
    })
  }, [])

  const openLauncher = useCallback(() => {
    setState((current) => openLauncherState(current))
  }, [])

  const closeLauncher = useCallback((options?: { restoreFocus?: boolean }) => {
    setState((current) => closeLauncherState(current))
    if (
      shouldRestoreLauncherFocusOnClose({
        restoreFocusOption: options?.restoreFocus,
        suppressLauncherCloseFocusRestore:
          suppressLauncherCloseFocusRestoreRef.current,
      })
    ) {
      requestAnimationFrame(() => {
        if (launcherTriggerRef.current?.isConnected) {
          launcherTriggerRef.current.focus({ preventScroll: true })
        }
      })
    }
  }, [])

  const toggleLauncher = useCallback(() => {
    setState((current) => toggleLauncherState(current))
  }, [])

  const openCreate = useCallback(
    (kind: CreateEntityKind, context?: CreateLaunchContext) => {
      const source = context?.source ?? "page-primary"
      if (source === "universal-launcher") {
        suppressLauncherCloseFocusRestoreRef.current = true
        returnFocusElementRef.current = launcherTriggerRef.current
      } else if (
        typeof document !== "undefined" &&
        document.activeElement instanceof HTMLElement
      ) {
        returnFocusElementRef.current = document.activeElement
      } else {
        returnFocusElementRef.current = null
      }

      setState((current) =>
        openCreateSessionState(current, kind, context, defaultsRef.current),
      )
    },
    [],
  )

  const closeCreate = useCallback(() => {
    suppressLauncherCloseFocusRestoreRef.current = false
    setState((current) => closeCreateSessionState(current))
    restoreFocusTarget()
  }, [restoreFocusTarget])

  const completeCreate = useCallback(
    async (outcome: CreatedEntityOutcome) => {
      suppressLauncherCloseFocusRestoreRef.current = false
      setState((current) => recordCreateSuccessState(current, outcome))
      toast.success(formatCreateSuccessMessage(outcome))
      await invalidateFinancialWorkspaceQueries(queryClient)
      successListenersRef.current.forEach((listener) => {
        listener(outcome)
      })
      restoreFocusTarget()
    },
    [queryClient, restoreFocusTarget],
  )

  const setContextDefaults = useCallback((defaults: CreateContextDefaults) => {
    defaultsRef.current = defaults
  }, [])

  const subscribeCreateSuccess = useCallback(
    (listener: (outcome: CreatedEntityOutcome) => void) => {
      successListenersRef.current.add(listener)
      return () => {
        successListenersRef.current.delete(listener)
      }
    },
    [],
  )

  const value = useMemo<CreateSessionContextValue>(
    () => ({
      isLauncherOpen: state.isLauncherOpen,
      activeSession: state.activeSession,
      revisions: state.revisions,
      lastCreatedResult: state.lastCreatedResult,
      launcherTriggerRef,
      suppressLauncherCloseFocusRestoreRef,
      openLauncher,
      closeLauncher,
      toggleLauncher,
      openCreate,
      closeCreate,
      completeCreate,
      setContextDefaults,
      subscribeCreateSuccess,
    }),
    [
      closeCreate,
      closeLauncher,
      completeCreate,
      openCreate,
      openLauncher,
      setContextDefaults,
      state.activeSession,
      state.isLauncherOpen,
      state.lastCreatedResult,
      state.revisions,
      subscribeCreateSuccess,
      toggleLauncher,
    ],
  )

  return (
    <CreateSessionContext.Provider value={value}>
      {children}
    </CreateSessionContext.Provider>
  )
}
