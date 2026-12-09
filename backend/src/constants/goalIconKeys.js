import { ALLOWED_CATEGORY_ICON_KEYS } from "./categoryIconKeys.js";

const EXTRA_GOAL_ICON_KEYS = ["Camera", "ShieldCheck"];

export const ALLOWED_GOAL_ICON_KEYS = Object.freeze(
  [...new Set([...ALLOWED_CATEGORY_ICON_KEYS, ...EXTRA_GOAL_ICON_KEYS])].sort()
);

/**
 * Returns true only for values allowed to be stored as goal icon_key (valid key or null/undefined).
 */
export const isAllowedGoalIconKey = (value) => {
  if (value === null || value === undefined) {
    return true;
  }
  return typeof value === "string" && ALLOWED_GOAL_ICON_KEYS.includes(value);
};
