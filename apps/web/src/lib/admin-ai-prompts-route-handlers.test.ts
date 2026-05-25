import { describe, expect, it, vi } from "vitest";
import { createAdminAuth, type AdminAuthUser } from "./admin-auth";
import {
  handleActivateAiPromptVersionRequest,
  handleCreateAiPromptVersionRequest,
  handleGetAiPromptRequest,
  handleListAiPromptsRequest,
  handlePreviewAiPromptRequest,
  handleResetAiPromptRequest,
  handleValidateAiPromptRequest,
} from "./admin-ai-prompts-route-handlers";
import type {
  AdminAiPromptDetail,
  AdminAiPromptListItem,
  AdminAiPromptStore,
} from "./admin-ai-prompts";

const adminUser: AdminAuthUser = {
  app_metadata: {
    mobel_unique: {
      role: "admin",
    },
  },
  id: "00000000-0000-4000-8000-000000000501",
  user_metadata: {},
};

const nonAdminUser: AdminAuthUser = {
  app_metadata: {},
  id: "00000000-0000-4000-8000-000000000502",
  user_metadata: {},
};

const promptDetail: AdminAiPromptDetail = {
  active_version: {
    activated_at: "2026-05-22T08:00:00.000Z",
    archived_at: null,
    body: "Place a sofa {{sofa_width}}m wide in a {{room_width}}m room.",
    body_checksum: "checksum-v2",
    change_note: "Tighten sizing.",
    created_at: "2026-05-22T08:00:00.000Z",
    created_by_admin_user_id: adminUser.id,
    id: "00000000-0000-4000-8000-000000000602",
    is_seeded_default: false,
    prompt_definition_id: "00000000-0000-4000-8000-000000000601",
    variables_used: ["sofa_width", "room_width"],
    version_number: 2,
  },
  active_version_id: "00000000-0000-4000-8000-000000000602",
  admin_description: "Prompt used to place a sofa against a back wall.",
  admin_label: "In-home placement: back wall",
  created_at: "2026-05-22T07:00:00.000Z",
  default_version_id: "00000000-0000-4000-8000-000000000603",
  id: "00000000-0000-4000-8000-000000000601",
  is_advanced: false,
  output_contract: "Return one final image.",
  prompt_key: "in_home.placement.back_wall",
  provider_role: "openai_image_edit",
  updated_at: "2026-05-22T08:00:00.000Z",
  variables: [
    {
      description: "Back wall width.",
      example: "4.2",
      label: "Room width",
      name: "room_width",
      required: true,
    },
    {
      description: "Sofa real width.",
      example: "2.8",
      label: "Sofa width",
      name: "sofa_width",
      required: true,
    },
    {
      description: "Corrective feedback.",
      example: "Keep the sofa centered.",
      fallback: "",
      label: "Feedback",
      name: "feedback_block",
      required: false,
    },
  ],
  versions: [
    {
      activated_at: "2026-05-22T08:00:00.000Z",
      archived_at: null,
      body: "Place a sofa {{sofa_width}}m wide in a {{room_width}}m room.",
      body_checksum: "checksum-v2",
      change_note: "Tighten sizing.",
      created_at: "2026-05-22T08:00:00.000Z",
      created_by_admin_user_id: adminUser.id,
      id: "00000000-0000-4000-8000-000000000602",
      is_seeded_default: false,
      prompt_definition_id: "00000000-0000-4000-8000-000000000601",
      variables_used: ["sofa_width", "room_width"],
      version_number: 2,
    },
    {
      activated_at: "2026-05-22T07:00:00.000Z",
      archived_at: null,
      body: "Default placement prompt using {{sofa_width}} and {{room_width}}.",
      body_checksum: "checksum-v1",
      change_note: "Seeded default.",
      created_at: "2026-05-22T07:00:00.000Z",
      created_by_admin_user_id: null,
      id: "00000000-0000-4000-8000-000000000603",
      is_seeded_default: true,
      prompt_definition_id: "00000000-0000-4000-8000-000000000601",
      variables_used: ["sofa_width", "room_width"],
      version_number: 1,
    },
  ],
  workflow: "in_home_simulation",
};

const { versions: _versions, ...promptListItemBase } = promptDetail;
const promptListItem: AdminAiPromptListItem = promptListItemBase;

function createRouteAuth({
  activeDevice = true,
  user = adminUser,
}: {
  activeDevice?: boolean;
  user?: AdminAuthUser;
}) {
  return createAdminAuth({
    authVerifier: {
      async getUser(accessToken) {
        if (accessToken === "anonymous") {
          return {
            error: new Error("missing"),
            user: null,
          };
        }

        return {
          error: null,
          user,
        };
      },
    },
    environment: "local",
    trustedDeviceStore: {
      async findActiveDevice() {
        return activeDevice
          ? {
              id: "00000000-0000-4000-8000-000000000503",
            }
          : null;
      },
      async registerDevice() {
        return {
          id: "00000000-0000-4000-8000-000000000504",
        };
      },
      async touchDevice() {},
    },
  });
}

function createFakeStore(
  overrides: Partial<AdminAiPromptStore> = {},
): AdminAiPromptStore {
  return {
    activatePromptVersion: vi.fn(async () => promptDetail),
    createPromptVersion: vi.fn(async () => promptDetail),
    getPrompt: vi.fn(async () => promptDetail),
    listPrompts: vi.fn(async () => [promptListItem]),
    resetPrompt: vi.fn(async () => promptDetail),
    ...overrides,
  };
}

async function readJson(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/admin/ai-prompts/test", {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
  });
}

describe("admin AI prompts route handlers", () => {
  it("lists protected prompt definitions without prompt bodies", async () => {
    const response = await handleListAiPromptsRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore(),
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toMatchObject({
      data: {
        prompts: [
          {
            active_version: {
              id: "00000000-0000-4000-8000-000000000602",
              version_number: 2,
            },
            prompt_key: "in_home.placement.back_wall",
          },
        ],
      },
      meta: {},
    });
    expect(JSON.stringify(body)).not.toContain("Place a sofa");
    expect(JSON.stringify(body)).not.toContain("service_role");
  });

  it("rejects anonymous and non-admin requests without creating a store", async () => {
    const anonymousStore = vi.fn(() => createFakeStore());
    const anonymous = await handleListAiPromptsRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: undefined,
      createStore: anonymousStore,
      trustedDeviceSecret: "trusted-device",
    });
    const nonAdminStore = vi.fn(() => createFakeStore());
    const nonAdmin = await handleListAiPromptsRequest({
      adminAuth: createRouteAuth({ user: nonAdminUser }),
      authorizationHeader: "Bearer admin-token",
      createStore: nonAdminStore,
      trustedDeviceSecret: "trusted-device",
    });

    expect(anonymous.status).toBe(401);
    expect(nonAdmin.status).toBe(403);
    expect(anonymousStore).not.toHaveBeenCalled();
    expect(nonAdminStore).not.toHaveBeenCalled();
  });

  it("returns one prompt with active body, variables, and version history", async () => {
    const response = await handleGetAiPromptRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore(),
      promptKey: "in_home.placement.back_wall",
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      data: {
        prompt: {
          active_version: {
            body: "Place a sofa {{sofa_width}}m wide in a {{room_width}}m room.",
            version_number: 2,
          },
          versions: [
            {
              body: "Place a sofa {{sofa_width}}m wide in a {{room_width}}m room.",
              version_number: 2,
            },
            {
              body: "Default placement prompt using {{sofa_width}} and {{room_width}}.",
              is_seeded_default: true,
              version_number: 1,
            },
          ],
        },
      },
      meta: {},
    });
    expect(
      ((body.data as Record<string, unknown>).prompt as AdminAiPromptDetail)
        .variables,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "room_width",
          required: true,
        }),
      ]),
    );
  });

  it("returns 404 for unknown prompt keys", async () => {
    const response = await handleGetAiPromptRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () =>
        createFakeStore({
          getPrompt: vi.fn(async () => null),
        }),
      promptKey: "missing.prompt",
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(404);
    expect(body).toMatchObject({
      error: {
        code: "AI_PROMPT_NOT_FOUND",
      },
    });
  });

  it("validates prompt variables before saving", async () => {
    const response = await handleValidateAiPromptRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore(),
      promptKey: "in_home.placement.back_wall",
      request: jsonRequest({
        body: "Place sofa {{room_width}} {{unknown_value}}.",
      }),
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      data: {
        validation: {
          errors: [
            {
              code: "unknown_variable",
              variableName: "unknown_value",
            },
            {
              code: "missing_required_variable",
              variableName: "sofa_width",
            },
          ],
          ok: false,
          variables_used: ["room_width", "unknown_value"],
        },
      },
      meta: {},
    });
  });

  it("previews prompt text with example values", async () => {
    const response = await handlePreviewAiPromptRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore(),
      promptKey: "in_home.placement.back_wall",
      request: jsonRequest({
        body: "{{feedback_block}} Place a {{sofa_width}}m sofa in a {{room_width}}m room.",
      }),
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      data: {
        preview: {
          ok: true,
          rendered: "Keep the sofa centered. Place a 2.8m sofa in a 4.2m room.",
          variables_used: ["feedback_block", "sofa_width", "room_width"],
        },
      },
      meta: {},
    });
  });

  it("blocks creating a new version when validation fails", async () => {
    const createPromptVersion = vi.fn(async () => promptDetail);
    const response = await handleCreateAiPromptVersionRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore({ createPromptVersion }),
      promptKey: "in_home.placement.back_wall",
      request: jsonRequest({
        body: "Missing required sofa width {{room_width}}.",
      }),
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(422);
    expect(createPromptVersion).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      error: {
        code: "VALIDATION_FAILED",
        details: {
          errors: [
            {
              code: "missing_required_variable",
              variableName: "sofa_width",
            },
          ],
        },
      },
    });
  });

  it("creates and activates a new immutable version for valid prompts", async () => {
    const createPromptVersion = vi.fn(async () => promptDetail);
    const response = await handleCreateAiPromptVersionRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore({ createPromptVersion }),
      promptKey: "in_home.placement.back_wall",
      request: jsonRequest({
        body: "Place {{sofa_width}} into {{room_width}}.",
        change_note: "Shorter wording.",
      }),
      trustedDeviceSecret: "trusted-device",
    });
    const body = await readJson(response);

    expect(response.status).toBe(201);
    expect(createPromptVersion).toHaveBeenCalledWith(
      "in_home.placement.back_wall",
      {
        body: "Place {{sofa_width}} into {{room_width}}.",
        change_note: "Shorter wording.",
        created_by_admin_user_id: adminUser.id,
        variables_used: ["sofa_width", "room_width"],
      },
    );
    expect(body).toMatchObject({
      data: {
        prompt: {
          active_version: {
            version_number: 2,
          },
        },
      },
      meta: {},
    });
  });

  it("activates an existing prompt version without creating a copy", async () => {
    const activatePromptVersion = vi.fn(async () => promptDetail);
    const response = await handleActivateAiPromptVersionRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore({ activatePromptVersion }),
      promptKey: "in_home.placement.back_wall",
      trustedDeviceSecret: "trusted-device",
      versionId: "00000000-0000-4000-8000-000000000603",
    });
    const body = await readJson(response);

    expect(response.status).toBe(200);
    expect(activatePromptVersion).toHaveBeenCalledWith(
      "in_home.placement.back_wall",
      "00000000-0000-4000-8000-000000000603",
    );
    expect(body).toMatchObject({
      data: {
        prompt: {
          active_version: {
            version_number: 2,
          },
        },
      },
      meta: {},
    });
  });

  it("resets a prompt by activating the existing seeded default version", async () => {
    const resetPrompt = vi.fn(async () => promptDetail);
    const response = await handleResetAiPromptRequest({
      adminAuth: createRouteAuth({}),
      authorizationHeader: "Bearer admin-token",
      createStore: () => createFakeStore({ resetPrompt }),
      promptKey: "in_home.placement.back_wall",
      trustedDeviceSecret: "trusted-device",
    });

    expect(response.status).toBe(200);
    expect(resetPrompt).toHaveBeenCalledWith("in_home.placement.back_wall");
  });
});
