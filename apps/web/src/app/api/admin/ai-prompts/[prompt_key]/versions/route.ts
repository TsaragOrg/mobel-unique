import { handleCreateAiPromptVersionRequest } from "../../../../../../lib/admin-ai-prompts-route-handlers";
import { handleAdminAuthUnavailableRequest } from "../../../../../../lib/admin-route-handlers";
import { readAdminAiPromptsInput } from "../../admin-ai-prompts-route-input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface AiPromptRouteContext {
  params: Promise<{
    prompt_key: string;
  }>;
}

export async function POST(request: Request, context: AiPromptRouteContext) {
  try {
    const adminInput = await readAdminAiPromptsInput();
    const { prompt_key: promptKey } = await context.params;

    return handleCreateAiPromptVersionRequest({
      ...adminInput,
      promptKey,
      request,
    });
  } catch {
    return handleAdminAuthUnavailableRequest();
  }
}
