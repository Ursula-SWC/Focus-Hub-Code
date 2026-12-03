import { eventDay } from "./entry-validation";

export function resourceReviewDueDate(nextReview: unknown, savedAt: string): string {
  const explicitDate = typeof nextReview === "string" ? eventDay(nextReview) : "";
  if (explicitDate) return explicitDate;

  // Use the UK calendar date at the time of save, including around clock changes.
  const savedDay = eventDay(savedAt);
  if (!savedDay) return "";
  const dueDate = new Date(`${savedDay}T00:00:00Z`);
  dueDate.setUTCDate(dueDate.getUTCDate() + 7);
  return dueDate.toISOString().slice(0, 10);
}
