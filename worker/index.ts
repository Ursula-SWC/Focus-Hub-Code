import handler from "vinext/server/fetch-handler";
import { publicResponse } from "../lib/public-content";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const PUBLIC_PATHS = new Set(["/", "/events", "/resources"]);
const AUTH_PATHS = new Set(["/signin-with-chatgpt", "/signout-with-chatgpt", "/callback"]);
const RATE_LIMITED_ADMIN_WRITES = new Set([
  "/api/admin/save", "/api/admin/import", "/api/admin/delete",
]);
type EdgeCache = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

function clientKey(request: Request, scope: string) {
  // CF-Connecting-IP is set by Cloudflare at the edge. Never trust a caller
  // supplied X-Forwarded-For value for abuse controls.
  return `${scope}:${request.headers.get("cf-connecting-ip") || "unknown"}`;
}

async function rateLimit(request: Request, env: Cloudflare.Env, pathname: string) {
  const path = pathname.replace(/\/$/, "") || "/";
  const limiters: RateLimit[] = [];
  let scope = path;
  if (PUBLIC_PATHS.has(path)) {
    if (env.PUBLIC_RATE_LIMITER) limiters.push(env.PUBLIC_RATE_LIMITER);
    scope = "public";
  } else if (path.startsWith("/admin") || path.startsWith("/api/admin")) {
    if (env.ADMIN_RATE_LIMITER) limiters.push(env.ADMIN_RATE_LIMITER);
    if (RATE_LIMITED_ADMIN_WRITES.has(path) && env.ADMIN_WRITE_RATE_LIMITER) {
      limiters.push(env.ADMIN_WRITE_RATE_LIMITER);
    }
    scope = RATE_LIMITED_ADMIN_WRITES.has(path) ? "admin-write" : "admin";
  } else if (AUTH_PATHS.has(path)) {
    if (env.AUTH_RATE_LIMITER) limiters.push(env.AUTH_RATE_LIMITER);
    scope = "auth";
  }
  if (!limiters.length) return null; // Local previews and missing optional bindings stay available.
  try {
    for (const limiter of limiters) {
      const { success } = await limiter.limit({ key: clientKey(request, scope) });
      if (!success) return new Response("Too many requests. Please wait a minute and try again.", {
        status: 429,
        headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "60", "x-content-type-options": "nosniff" },
      });
    }
    return null;
  } catch {
    // The rate limit service is an additional safeguard. A transient binding
    // failure must not take the public information site or sign-in offline.
    return null;
  }
}

function cacheKeys(request: Request) {
  const url = new URL(request.url);
  const fresh = new Request(`${url.origin}${url.pathname}`, { method: "GET" });
  const stale = new Request(`${url.origin}${url.pathname}?__focus_hub_stale=1`, { method: "GET" });
  return { fresh, stale };
}

async function servePublicPage(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
  const canCache = request.method === "GET" || request.method === "HEAD";
  const cache = (globalThis.caches as unknown as { default?: EdgeCache } | undefined)?.default;
  const keys = canCache ? cacheKeys(request) : null;
  if (request.method === "GET" && cache && keys) {
    try {
      const hit = await cache.match(keys.fresh);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set("x-hub-cache", "HIT");
        return new Response(hit.body, { status: hit.status, headers });
      }
    } catch { /* Cache is best-effort; D1 remains the source of truth. */ }
  }
  const response = await publicResponse(request, env);
  if (response.status === 200 && cache && keys) {
    try {
      const freshHeaders = new Headers(response.headers);
      freshHeaders.set("cache-control", "public, max-age=60, s-maxage=60, stale-while-revalidate=300");
      const freshResponse = new Response(response.clone().body, { status: response.status, headers: freshHeaders });
      const staleHeaders = new Headers(freshHeaders);
      staleHeaders.set("cache-control", "public, max-age=86400");
      staleHeaders.set("x-hub-cache", "STALE");
      const staleResponse = new Response(response.clone().body, { status: response.status, headers: staleHeaders });
      ctx.waitUntil(Promise.all([cache.put(keys.fresh, freshResponse), cache.put(keys.stale, staleResponse)]).catch(() => {}));
      const headers = new Headers(response.headers);
      headers.set("cache-control", "public, max-age=60, s-maxage=60, stale-while-revalidate=300");
      headers.set("x-hub-cache", "MISS");
      return new Response(response.body, { status: response.status, headers });
    } catch { /* Return the live D1 result even if edge storage is unavailable. */ }
  }
  if (response.status >= 500 && cache && keys) {
    try {
      const stale = await cache.match(keys.stale);
      if (stale) {
        const headers = new Headers(stale.headers);
        headers.set("cache-control", "no-store");
        headers.set("x-hub-cache", "STALE");
        return new Response(stale.body, { status: 200, headers });
      }
    } catch { /* No cached copy: preserve the explicit temporary error page. */ }
  }
  return response;
}

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, async () => {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/$/, "") || "/";
      const limited = await rateLimit(request, env, path);
      if (limited) return limited;
      if (PUBLIC_PATHS.has(path)) {
        return servePublicPage(request, env, ctx);
      }
      const response = await handler.fetch(request, env, ctx);
      if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/admin")) {
        const headers = new Headers(response.headers);
        headers.set("cache-control", "private, no-store");
        headers.set("x-content-type-options", "nosniff");
        return new Response(response.body, { status: response.status, headers });
      }
      return response;
    });
  },
};

export default worker;
