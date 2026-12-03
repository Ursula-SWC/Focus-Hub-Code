"use client";

import { useMemo, useState } from "react";
import { approvedChoice, entryChoices } from "../../lib/entry-choices";

import { formatDate } from "../../lib/content";
import { eventDay } from "../../lib/entry-validation";
import { resourceReviewDueDate } from "../../lib/review-due-date";

type SavedEntry = { id: string; kind: string; title: string; status: string; updatedAt: string; payload: string };
export function EntriesList({ entries, today }: { entries: SavedEntry[]; today: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [reviewCutoff, setReviewCutoff] = useState<number | null>(null);
  async function remove(id: string) {
    setBusy(true);
    try { const response=await fetch("/api/admin/delete", {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id})}); const result=await response.json() as { error?: string; count?: number }; if(!response.ok)throw new Error(result.error); window.location.reload(); } catch(error) {setMessage(error instanceof Error?error.message:"Delete failed");} finally {setBusy(false);}
  }
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [category, setCategory] = useState("");
  const records = useMemo(() => entries.map(entry => {
    let payload: Record<string, unknown> = {};
    try { payload = JSON.parse(entry.payload) ?? {}; } catch { /* keep older records editable */ }
    const category = typeof payload.category === "string" ? approvedChoice("category", payload.category) : undefined;
    const review = typeof payload.review === "string" ? Date.parse(payload.review) : NaN;
    const reviewDueDate = entry.kind === "resource"
      ? (typeof payload.reviewDueDate === "string" ? eventDay(payload.reviewDueDate) : "")
        || resourceReviewDueDate(payload.review, entry.updatedAt)
      : "";
    return { entry, payload, category, review, reviewDueDate };
  }), [entries]);
  const search = query.toLowerCase();
  const reviewCutoffDay = reviewCutoff === null ? "" : eventDay(new Date(reviewCutoff).toISOString());
  const visible = records.filter(record => {
    const { entry, review, reviewDueDate } = record;
    const due = reviewDueDate
      ? !!reviewCutoffDay && reviewDueDate <= reviewCutoffDay
      : reviewCutoff !== null && Number.isFinite(review) && review <= reviewCutoff;
    return (!search || `${entry.title} ${entry.kind}`.toLowerCase().includes(search)) &&
      (!category || record.category === category) &&
      (filter === "All" || entry.status === filter.toLowerCase() || (filter === "Reviews due" && due));
  });
  return <><p role="status">{message}</p>
    <div className="admin-entry-filters">
      <input aria-label="Find an entry" placeholder="Find an entry" value={query} onChange={event => setQuery(event.target.value)}/>
      <select aria-label="Filter entries by category" value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">All categories</option>
        {entryChoices.category.map(choice => <option key={choice}>{choice}</option>)}
      </select>
      <select aria-label="Filter entries" value={filter} onChange={event => {
        const next = event.target.value;
        setFilter(next);
        if (next === "Reviews due") setReviewCutoff(Date.now());
      }}>
        {["All", "Reviews due", "Draft", "Published", "Archived", "Deleted"].map(item => <option key={item}>{item}</option>)}
      </select>
    </div>
    <div className="admin-list">{visible.map(({ entry, payload, reviewDueDate }) => {
    const overdue = !!reviewDueDate && reviewDueDate < today;
    return <div className="admin-item" key={entry.id}>
      <span className="admin-item-title"><b>{entry.title}</b><small> · {entry.kind} · {entry.status}</small>
        {reviewDueDate && <span className={overdue ? "admin-review-due admin-review-overdue" : "admin-review-due"}>
          Review due date <time dateTime={reviewDueDate}>{formatDate(reviewDueDate)}</time>{overdue && " · Overdue"}
        </span>}
      </span>
      <div className="admin-item-actions" role="group" aria-label={`Actions for ${entry.title}`}>
        <button type="button" className="text-link" onClick={() => window.dispatchEvent(new CustomEvent("focus-load-entry", { detail: { ...payload, id: entry.id, kind: entry.kind, title: entry.title, status: entry.status } }))}>{entry.status === "deleted" ? "Restore / edit ↗" : "Edit ↗"}</button>
        {entry.status !== "deleted" && (pendingDelete === entry.id ? <>
          <span className="admin-delete-prompt" role="status">Move to Deleted? You can restore this entry.</span>
          <button className="text-link" type="button" disabled={busy} onClick={() => remove(entry.id)}>Confirm delete</button>
          <button className="text-link" type="button" disabled={busy} onClick={() => setPendingDelete(null)}>Cancel</button>
        </> : <button className="text-link" type="button" disabled={busy} onClick={() => setPendingDelete(entry.id)}>Delete</button>)}
      </div>
    </div>;
  })}{!visible.length && <p className="save-status">No entries match these filters.</p>}</div></>;
}
