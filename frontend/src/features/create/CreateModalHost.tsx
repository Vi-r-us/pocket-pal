import { lazy, Suspense } from "react"
import { Landmark, PieChart, ReceiptText, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useCreateSession } from "./useCreateSession"
import { CreateModalShell } from "./components/CreateModalShell"
import type { CreateEntityKind, CreateEntityTone } from "./types"

const LazyTransactionCreateAdapter = lazy(
  () => import("./adapters/TransactionCreateAdapter"),
)
const LazyAccountCreateAdapter = lazy(
  () => import("./adapters/AccountCreateAdapter"),
)
const LazyBudgetCreateAdapter = lazy(
  () => import("./adapters/BudgetCreateAdapter"),
)
const LazyGoalCreateAdapter = lazy(() => import("./adapters/GoalCreateAdapter"))

const LOADING_META: Record<
  CreateEntityKind,
  {
    eyebrow: string
    title: string
    description: string
    tone: CreateEntityTone
    size: "md" | "lg"
  }
> = {
  transaction: {
    eyebrow: "Financial Activity",
    title: "New transaction",
    description: "Loading accounts and categories...",
    tone: "mint",
    size: "md",
  },
  account: {
    eyebrow: "Accounts & Balances",
    title: "Create account",
    description: "Loading account setup...",
    tone: "blue",
    size: "lg",
  },
  budget: {
    eyebrow: "Monthly Planning",
    title: "Create budgets",
    description: "Loading monthly budget workspace...",
    tone: "amber",
    size: "md",
  },
  goal: {
    eyebrow: "Saving With Intention",
    title: "New savings goal",
    description: "Loading goal form...",
    tone: "violet",
    size: "md",
  },
}

function CreateHostSuspenseFallback({
  kind,
  onClose,
}: {
  kind: CreateEntityKind
  onClose: () => void
}) {
  const meta = LOADING_META[kind]
  const icon =
    kind === "transaction" ? (
      <ReceiptText className="size-5" />
    ) : kind === "account" ? (
      <Landmark className="size-5" />
    ) : kind === "budget" ? (
      <PieChart className="size-5" />
    ) : (
      <Target className="size-5" />
    )

  return (
    <CreateModalShell
      open
      size={meta.size}
      entityTone={meta.tone}
      icon={icon}
      eyebrow={meta.eyebrow}
      title={meta.title}
      description={meta.description}
      closeAriaLabel="Close creation dialog"
      onRequestClose={onClose}
      footer={
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          className="min-h-[42px] rounded-[12px] border-stroke-strong bg-raised px-4 text-xs font-bold"
        >
          Cancel
        </Button>
      }
    >
      <div className="space-y-4 py-2" aria-busy="true">
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-11 w-full rounded-xl" />
      </div>
    </CreateModalShell>
  )
}

export function CreateModalHost() {
  const { activeSession, closeCreate, completeCreate } = useCreateSession()

  if (!activeSession) {
    return null
  }

  return (
    <Suspense
      fallback={
        <CreateHostSuspenseFallback
          kind={activeSession.kind}
          onClose={closeCreate}
        />
      }
    >
      {activeSession.kind === "transaction" ? (
        <LazyTransactionCreateAdapter
          sessionKey={activeSession.sessionKey}
          onCancelClose={closeCreate}
          onCompletedCreate={completeCreate}
        />
      ) : activeSession.kind === "account" ? (
        <LazyAccountCreateAdapter
          sessionKey={activeSession.sessionKey}
          launchContext={activeSession.context}
          onCancelClose={closeCreate}
          onCompletedCreate={completeCreate}
        />
      ) : activeSession.kind === "budget" ? (
        <LazyBudgetCreateAdapter
          sessionKey={activeSession.sessionKey}
          launchContext={activeSession.context}
          onCancelClose={closeCreate}
          onCompletedCreate={completeCreate}
        />
      ) : (
        <LazyGoalCreateAdapter
          sessionKey={activeSession.sessionKey}
          launchContext={activeSession.context}
          onCancelClose={closeCreate}
          onCompletedCreate={completeCreate}
        />
      )}
    </Suspense>
  )
}
