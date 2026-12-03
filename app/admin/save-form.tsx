"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { ChoiceInput } from "./choice-input";
import { eventDay, eventTime, londonEventValue, validDate } from "../../lib/entry-validation";

const fields = [
  ["sourceUrl", "Source URL", "url"], ["phone", "Public phone", "tel"], ["email", "Public email", "email"],
  ["checked", "Last checked", "date"], ["review", "Next review", "date"],
] as const;

export function SaveForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const originalDates = useRef(new Map<string, { stored: string; displayed: string }>());
  const [kind, setKind] = useState("resource");
  const [choices, setChoices] = useState({ category: "", area: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    const load = (event: Event) => {
      const detail = (event as CustomEvent<Record<string, unknown>>).detail;
      formRef.current?.reset();
      setPreview(null);
      setKind(String(detail?.kind || "resource"));
      setChoices({ category: String(detail?.category ?? ""), area: String(detail?.area ?? "") });
      for (const [name, value] of Object.entries(detail || {})) {
        if (["category", "area", "kind"].includes(name)) continue;
        const control = formRef.current?.querySelector(`[name="${CSS.escape(name)}"]`) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
        if (!control) continue;
        if (control instanceof HTMLInputElement && control.type === "checkbox") control.checked = value === true || value === "true";
        else if (control instanceof HTMLInputElement && ["date", "datetime-local"].includes(control.type)) {
          const stored = String(value ?? "");
          const day = eventDay(stored);
          const time = eventTime(stored);
          control.value = control.type === "date" ? day : day && `${day}T${time || "00:00"}${stored.match(/T\d{2}:\d{2}(:\d{2}(?:\.\d+)?)/)?.[1] || ""}`;
          originalDates.current.set(name, { stored, displayed: control.value });
          if (stored && !validDate(stored)) control.setCustomValidity("Choose a valid replacement date.");
        }
        else control.value = name === "status" && value === "deleted" ? "draft" : String(value ?? "");
      }
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      setMessage("Editing saved entry. Choose a status and save your changes.");
    };
    window.addEventListener("focus-load-entry", load);
    return () => window.removeEventListener("focus-load-entry", load);
  }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setErrors({});
    setSaving(true); setMessage("Saving…");
    const value = Object.fromEntries(formData.entries());
    let dateField = "";
    try {
      for (const name of ["checked", "review", "start", "end"]) {
        const original = originalDates.current.get(name);
        if (original && value[name] === original.displayed) {
          value[name] = original.stored;
        } else if ((name === "start" || name === "end") && value[name]) {
          dateField = name;
          value[name] = londonEventValue(String(value[name]));
          dateField = "";
        }
      }
      const response = await fetch("/api/admin/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value) });
      const result = await response.json() as { error?: string; field?: string };
      if (!response.ok && result.field) {
        setErrors({ [result.field]: result.error || "Check this field." });
        setMessage("Check the highlighted field and try again.");
        return;
      }
      if (!response.ok) throw new Error(result.error || "Save failed");
      setMessage("Saved. Published changes are available immediately.");
      (document.getElementById("entry-form") as HTMLFormElement)?.reset();
      window.location.reload();
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Could not save";
      if (dateField) {
        setErrors({ [dateField]: detail });
        setMessage("Check the highlighted field and try again.");
      } else setMessage(detail);
    }
    finally { setSaving(false); }
  }
  function clearError(name: string) {
    setErrors(current => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }
  const validation = (name: string) => ({
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `entry-${name}-error` : undefined,
  });
  const errorText = (name: string) => errors[name]
    ? <span id={`entry-${name}-error`} className="entry-field-error" role="alert">{errors[name]}</span>
    : null;
  const input = (name: string, label: string, type = "text", required = false) =>
    <label key={name}>{label}<input name={name} type={type} required={required} {...validation(name)}/>{errorText(name)}</label>;
  return <form ref={formRef} id="entry-form" className="admin-form" onSubmit={submit} onReset={() => {
    setKind("resource");
    setChoices({ category: "", area: "" });
    setErrors({});
    originalDates.current.clear();
    formRef.current?.querySelectorAll<HTMLInputElement>("input").forEach(input => input.setCustomValidity(""));
  }} onInvalid={event => {
    const control = event.target;
    if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
      setErrors(current => ({ ...current, [control.name]: control.validationMessage }));
    }
  }} onInput={event => {
    if (event.target instanceof HTMLInputElement) event.target.setCustomValidity("");
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) clearError(event.target.name);
  }}>
    <input type="hidden" name="id"/>
    <label>Content type<select name="kind" value={kind} onChange={event => setKind(event.target.value)}><option value="resource">Resource</option><option value="announcement">Announcement</option><option value="event">Event</option></select></label>
    <label>Status<select name="status"><option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option></select></label>
    {input("title", "Title", "text", true)}
    {input("provider", "Provider / organiser", "text", true)}
    {(["category", "area"] as const).map(name => <ChoiceInput key={name} name={name}
      label={name === "category" ? "Category" : "Area"} value={choices[name]} error={errors[name]}
      onChange={value => { setChoices(current => ({ ...current, [name]: value })); clearError(name); }}/>)}
    {fields.map(([name, label, type]) => input(name, label, type))}
    <label className="wide">Description<textarea name="description" required minLength={12} {...validation("description")}/>{errorText("description")}</label>
    <label>Public status / cost<input name="publicStatus" placeholder="Free · booking required · open"/></label>
    <fieldset className={`entry-event-details${kind === "event" ? " entry-event-highlight" : ""}`}>
      <legend>Event dates and venue</legend>
      <div className="entry-event-fields">
        <label>Event start (UK time)<input name="start" type="datetime-local" step="any" {...validation("start")}/>{errorText("start")}</label>
        <label>Event end (UK time, optional)<input name="end" type="datetime-local" step="any" {...validation("end")}/>{errorText("end")}</label>
        {input("venue", "Venue")}
      </div>
    </fieldset>
    <label>Accessibility details<input name="accessibility"/></label>
    <label>Free<input name="free" type="checkbox" value="true"/></label>
    <div className="save-row"><button className="button button-outline" type="button" onClick={() => { formRef.current?.reset(); setPreview(null); setMessage("Ready for a new entry."); }}>New entry</button><button className="button button-outline" type="button" onClick={() => { const value = Object.fromEntries(new FormData(formRef.current!).entries()); setPreview(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, String(item)]))); }}>Preview draft</button><button className="button button-green" type="submit" disabled={saving}>{saving ? "Saving…" : "Save entry"} <span>↗</span></button><span className="save-status" role="status" aria-live="polite">{message}</span></div>
    {preview && <section className="draft-preview"><p className="eyebrow">DRAFT PREVIEW · NOT PUBLIC</p><h3>{preview.title || "Untitled entry"}</h3><p>{preview.provider}{preview.category ? ` · ${preview.category}` : ""}{preview.area ? ` · ${preview.area}` : ""}</p><p>{preview.description || "Add a description to preview it here."}</p></section>}
  </form>;
}
