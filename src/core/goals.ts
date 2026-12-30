import type { Goal } from "./model";
import { isValidDate } from "./dates";

export function goalProgress(goal: Goal): number {
  return Math.min(100, Math.max(0, (goal.saved / goal.target) * 100));
}

/** Monthly amount needed, rounded up to cents; null means there is no usable deadline. */
export function monthlyGoalAmount(goal: Goal, today: string): number | null {
  if (!goal.targetDate || !isValidDate(goal.targetDate) || goal.targetDate < today) return null;
  const remaining = Math.max(0, goal.target - goal.saved);
  if (!remaining) return 0;
  const [y, m] = today.split("-").map(Number), [endY, endM] = goal.targetDate.split("-").map(Number);
  const months = Math.max(1, (endY - y) * 12 + endM - m);
  return Math.ceil(remaining / months);
}
