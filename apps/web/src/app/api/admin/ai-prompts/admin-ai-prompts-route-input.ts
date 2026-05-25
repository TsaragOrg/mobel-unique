import { cookies, headers } from "next/headers";
import { ADMIN_TRUSTED_DEVICE_COOKIE } from "../../../../lib/admin-auth";
import { createSupabaseAdminAiPromptStore } from "../../../../lib/admin-ai-prompts";
import { createServerAdminAuth } from "../../../../lib/admin-server";

export async function readAdminAiPromptsInput() {
  const headerStore = await headers();
  const cookieStore = await cookies();

  return {
    adminAuth: createServerAdminAuth(),
    authorizationHeader: headerStore.get("authorization") ?? undefined,
    createStore: createSupabaseAdminAiPromptStore,
    trustedDeviceSecret:
      cookieStore.get(ADMIN_TRUSTED_DEVICE_COOKIE)?.value ?? undefined,
  };
}
