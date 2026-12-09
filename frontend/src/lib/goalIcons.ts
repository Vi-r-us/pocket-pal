import { Camera, ShieldCheck, Target, type LucideIcon } from "lucide-react"
import {
  ALLOWED_GOAL_ICON_KEYS,
  FEATURED_GOAL_ICON_KEYS,
  formatGoalIconLabel,
  isAllowedGoalIconKey,
  type GoalIconKey,
} from "@/constants/goalIconAllowlist"
import { CATEGORY_ICON_MAP } from "@/lib/categoryIcons"
import type { GoalHealthStatus } from "@/types/goal"

export {
  ALLOWED_GOAL_ICON_KEYS,
  FEATURED_GOAL_ICON_KEYS,
  formatGoalIconLabel,
  isAllowedGoalIconKey,
  type GoalIconKey,
}

const DEFAULT_GOAL_ICON: LucideIcon = Target

export const GOAL_ICON_MAP: Record<GoalIconKey, LucideIcon> = {
  ...CATEGORY_ICON_MAP,
  Camera,
  ShieldCheck,
}

export const resolveGoalIcon = (
  iconKey: string | null | undefined,
  categoryIconKey?: string | null | undefined,
): LucideIcon => {
  const candidate = iconKey ?? categoryIconKey ?? null
  if (candidate && Object.prototype.hasOwnProperty.call(GOAL_ICON_MAP, candidate)) {
    return GOAL_ICON_MAP[candidate as GoalIconKey]
  }
  return DEFAULT_GOAL_ICON
}

export type GoalVisualTone = {
  bubbleClassName: string
  progressFillClassName: string
  badgeClassName: string
}

export const getGoalVisualTone = (
  healthStatus: GoalHealthStatus,
  isOverdue: boolean,
): GoalVisualTone => {
  if (healthStatus === "completed") {
    return {
      bubbleClassName:
        "border-[color-mix(in_srgb,var(--trend-positive)_36%,transparent)] bg-[color-mix(in_srgb,var(--trend-positive)_14%,transparent)] text-trend-positive",
      progressFillClassName: "bg-trend-positive",
      badgeClassName: "v3-pill-income",
    }
  }

  if (healthStatus === "needs_attention" || isOverdue) {
    return {
      bubbleClassName:
        "border-[color-mix(in_srgb,var(--warning)_42%,transparent)] bg-warning-wash text-warning",
      progressFillClassName: "bg-warning",
      badgeClassName:
        "border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-warning-wash text-warning",
    }
  }

  if (healthStatus === "archived") {
    return {
      bubbleClassName: "border-stroke bg-chip text-muted-foreground",
      progressFillClassName: "bg-muted-foreground/50",
      badgeClassName: "border-stroke bg-chip text-muted-foreground",
    }
  }

  if (healthStatus === "not_started") {
    return {
      bubbleClassName:
        "border-[color-mix(in_srgb,var(--type-savings)_32%,transparent)] bg-[color-mix(in_srgb,var(--type-savings)_12%,transparent)] text-type-savings",
      progressFillClassName: "bg-type-savings",
      badgeClassName: "v3-pill-savings",
    }
  }

  return {
    bubbleClassName:
      "border-[color-mix(in_srgb,var(--v3-accent)_36%,transparent)] bg-[color-mix(in_srgb,var(--v3-accent)_14%,transparent)] text-v3-accent",
    progressFillClassName: "bg-v3-accent",
    badgeClassName: "v3-pill-savings",
  }
}
