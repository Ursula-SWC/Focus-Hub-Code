export const entryChoices = {
  category: [
    "Arts & Culture", "Community", "Contact directory", "Family", "Funding opportunities",
    "Governance resources", "Local support", "Templates & guidance", "Training", "Other",
  ],
  area: ["Omagh & district", "Northern Ireland-wide"],
} as const;

export type ChoiceField = keyof typeof entryChoices;

function comparisonKey(value: string) {
  return value.trim().toLowerCase().replace(/\s*&\s*|\s+and\s+/g, " and ").replace(/\s+/g, " ");
}

export function approvedChoice(field: ChoiceField, value: string): string | undefined {
  const key = comparisonKey(value);
  return entryChoices[field].find(choice => comparisonKey(choice) === key);
}
