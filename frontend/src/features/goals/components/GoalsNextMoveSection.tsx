import type { GoalDetail, GoalListItem } from "@/types/goal"
import type { GoalSmartInsight } from "../utils/goalsInsights"
import { GoalSmartInsightsCard } from "./GoalSmartInsightsCard"
import { GoalWhatIfPlannerCard } from "./GoalWhatIfPlannerCard"

type GoalsNextMoveSectionProps = {
  goals: readonly GoalListItem[]
  plannerGoalId: string | null
  onPlannerGoalChange: (publicId: string) => void
  onPlanSaved: (updated: GoalDetail) => void
  insights: readonly GoalSmartInsight[]
  isLoading: boolean
  onSelectInsightAction: (insight: GoalSmartInsight) => void
}

export const GoalsNextMoveSection = ({
  goals,
  plannerGoalId,
  onPlannerGoalChange,
  onPlanSaved,
  insights,
  isLoading,
  onSelectInsightAction,
}: GoalsNextMoveSectionProps) => {
  return (
    <section
      id="goals-next-move"
      aria-labelledby="next-move-heading"
      className="space-y-3.5"
    >
      <div>
        <h2
          id="next-move-heading"
          className="text-[18px] font-bold tracking-[-0.035em] text-foreground md:text-[19px]"
        >
          Make the next move
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Test monthly scenarios before committing a target, and review calm,
          explainable status signals.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <GoalWhatIfPlannerCard
          goals={goals}
          selectedGoalId={plannerGoalId}
          onSelectGoalId={onPlannerGoalChange}
          onPlanSaved={onPlanSaved}
        />

        <GoalSmartInsightsCard
          insights={insights}
          isLoading={isLoading}
          onSelectAction={onSelectInsightAction}
        />
      </div>
    </section>
  )
}
