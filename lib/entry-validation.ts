import { approvedChoice } from "./entry-choices";
import type { Entry } from "./content";

export function safeUrl(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : ""; } catch { return ""; }
}
export function validDate(value: string): boolean {
  if (!value) return true;
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value))) return false;
  return new Date(`${match[1]}T12:00:00Z`).toISOString().slice(0,10) === match[1];
}
// Legacy records without an offset describe UK wall-clock time. Keep that date
// and time; offset-bearing records are converted to Europe/London for display.
export function eventDay(value = ""): string {
  if (!validDate(value) || !value) return "";
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(value)) return value.slice(0,10);
  return new Intl.DateTimeFormat("en-CA", {timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value));
}
export function eventTime(value = ""): string {
  if (!validDate(value) || !value.includes("T")) return "";
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(value)) return value.slice(11,16);
  return new Intl.DateTimeFormat("en-GB", {timeZone:"Europe/London",hour:"2-digit",minute:"2-digit",hour12:false}).format(new Date(value));
}
// UK clocks repeat one hour in autumn. For newly entered ambiguous times,
// use the first occurrence. Unedited entries retain their original offset.
export function londonEventValue(local: string): string {
  for (const offset of ["+01:00", "+00:00"]) {
    const candidate = local + offset;
    if (validDate(candidate) && eventDay(candidate) === local.slice(0, 10)
        && eventTime(candidate) === local.slice(11, 16)) return candidate;
  }
  throw new Error("Choose a valid event time. The UK clock change skips this time.");
}
function eventInstant(value: string): number {
  const isLocalTime = value.includes("T") && !/(Z|[+-]\d{2}:\d{2})$/.test(value);
  return Date.parse(isLocalTime ? londonEventValue(value) : value);
}
export class EntryFieldError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

export function validateEntry(value: unknown): Entry {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Each entry must be an object.");
  const body = value as Record<string, unknown>;
  const text = (key: string, max = 500) => {
    const value = body[key];
    if (value != null && typeof value !== "string") throw new EntryFieldError(key, `${key} must be text.`);
    const result = (value as string || "").trim();
    if (result.length > max) throw new EntryFieldError(key, `${key} is too long (maximum ${max} characters).`);
    return result;
  };
  const kind = text("kind"), status = text("status") || "draft";
  if (!["resource","event","announcement"].includes(kind) || !["draft","published","archived"].includes(status)) throw new Error("Choose a valid content type and status.");
  if (body.free != null && ![true,false,"true","false"].includes(body.free as boolean|string)) throw new Error("Free must be true or false.");
  const entry: Entry = {
    id:text("id",200)||crypto.randomUUID(),kind:kind as Entry["kind"],status,
    title:text("title"),provider:text("provider"),category:text("category"),area:text("area"),description:text("description",20000),
    sourceUrl:text("sourceUrl",2048),phone:text("phone"),email:text("email"),checked:text("checked",40),review:text("review",40),
    free:body.free===true||body.free==="true", start:text("start",40),end:text("end",40),venue:text("venue"),accessibility:text("accessibility",2000),publicStatus:text("publicStatus",1000),
  };
  if (!entry.title) throw new EntryFieldError("title", "Enter a title.");
  if (!entry.provider) throw new EntryFieldError("provider", "Enter a provider or organiser.");
  if (entry.description.length < 12) throw new EntryFieldError("description", "Enter a description of at least 12 characters.");
  for (const field of ["category", "area"] as const) {
    const approved = approvedChoice(field, entry[field]);
    if (approved) entry[field] = approved;
    else if (status === "published") throw new EntryFieldError(field, `Choose a recognised ${field} before publishing.`);
  }
  if (entry.sourceUrl && !safeUrl(entry.sourceUrl)) throw new EntryFieldError("sourceUrl", "Use a valid HTTP or HTTPS source URL without credentials.");
  if (status === "published" && entry.kind !== "announcement" && !entry.sourceUrl) throw new EntryFieldError("sourceUrl", "Add a public source URL before publishing.");
  for (const field of ["checked", "review", "start", "end"] as const) {
    if (!validDate(entry[field] || "")) throw new EntryFieldError(field, "Enter a valid date or time.");
  }
  if ((entry.kind === "event" || entry.kind === "resource") && entry.checked && entry.review &&
      eventDay(entry.review) <= eventDay(entry.checked)) {
    throw new EntryFieldError("review", "Next review must be later than Last checked.");
  }
  if (entry.kind === "event" && status === "published" && !entry.start?.includes("T")) throw new EntryFieldError("start", "Add the event start date and time before publishing.");
  let startInstant: number;
  try {
    startInstant = entry.start ? eventInstant(entry.start) : NaN;
  } catch (error) {
    throw new EntryFieldError("start", (error as Error).message);
  }
  if (entry.end) {
    let endInstant: number;
    try {
      endInstant = eventInstant(entry.end);
    } catch (error) {
      throw new EntryFieldError("end", (error as Error).message);
    }
    if (!entry.start || endInstant < startInstant) throw new EntryFieldError("end", "Event end must not be before its start.");
  }
  return entry;
}
