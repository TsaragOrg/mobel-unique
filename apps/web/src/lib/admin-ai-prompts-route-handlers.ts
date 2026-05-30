import { formatAdminErrorCodeMessage } from "../app/admin/admin-copy";
import {
  type AdminAuthorizationResult,
  type createAdminAuth,
} from "./admin-auth";
import {
  AdminAiPromptOperationError,
  ADMIN_AI_PROMPT_CHANGE_NOTE_MAX_LENGTH,
  previewAdminAiPromptBody,
  shapeAiPromptDetailResponse,
  shapeAiPromptListItemResponse,
  shapeAiPromptPreviewResponse,
  shapeAiPromptValidationResponse,
  validateAdminAiPromptBody,
  type AdminAiPromptOperationErrorData,
  type AdminAiPromptStore,
} from "./admin-ai-prompts";

export type { AdminAiPromptStore } from "./admin-ai-prompts";

type AdminAuth = ReturnType<typeof createAdminAuth>;

interface BaseInput {
  adminAuth: AdminAuth;
  authorizationHeader: string | undefined;
  createStore: () => AdminAiPromptStore;
  trustedDeviceSecret: string | undefined;
}

type PromptInput = BaseInput & {
  promptKey: string;
};

type PromptVersionInput = PromptInput & {
  versionId: string;
};

type PromptRequestInput = PromptInput & {
  request: Request;
};

export async function handleListAiPromptsRequest(input: BaseInput) {
  return withAuthorizedStore(input, async ({ store }) => {
    const prompts = await store.listPrompts();

    return jsonResponse(
      {
        data: {
          prompts: prompts.map(shapeAiPromptListItemResponse),
        },
        meta: {},
      },
      200,
    );
  });
}

export async function handleGetAiPromptRequest(input: PromptInput) {
  return withAuthorizedStore(input, async ({ store }) => {
    const prompt = await store.getPrompt(input.promptKey);

    if (!prompt) {
      return notFoundResponse();
    }

    return jsonResponse(
      {
        data: {
          prompt: shapeAiPromptDetailResponse(prompt),
        },
        meta: {},
      },
      200,
    );
  });
}

export async function handleValidateAiPromptRequest(input: PromptRequestInput) {
  return withAuthorizedStore(input, async ({ store }) => {
    const body = await readJsonObject(input.request);

    if (!body.ok) {
      return validationResponse(body);
    }

    const payload = validatePromptBodyPayload(body.value);

    if (!payload.ok) {
      return validationResponse(payload);
    }

    const prompt = await store.getPrompt(input.promptKey);

    if (!prompt) {
      return notFoundResponse();
    }

    const validation = validateAdminAiPromptBody({
      body: payload.value.body,
      variables: prompt.variables,
    });

    return jsonResponse(
      {
        data: {
          validation: shapeAiPromptValidationResponse(validation),
        },
        meta: {},
      },
      200,
    );
  });
}

export async function handlePreviewAiPromptRequest(input: PromptRequestInput) {
  return withAuthorizedStore(input, async ({ store }) => {
    const body = await readJsonObject(input.request);

    if (!body.ok) {
      return validationResponse(body);
    }

    const payload = validatePromptBodyPayload(body.value);

    if (!payload.ok) {
      return validationResponse(payload);
    }

    const prompt = await store.getPrompt(input.promptKey);

    if (!prompt) {
      return notFoundResponse();
    }

    const preview = previewAdminAiPromptBody({
      body: payload.value.body,
      variables: prompt.variables,
    });

    return jsonResponse(
      {
        data: {
          preview: shapeAiPromptPreviewResponse(preview),
        },
        meta: {},
      },
      200,
    );
  });
}

export async function handleCreateAiPromptVersionRequest(
  input: PromptRequestInput,
) {
  return withAuthorizedStore(input, async ({ authorization, store }) => {
    const body = await readJsonObject(input.request);

    if (!body.ok) {
      return validationResponse(body);
    }

    const payload = validatePromptVersionPayload(body.value);

    if (!payload.ok) {
      return validationResponse(payload);
    }

    const prompt = await store.getPrompt(input.promptKey);

    if (!prompt) {
      return notFoundResponse();
    }

    const validation = validateAdminAiPromptBody({
      body: payload.value.body,
      variables: prompt.variables,
    });

    if (!validation.ok) {
      return validationResponse({
        error: {
          code: "VALIDATION_FAILED",
          details: {
            errors: validation.errors,
            variables_used: validation.variablesUsed,
          },
          message: "Prompt template validation failed.",
        },
        status: 422,
      });
    }

    const updatedPrompt = await store.createPromptVersion(input.promptKey, {
      body: payload.value.body,
      change_note: payload.value.change_note,
      created_by_admin_user_id: authorization.user.id,
      variables_used: validation.variablesUsed,
    });

    if (!updatedPrompt) {
      return notFoundResponse();
    }

    return jsonResponse(
      {
        data: {
          prompt: shapeAiPromptDetailResponse(updatedPrompt),
        },
        meta: {},
      },
      201,
    );
  });
}

export async function handleActivateAiPromptVersionRequest(
  input: PromptVersionInput,
) {
  return withAuthorizedStore(input, async ({ store }) => {
    const prompt = await store.activatePromptVersion(
      input.promptKey,
      input.versionId,
    );

    if (!prompt) {
      return notFoundResponse();
    }

    return jsonResponse(
      {
        data: {
          prompt: shapeAiPromptDetailResponse(prompt),
        },
        meta: {},
      },
      200,
    );
  });
}

export async function handleResetAiPromptRequest(input: PromptInput) {
  return withAuthorizedStore(input, async ({ store }) => {
    const prompt = await store.resetPrompt(input.promptKey);

    if (!prompt) {
      return notFoundResponse();
    }

    return jsonResponse(
      {
        data: {
          prompt: shapeAiPromptDetailResponse(prompt),
        },
        meta: {},
      },
      200,
    );
  });
}

async function withAuthorizedStore(
  input: BaseInput,
  callback: (input: {
    authorization: Extract<AdminAuthorizationResult, { ok: true }>;
    store: AdminAiPromptStore;
  }) => Promise<Response>,
) {
  try {
    const authorization = await input.adminAuth.authorizeRequest({
      authorizationHeader: input.authorizationHeader,
      trustedDeviceSecret: input.trustedDeviceSecret,
    });

    if (!authorization.ok) {
      return jsonResponse(
        {
          error: authorization.error,
        },
        authorization.status,
      );
    }

    return await callback({
      authorization,
      store: input.createStore(),
    });
  } catch (error) {
    if (error instanceof AdminAiPromptOperationError) {
      return aiPromptErrorResponse(error);
    }

    return aiPromptErrorResponse({
      code: "AI_PROMPTS_UNAVAILABLE",
      message: "AI prompt settings are unavailable.",
      status: 500,
    });
  }
}

async function readJsonObject(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      error: {
        code: "UNSUPPORTED_MEDIA_TYPE",
        details: {},
        message: "Request body must be JSON.",
      },
      ok: false as const,
      status: 415 as const,
    };
  }

  try {
    const value = await request.json();

    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return {
        error: {
          code: "INVALID_REQUEST",
          details: {},
          message: "Request body must be a JSON object.",
        },
        ok: false as const,
        status: 400 as const,
      };
    }

    return {
      ok: true as const,
      value,
    };
  } catch {
    return {
      error: {
        code: "INVALID_JSON",
        details: {},
        message: "Request body must be valid JSON.",
      },
      ok: false as const,
      status: 400 as const,
    };
  }
}

function validatePromptBodyPayload(value: Record<string, unknown>) {
  const unsupportedFields = Object.keys(value).filter((key) => key !== "body");

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  if (typeof value.body !== "string") {
    return invalidRequest("Prompt body must be a string.");
  }

  return {
    ok: true as const,
    value: {
      body: value.body,
    },
  };
}

function validatePromptVersionPayload(value: Record<string, unknown>) {
  const unsupportedFields = Object.keys(value).filter(
    (key) => key !== "body" && key !== "change_note",
  );

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  if (typeof value.body !== "string") {
    return invalidRequest("Prompt body must be a string.");
  }

  if (
    value.change_note !== undefined &&
    value.change_note !== null &&
    typeof value.change_note !== "string"
  ) {
    return invalidRequest("Prompt change note must be a string.");
  }

  const changeNote =
    typeof value.change_note === "string" ? value.change_note.trim() : null;

  if (
    changeNote &&
    changeNote.length > ADMIN_AI_PROMPT_CHANGE_NOTE_MAX_LENGTH
  ) {
    return {
      error: {
        code: "VALIDATION_FAILED",
        details: {
          max_length: ADMIN_AI_PROMPT_CHANGE_NOTE_MAX_LENGTH,
        },
        message: "Prompt change note is too long.",
      },
      ok: false as const,
      status: 422 as const,
    };
  }

  return {
    ok: true as const,
    value: {
      body: value.body,
      change_note: changeNote,
    },
  };
}

function invalidRequest(message: string) {
  return {
    error: {
      code: "INVALID_REQUEST",
      details: {},
      message,
    },
    ok: false as const,
    status: 400 as const,
  };
}

function unsupportedField(fields: string[]) {
  return {
    error: {
      code: "UNSUPPORTED_FIELD",
      details: {
        fields,
      },
      message: "Request contains unsupported fields.",
    },
    ok: false as const,
    status: 400 as const,
  };
}

function validationResponse(input: {
  error: {
    code: string;
    details?: Record<string, unknown>;
    message: string;
  };
  status: number;
}) {
  return jsonResponse(
    {
      error: {
        ...input.error,
        message: formatAdminErrorCodeMessage(input.error.code),
      },
    },
    input.status,
  );
}

function notFoundResponse() {
  return jsonResponse(
    {
      error: {
        code: "AI_PROMPT_NOT_FOUND",
        message: formatAdminErrorCodeMessage("AI_PROMPT_NOT_FOUND"),
      },
    },
    404,
  );
}

function aiPromptErrorResponse(error: AdminAiPromptOperationErrorData) {
  return jsonResponse(
    {
      error: {
        code: error.code,
        details: error.details ?? {},
        message: formatAdminErrorCodeMessage(error.code),
      },
    },
    error.status,
  );
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    },
    status,
  });
}
