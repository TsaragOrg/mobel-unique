import { handleActivateAiPromptVersionRequest } from "../../../../../../../../lib/admin-ai-prompts-route-handlers";
import { handleAdminAuthUnavailableRequest } from "../../../../../../../../lib/admin-route-handlers";
import { readAdminAiPromptsInput } from "../../../../admin-ai-prompts-route-input";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface AiPromptVersionRouteContext {
  params: Promise<{
    prompt_key: string;
    version_id: string;
  }>;
}

export async function POST(
  _request: Request,
  context: AiPromptVersionRouteContext,
) {
  try {
    const adminInput = await readAdminAiPromptsInput();
    const { prompt_key: promptKey, version_id: versionId } =
      await context.params;

    return handleActivateAiPromptVersionRequest({
      ...adminInput,
      promptKey,
      versionId,
    });
  } catch {
    return handleAdminAuthUnavailableRequest();
  }
}
