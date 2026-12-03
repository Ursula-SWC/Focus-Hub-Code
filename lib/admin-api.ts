import { resourceReviewDueDate } from "./review-due-date";
import { EntryFieldError, validateEntry } from "./entry-validation";
import type { Entry } from "./content";

type User = { email: string } | null;
type Action = "save" | "import" | "delete" | "export" | "backup";
export const isAdmin = (email: string, allowlist = "") => !!email && allowlist.split(",").some(item => item.trim().toLowerCase() === email.toLowerCase());
const json = (value: unknown, status = 200) => Response.json(value, {status,headers:{"cache-control":"private, no-store","x-content-type-options":"nosniff"}});
async function readBody(request: Request) {
  if (Number(request.headers.get("content-length"))>1_000_000) throw new Error("Request exceeds 1 MB.");
  const reader = request.body?.getReader(); if (!reader) throw new Error("Invalid request body.");
  let total=0; const chunks: Uint8Array[]=[];
  while (true) { const {done,value}=await reader.read(); if(done)break; total+=value.length; if(total>1_000_000){await reader.cancel();throw new Error("Request exceeds 1 MB.");} chunks.push(value); }
  const bytes=new Uint8Array(total); let offset=0; for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const body=JSON.parse(new TextDecoder().decode(bytes));
  if (!body || typeof body!=="object" || Array.isArray(body)) throw new Error("Request must be a JSON object.");
  return body as Record<string,unknown>;
}
export async function adminResponse(request: Request, env: Pick<Cloudflare.Env,"DB"|"ADMIN_EMAILS">, user: User, action: Action): Promise<Response> {
  if (!user) return json({error:"Sign in to continue."},401);
  if (!isAdmin(user.email,env.ADMIN_EMAILS)) return json({error:"Administrator access required."},403);
  if (!env.DB) return json({error:"Database unavailable."},503);
  const db=env.DB;
  const mutation=["save","import","delete"].includes(action);
  if (request.method !== (mutation?"POST":"GET")) return json({error:"Method not allowed."},405);
  if (mutation) {
    if (request.headers.get("sec-fetch-site")==="cross-site" || (request.headers.get("origin") && request.headers.get("origin")!==new URL(request.url).origin)) return json({error:"Cross-site request rejected."},403);
    if (request.headers.get("content-type")?.split(";")[0].trim()!=="application/json") return json({error:"Send application/json."},415);
  }
  try {
    if (!mutation) {
      const result=await db.prepare("SELECT id, kind, title, status, payload, updated_at FROM entries ORDER BY updated_at DESC, id").all<{id:string;kind:string;title:string;status:string;payload:string;updated_at:string}>();
      let value:unknown;
      if(action==="export") value=result.results.filter(row=>row.status!=="deleted").map(row=>({...JSON.parse(row.payload),id:row.id,kind:row.kind,title:row.title,status:row.status}));
      else {const [audit,sourceImports]=await db.batch([db.prepare("SELECT * FROM audit_log ORDER BY id DESC"),db.prepare("SELECT * FROM source_imports")]);value={createdAt:new Date().toISOString(),entries:result.results,audit:audit.results,sourceImports:sourceImports.results};}
      return new Response(JSON.stringify(value,null,2),{headers:{"content-type":"application/json; charset=utf-8","cache-control":"private, no-store","content-disposition":`attachment; filename=focus-hub-${action==="export"?"entries":"backup"}.json`}});
    }
    let body:Record<string,unknown>; let prepared:Entry[]=[];
    try {
      body=await readBody(request);
      if(action==="import") {
        if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>50) throw new Error("Import one to fifty entries at a time.");
        prepared=body.entries.map((row, index)=>{
          try {
            // Accept both new flat exports and the previous row/payload format.
            if(row && typeof row==="object" && typeof row.payload==="string") return validateEntry({...JSON.parse(row.payload),id:row.id,kind:row.kind,title:row.title,status:row.status});
            return validateEntry(row);
          } catch (error) {
            const identifier = [row?.title, row?.id].find(value => typeof value === "string" && value.trim());
            const label = `Entry ${index + 1}${identifier ? ` (${identifier.slice(0, 200)})` : ""}`;
            const message = error instanceof Error ? error.message : "Invalid entry.";
            if (error instanceof EntryFieldError) throw new EntryFieldError(error.field, `${label}, ${error.field}: ${message}`);
            throw new Error(`${label}: ${message}`);
          }
        });
        if(new Set(prepared.map(e=>e.id)).size!==prepared.length)throw new Error("Duplicate entry IDs in this import.");
      } else if(action==="save") prepared=[validateEntry(body)];
      else if(typeof body.id!=="string" || !body.id || body.id.length>200)throw new Error("Choose a valid entry.");
    } catch(error) {return json({error:error instanceof Error?error.message:"Invalid input.",field:error instanceof EntryFieldError?error.field:undefined},400);}
    const now=new Date().toISOString();
    if(action==="delete") {
      // Recoverable deletion: retain the record in D1, exclude it from publication.
      const results=await db.batch([
        db.prepare("INSERT INTO audit_log (actor,action,entry_id,created_at) SELECT ?, 'delete', id, ? FROM entries WHERE id=? AND status!='deleted'").bind(user.email,now,body.id),
        db.prepare("UPDATE entries SET status='deleted', payload=json_set(payload,'$.status','deleted'), updated_at=? WHERE id=? AND status!='deleted'").bind(now,body.id),
      ]);
      return results[1].meta.changes ? json({ok:true,id:body.id}) : json({error:"Entry not found or already deleted."},404);
    }
    const statements=prepared.flatMap(entry=>{
      const changeLog = action === "import"
        ? db.prepare("INSERT INTO audit_log (actor,action,entry_id,created_at) VALUES (?, 'import', ?, ?)").bind(user.email,entry.id,now)
        : db.prepare("INSERT INTO audit_log (actor,action,entry_id,created_at) VALUES (?, CASE WHEN NOT EXISTS (SELECT 1 FROM entries WHERE id=?) THEN 'create' WHEN (SELECT status FROM entries WHERE id=?)='deleted' THEN 'restore' ELSE 'edit' END, ?, ?)").bind(user.email,entry.id,entry.id,entry.id,now);
      const publishLog = db.prepare("INSERT INTO audit_log (actor,action,entry_id,created_at) SELECT ?, 'publish', ?, ? WHERE ?='published' AND NOT EXISTS (SELECT 1 FROM entries WHERE id=? AND status='published')").bind(user.email,entry.id,now,entry.status,entry.id);
      const unpublishLog = db.prepare("INSERT INTO audit_log (actor,action,entry_id,created_at) SELECT ?, 'unpublish', ?, ? WHERE ?!='published' AND EXISTS (SELECT 1 FROM entries WHERE id=? AND status='published')").bind(user.email,entry.id,now,entry.status,entry.id);
      const payload = entry.kind === "resource"
        ? { ...entry, reviewDueDate: resourceReviewDueDate(entry.review, now) }
        : entry;
      const save = db.prepare("INSERT INTO entries (id,kind,title,status,payload,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,status=excluded.status,payload=excluded.payload,updated_at=excluded.updated_at").bind(entry.id,entry.kind,entry.title,entry.status,JSON.stringify(payload),now);
      return [changeLog,publishLog,unpublishLog,save];
    });
    await db.batch(statements);
    return json({ok:true,count:prepared.length,id:prepared[0].id,updatedAt:now});
  } catch {console.error(`Admin ${action} database operation failed`);return json({error:"The database operation failed. Please try again."},503);}
}
