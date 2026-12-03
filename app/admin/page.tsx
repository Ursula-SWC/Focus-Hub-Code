import { desc } from "drizzle-orm";
import { isAdmin } from "@/lib/admin-api";
import { eventDay } from "@/lib/entry-validation";
import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { chatGPTSignInPath, getChatGPTUser } from "@/app/chatgpt-auth";
import { getDb } from "@/db";
import { entries } from "@/db/schema";
import { SaveForm } from "./save-form";
import { EntriesList } from "./entries-list";
import { AdminHeader } from "./admin-header";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getChatGPTUser();
  if (!user) redirect(chatGPTSignInPath("/admin"));
  if (!isAdmin(user.email, env.ADMIN_EMAILS)) redirect("/");
  let savedEntries: Array<{id:string; kind:string; title:string; status:string; updatedAt:string; payload:string}> = [];
  let databaseReady = true;
  try { const db = getDb(); savedEntries = await db.select({ id: entries.id, kind: entries.kind, title: entries.title, status: entries.status, updatedAt: entries.updatedAt, payload: entries.payload }).from(entries).orderBy(desc(entries.updatedAt)).all(); }
  catch { databaseReady = false; }
  const activeEntries = savedEntries.filter((entry) => entry.status !== "deleted");
  const summary = [
    { label: "Total resources", count: activeEntries.filter((entry) => entry.kind === "resource" || entry.kind === "announcement").length },
    { label: "Total events", count: activeEntries.filter((entry) => entry.kind === "event").length },
    { label: "Draft items", count: activeEntries.filter((entry) => entry.status === "draft").length },
    { label: "Published items", count: activeEntries.filter((entry) => entry.status === "published").length },
  ];
  const recentlyUpdated = activeEntries.slice(0, 5);
  return <main className="admin-page">
    <div className="admin-wrap">
      <AdminHeader active="dashboard" />
      <section className="admin-panel">
        <p className="eyebrow">CONTENT MANAGEMENT</p>
        <h1>Manage the hub</h1>
        <p>Signed in as {user.displayName}. Published changes appear on the next page load. Drafts remain private.</p>
        {!databaseReady && <p role="alert">The content database is not ready yet. Try again after the first successful deployment.</p>}
      </section>
      {databaseReady && <>
        <section className="admin-summary-grid" aria-label="Content summary">
          {summary.map((item) => <article className="admin-summary-card" key={item.label}>
            <span>{item.label}</span><strong>{item.count}</strong>
          </article>)}
        </section>
        <section className="admin-panel">
          <h2>Recently updated content</h2>
          {recentlyUpdated.length ? <div className="admin-list">{recentlyUpdated.map((entry) => <div className="admin-item" key={entry.id}>
            <span><b>{entry.title}</b><small> · {entry.kind} · {entry.status}</small></span>
            <time dateTime={entry.updatedAt}>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/London" }).format(new Date(entry.updatedAt))}</time>
          </div>)}</div> : <p>No content has been added yet.</p>}
        </section>
      </>}
      <section className="admin-panel">
        <h2>Add or update an entry</h2>
        <p>Saving updates the entry and its audit history together.</p>
        <SaveForm />
      </section>
      <section className="admin-panel">
        <h2>Entries <span className="green-dot">({savedEntries.length})</span></h2>
        {savedEntries.length ? <EntriesList entries={savedEntries} today={eventDay(new Date().toISOString())} /> : <p>No saved entries yet. Add an entry to populate the directory.</p>}
        <div className="admin-actions">
          <a className="button button-outline" href="/api/admin/export">Export entries</a>
          <a className="button button-outline" href="/api/admin/backup">Download backup</a>
        </div>
      </section>
    </div>
  </main>;
}
