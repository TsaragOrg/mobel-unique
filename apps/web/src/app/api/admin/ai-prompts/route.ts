import { handleListAiPromptsRequest } from "../../../../lib/admin-ai-prompts-route-handlers";
import { handleAdminAuthUnavailableRequest } from "../../../../lib/admin-route-handlers";
import { readAdminAiPromptsInput } from "./admin-ai-prompts-route-input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const adminInput = await readAdminAiPromptsInput();

    return handleListAiPromptsRequest(adminInput);
  } catch {
    return handleAdminAuthUnavailableRequest();
  }
}
