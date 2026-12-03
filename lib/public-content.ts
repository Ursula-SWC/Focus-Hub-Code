import { renderPublicPage } from "./render-public-page";
import type { Entry } from "./content";

export async function publicResponse(request: Request, env: Pick<Cloudflare.Env,"DB">): Promise<Response> {
  const headers = {"content-type":"text/html; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff", "referrer-policy":"strict-origin-when-cross-origin", "content-security-policy":"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self' https://chatgpt.com"};
  if (!["GET","HEAD"].includes(request.method)) return new Response("Method not allowed", {status:405,headers:{...headers,allow:"GET, HEAD"}});
  try {
    if (!env.DB) throw new Error("D1 unavailable");
    const path = new URL(request.url).pathname.replace(/\/$/, "") || "/";
    const kindFilter = path === "/resources" ? "kind IN ('resource','announcement')" : "kind = 'event'";
    const result = await env.DB.prepare(`SELECT id, kind, title, status, payload FROM entries WHERE status = 'published' AND ${kindFilter} ORDER BY title COLLATE NOCASE, id`).all<{id:string;kind:Entry["kind"];title:string;status:string;payload:string}>();
    const entries = result.results.map(row => {
      const payload = JSON.parse(row.payload);
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Invalid stored content");
      // Indexed columns are authoritative; stale embedded status cannot expose drafts.
      const text = (key: string) => typeof payload[key] === "string" ? payload[key] : "";
      return {id:row.id,kind:row.kind,title:row.title,status:row.status,provider:text("provider"),category:text("category"),area:text("area"),description:text("description"),sourceUrl:text("sourceUrl"),phone:text("phone"),email:text("email"),checked:text("checked"),review:text("review"),free:payload.free === true || payload.free === "true",start:text("start"),end:text("end"),venue:text("venue"),accessibility:text("accessibility"),publicStatus:text("publicStatus")} as Entry;
    });
    return new Response(request.method === "HEAD" ? null : renderPublicPage(entries,path), {headers});
  } catch {
    console.error("Public content query or rendering failed");
    return new Response(request.method === "HEAD" ? null : '<!doctype html><html lang="en"><title>Content temporarily unavailable</title><main><h1>Content temporarily unavailable</h1><p>Please try again shortly.</p><a href="/">Return to the hub</a></main></html>', {status:503,headers});
  }
}
