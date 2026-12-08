export const ALLOWED_GOAL_ICON_KEYS = [
  "ArrowLeftRight",
  "Baby",
  "BadgeDollarSign",
  "Banknote",
  "BookOpen",
  "Briefcase",
  "Building2",
  "Bus",
  "Camera",
  "Car",
  "Coffee",
  "Coins",
  "CreditCard",
  "Dog",
  "Dumbbell",
  "Film",
  "Fuel",
  "Gift",
  "GraduationCap",
  "Hammer",
  "Heart",
  "HeartHandshake",
  "Home",
  "Hospital",
  "Landmark",
  "Laptop",
  "Layers",
  "LineChart",
  "MoreHorizontal",
  "Palette",
  "Percent",
  "PieChart",
  "PiggyBank",
  "Plane",
  "Receipt",
  "Shield",
  "ShieldCheck",
  "ShoppingBag",
  "ShoppingCart",
  "Smartphone",
  "Sparkles",
  "Target",
  "TreePalm",
  "TrendingUp",
  "UsersRound",
  "Utensils",
  "Wallet",
  "Wrench",
  "Zap",
] as const

export type GoalIconKey = (typeof ALLOWED_GOAL_ICON_KEYS)[number]

/** Featured icons surfaced first in the goal picker before "All icons" search/expand. */
export const FEATURED_GOAL_ICON_KEYS: readonly GoalIconKey[] = [
  "ShieldCheck",
  "Target",
  "PiggyBank",
  "Plane",
  "Home",
  "Laptop",
  "Car",
  "GraduationCap",
  "Camera",
  "Heart",
  "TreePalm",
  "Wallet",
] as const

export const isAllowedGoalIconKey = (
  value: string | null | undefined,
): value is GoalIconKey | null | undefined => {
  if (value === null || value === undefined) return true
  return (ALLOWED_GOAL_ICON_KEYS as readonly string[]).includes(value)
}

export const formatGoalIconLabel = (key: string): string =>
  key.replace(/([a-z\d])([A-Z])/g, "$1 $2")
