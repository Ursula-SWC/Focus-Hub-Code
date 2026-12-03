export type Entry = {
  id: string;
  kind: "resource" | "event" | "announcement";
  title: string;
  provider: string;
  category: string;
  area: string;
  description: string;
  status: string;
  sourceUrl: string;
  phone: string;
  email: string;
  checked: string;
  review: string;
  free: boolean;
  start?: string;
  end?: string;
  venue?: string;
  accessibility?: string;
  publicStatus?: string;
};

export function formatDate(value: string) {
  if (!value || value.includes("Not yet") || value.includes("Before")) return value;
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(date);
}
