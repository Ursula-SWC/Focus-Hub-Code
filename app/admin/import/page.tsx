import { redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { chatGPTSignInPath, getChatGPTUser } from "@/app/chatgpt-auth";
import { isAdmin } from "@/lib/admin-api";
import { AdminHeader } from "../admin-header";
import { ImportForm } from "../import-form";

export const dynamic = "force-dynamic";

type ImportActivity = { id: number; actor: string; action: string; entry_id: string; created_at: string; kind: string | null; title: string | null };

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London",
  }).format(date);
}

export default async function ImportEntriesPage() {
  const user = await getChatGPTUser();
  if (!user) redirect(chatGPTSignInPath("/admin/import"));
  if (!isAdmin(user.email, env.ADMIN_EMAILS)) redirect("/");

  let imports: ImportActivity[] = [];
  let historyReady = true;
  try {
    if (!env.DB) throw new Error("Database unavailable");
    imports = (await env.DB.prepare("SELECT a.id, a.actor, a.action, a.entry_id, a.created_at, e.kind, e.title FROM audit_log a LEFT JOIN entries e ON e.id = a.entry_id WHERE a.action = 'import' ORDER BY a.created_at DESC, a.id DESC LIMIT 10").all<ImportActivity>()).results;
  } catch {
    historyReady = false;
  }

  return <main className="admin-page">
    <div className="admin-wrap">
      <AdminHeader active="import" />
      <section className="admin-panel import-intro">
        <p className="eyebrow">CONTENT MANAGEMENT</p>
        <h1>Import Entries</h1>
        <p>Bring multiple resources, events, or announcements into the hub from a JSON export.</p>
      </section>
      <section className="admin-panel">
        <h2>Import entries</h2>
        <p>Imports are validated and saved with their audit history. You can import up to 50 entries at a time.</p>
        <ImportForm />
      </section>
      <section className="admin-panel">
        <div className="import-history-heading">
          <div>
            <h2>Recent imports</h2>
            <p>Imported entries are also available in the Activity Log.</p>
          </div>
          <a className="button button-outline" href="/admin/activity?category=imports">View import history</a>
        </div>
        {!historyReady ? <p role="alert">Import history is temporarily unavailable. Importing is still available above.</p> : imports.length ? <div className="admin-list">
          {imports.map((item) => <div className="admin-item" key={item.id}>
            <span><b>{item.title || item.entry_id}</b><small> · {item.kind || "Imported entry"}</small></span>
            <span className="import-history-meta">{item.actor} · <time dateTime={item.created_at}>{dateLabel(item.created_at)}</time></span>
          </div>)}
        </div> : <p>No imports recorded yet.</p>}
      </section>
    </div>
  </main>;
}
