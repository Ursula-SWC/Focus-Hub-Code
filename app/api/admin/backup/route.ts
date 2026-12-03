import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { adminResponse } from "@/lib/admin-api";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return adminResponse(request, env, await getChatGPTUser(), "backup");
}
