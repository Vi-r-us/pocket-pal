import { api } from "@/lib/api"
import type {
  ApiSuccess,
  CreateGoalPayload,
  GoalAnalyticsData,
  GoalAnalyticsQueryParams,
  GoalDetail,
  GoalListItem,
  UpdateGoalPayload,
} from "@/types/goal"

export const goalsQueryKeys = {
  all: ["goals"] as const,
  list: () => ["goals", "list"] as const,
  detail: (publicId: string | null | undefined) =>
    ["goals", "detail", publicId ?? ""] as const,
  analytics: (params: GoalAnalyticsQueryParams) =>
    [
      "goals",
      "analytics",
      params.goal_id ?? "",
      params.months ?? 6,
      params.currency ?? "",
      Boolean(params.currency_only),
    ] as const,
}

export const fetchGoals = async (options?: {
  signal?: AbortSignal
}): Promise<GoalListItem[]> => {
  const response = await api.get<ApiSuccess<GoalListItem[]>>("/goals", {
    signal: options?.signal,
  })
  return response.data ?? []
}

export const fetchGoalDetail = async (publicId: string): Promise<GoalDetail> => {
  const response = await api.get<ApiSuccess<GoalDetail>>(`/goals/${publicId}`)
  return response.data
}

export const fetchGoalsAnalytics = async (
  params: GoalAnalyticsQueryParams,
): Promise<GoalAnalyticsData> => {
  const queryParams: Record<string, string | number | boolean> = {
    months: params.months ?? 6,
  }
  if (params.goal_id) {
    queryParams.goal_id = params.goal_id
  }
  if (params.currency) {
    queryParams.currency = params.currency.trim().toUpperCase()
  }
  if (params.currency_only) {
    queryParams.currency_only = true
  }

  const response = await api.get<ApiSuccess<GoalAnalyticsData>>(
    "/goals/analytics",
    { params: queryParams },
  )
  return response.data
}

export const createGoal = async (payload: CreateGoalPayload): Promise<GoalDetail> => {
  const response = await api.post<ApiSuccess<GoalDetail>>("/goals", payload)
  return response.data
}

export const updateGoal = async (
  publicId: string,
  payload: UpdateGoalPayload,
): Promise<GoalDetail> => {
  const response = await api.patch<ApiSuccess<GoalDetail>>(`/goals/${publicId}`, payload)
  return response.data
}

export const archiveGoal = async (publicId: string): Promise<void> => {
  await api.delete<ApiSuccess<null>>(`/goals/${publicId}`)
}
