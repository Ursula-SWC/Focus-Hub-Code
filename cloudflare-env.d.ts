declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    ADMIN_EMAILS?: string;
    PUBLIC_RATE_LIMITER?: RateLimit;
    ADMIN_RATE_LIMITER?: RateLimit;
    ADMIN_WRITE_RATE_LIMITER?: RateLimit;
    AUTH_RATE_LIMITER?: RateLimit;
  }
}
