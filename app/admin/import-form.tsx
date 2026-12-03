"use client";

import { useState, type FormEvent } from "react";

export function ImportForm() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("Importing…");
    const form = event.currentTarget; const data = new FormData(form);
    try {
      const response = await fetch("/api/admin/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ entries: JSON.parse(String(data.get("entries") || "[]")) }) });
      const result = await response.json() as { error?: string; count?: number }; if (!response.ok) throw new Error(result.error || "Import failed");
      setMessage(`Imported ${result.count} entries.`); form.reset(); window.location.reload();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Import failed"); }
    finally { setBusy(false); }
  }
  return <form className="admin-import" onSubmit={submit}><label>Paste a JSON array of entries exported from Focus Hub<textarea name="entries" required placeholder='[{"id":"example","kind":"resource","title":"…","status":"draft","category":"Local support","area":"Omagh & district","description":"…"}]'/></label><div className="save-row"><button className="button button-outline" disabled={busy}>{busy ? "Importing…" : "Import entries"}</button><span className="save-status" role="status" aria-live="polite">{message}</span></div></form>;
}
