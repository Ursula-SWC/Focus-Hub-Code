import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { chatGPTSignInPath, getChatGPTUser } from "@/app/chatgpt-auth";
import { isAdmin } from "@/lib/admin-api";
import { AdminHeader } from "../admin-header";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const categories = ["all", "events", "resources", "pages", "users", "imports", "other"] as const;
type Category = typeof categories[number];
type Activity = { id: number; actor: string; action: string; entry_id: string; created_at: string; kind: string | null; title: string | null };

const categoryWhere: Record<Exclude<Category, "all">, string> = {
  events: "e.kind = 'event' AND a.action != 'import'",
  resources: "e.kind = 'resource' AND a.action != 'import'",
  pages: "e.kind = 'announcement' AND a.action != 'import'",
  users: "a.action IN ('user_create','user_update','user_delete','login','logout')",
  imports: "a.action = 'import'",
  other: "e.kind IS NULL AND a.action NOT IN ('user_create','user_update','user_delete','login','logout') AND a.action != 'import'",
};

function safeDate(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : "";
}

function londonMidnightUtc(value: string) {
  const naiveMidnight = Date.parse(`${value}T00:00:00.000Z`);
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const offsetAt = (instant: number) => {
    const parts = formatter.formatToParts(new Date(instant));
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value || 0);
    const localAsUtc = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
    return localAsUtc - instant;
  };
  let utcMidnight = naiveMidnight;
  // Re-evaluate the offset after shifting; this handles UK clock-change days,
  // when midnight and noon can use different offsets.
  for (let attempt = 0; attempt < 3; attempt += 1) utcMidnight = naiveMidnight - offsetAt(utcMidnight);
  return new Date(utcMidnight).toISOString();
}

function followingDate(value: string) {
  const next = new Date(`${value}T12:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function categoryLabel(item: Activity) {
  if (item.action === "import") return "Imports";
  if (["user_create", "user_update", "user_delete", "login", "logout"].includes(item.action)) return "Users";
  if (item.kind === "event") return "Events";
  if (item.kind === "resource") return "Resources";
  if (item.kind === "announcement") return "Pages";
  return "Other";
}

function actionLabel(action: string) {
  const labels: Record<string, string> = {
    create: "Created", edit: "Edited", restore: "Restored", publish: "Published",
    unpublish: "Unpublished", delete: "Deleted", import: "Imported", save: "Saved",
  };
  return labels[action] || action.replaceAll("_", " ").replace(/^\w/, (letter) => letter.toUpperCase());
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London",
  }).format(date);
}

export default async function ActivityPage({ searchParams }: {
  searchParams: Promise<{ category?: string; sort?: string; from?: string; to?: string; page?: string }>;
}) {
  const user = await getChatGPTUser();
  if (!user) redirect(chatGPTSignInPath("/admin/activity"));
  if (!isAdmin(user.email, env.ADMIN_EMAILS)) redirect("/");

  const params = await searchParams;
  const category = categories.includes(params.category as Category) ? params.category as Category : "all";
  const sort = ["recent", "oldest", "type"].includes(params.sort || "") ? params.sort! : "recent";
  const from = safeDate(params.from);
  const to = safeDate(params.to);
  const fromBound = from ? londonMidnightUtc(from) : "";
  const toBound = to ? londonMidnightUtc(followingDate(to)) : "";
  const requestedPage = Math.max(1, Math.floor(Number(params.page) || 1));
  const predicates: string[] = [];
  const values: Array<string | number> = [];
  if (category !== "all") predicates.push(categoryWhere[category]);
  if (fromBound) { predicates.push("a.created_at >= ?"); values.push(fromBound); }
  if (toBound) { predicates.push("a.created_at < ?"); values.push(toBound); }
  const where = predicates.length ? `WHERE ${predicates.join(" AND ")}` : "";
  const orderBy = sort === "oldest" ? "a.created_at ASC, a.id ASC"
    : sort === "type" ? "a.action COLLATE NOCASE ASC, a.created_at DESC, a.id DESC"
      : "a.created_at DESC, a.id DESC";

  let activities: Activity[] = [];
  let total = 0;
  let databaseReady = true;
  try {
    if (!env.DB) throw new Error("Database unavailable");
    const count = await env.DB.prepare(`SELECT COUNT(*) AS count FROM audit_log a LEFT JOIN entries e ON e.id = a.entry_id ${where}`).bind(...values).first<{ count: number }>();
    total = Number(count?.count || 0);
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(requestedPage, pageCount);
    activities = (await env.DB.prepare(`SELECT a.id, a.actor, a.action, a.entry_id, a.created_at, e.kind, e.title FROM audit_log a LEFT JOIN entries e ON e.id = a.entry_id ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
      .bind(...values, PAGE_SIZE, (page - 1) * PAGE_SIZE).all<Activity>()).results;
  } catch {
    databaseReady = false;
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const hrefForPage = (nextPage: number) => {
    const next = new URLSearchParams();
    if (category !== "all") next.set("category", category);
    if (sort !== "recent") next.set("sort", sort);
    if (from) next.set("from", from);
    if (to) next.set("to", to);
    next.set("page", String(nextPage));
    return `/admin/activity?${next.toString()}`;
  };

  return <main className="admin-page">
    <div className="admin-wrap">
      <AdminHeader active="activity" />
      <section className="admin-panel activity-intro">
        <p className="eyebrow">ADMINISTRATION</p>
        <h1>Activity Log</h1>
        <p>Review content changes and imports recorded by the hub.</p>
      </section>
      <section className="admin-panel">
        <form className="activity-filters" method="get" action="/admin/activity">
          <label>Activity category
            <select name="category" defaultValue={category}>
              <option value="all">All activity</option>
              <option value="events">Events</option>
              <option value="resources">Resources</option>
              <option value="pages">Pages</option>
              <option value="users">Users</option>
              <option value="imports">Imports</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>Sort by
            <select name="sort" defaultValue={sort}>
              <option value="recent">Most recent</option>
              <option value="oldest">Oldest first</option>
              <option value="type">Activity type</option>
            </select>
          </label>
          <label>From date<input type="date" name="from" defaultValue={from} /></label>
          <label>To date<input type="date" name="to" defaultValue={to} /></label>
          <button className="button button-green" type="submit">Apply filters</button>
          <a className="activity-reset" href="/admin/activity">Clear filters</a>
        </form>
      </section>
      <section className="admin-panel" aria-labelledby="activity-results-title">
        <div className="activity-results-head">
          <h2 id="activity-results-title">Activity</h2>
          <p>{total} {total === 1 ? "record" : "records"}{total ? ` · page ${page} of ${pageCount}` : ""}</p>
        </div>
        {!databaseReady ? <p role="alert">The activity log is temporarily unavailable. Please try again.</p> : activities.length ? <ol className="activity-feed">
          {activities.map((item) => <li className="activity-feed-item" key={item.id}>
            <span className="activity-marker" aria-hidden="true" />
            <article>
              <div className="activity-item-head">
                <h3>{["create", "edit", "restore", "publish", "unpublish", "delete", "import", "save"].includes(item.action)
                  ? `${actionLabel(item.action)} ${item.action === "import" ? "entries" : "content"}`
                  : actionLabel(item.action)}</h3>
                <span className="activity-category">{categoryLabel(item)}</span>
              </div>
              <p><strong>{item.title || item.entry_id}</strong>{item.kind ? ` · ${item.kind}` : ""}</p>
              <p className="activity-meta">By {item.actor} · <time dateTime={item.created_at}>{dateLabel(item.created_at)}</time></p>
            </article>
          </li>)}
        </ol> : <p className="activity-empty">No activity matches these filters.</p>}
        {databaseReady && pageCount > 1 && <nav className="activity-pagination" aria-label="Activity log pages">
          {page > 1 ? <a className="button button-outline" href={hrefForPage(page - 1)}>← Newer</a> : <span />}
          <span>Page {page} of {pageCount}</span>
          {page < pageCount ? <a className="button button-outline" href={hrefForPage(page + 1)}>Older →</a> : <span />}
        </nav>}
      </section>
    </div>
  </main>;
}
