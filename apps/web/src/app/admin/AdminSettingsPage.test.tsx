/*
RU: Этот файл проверяет экран настроек администратора.
RU: Пользователь видит страницу Reglages с prompt IA и списком переменных.
RU: Пользователь может менять prompt, проверять его, смотреть пример и сохранять.
FR: Ce fichier verifie l'ecran des reglages administrateur.
FR: L'utilisateur voit la page Reglages avec le prompt IA et la liste des variables.
FR: L'utilisateur peut modifier le prompt, le verifier, voir un exemple et enregistrer.
*/

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminSettingsPage, {
  type AdminPromptDetail,
  type AdminPromptListItem,
  type AdminSettingsPageDependencies,
} from "./AdminSettingsPage";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
});

// RU: Эти данные похожи на ответ сервера с активным prompt и скрытой историей.
// FR: Ces donnees ressemblent a la reponse du serveur avec le prompt actif et l'historique cache.
const promptDetail: AdminPromptDetail = {
  active_version: {
    activated_at: "2026-05-22T08:00:00.000Z",
    archived_at: null,
    body: "Place a sofa {{sofa_width}}m wide in a {{room_width}}m room.",
    body_checksum: "checksum-v2",
    change_note: "Tighten sizing.",
    created_at: "2026-05-22T08:00:00.000Z",
    created_by_admin_user_id: "00000000-0000-4000-8000-000000000501",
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
      created_by_admin_user_id: "00000000-0000-4000-8000-000000000501",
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

// RU: Этот пункт нужен для списка prompt в левой колонке.
// FR: Cet element sert a la liste des prompts dans la colonne de gauche.
const promptListItem: AdminPromptListItem = {
  active_version: promptDetail.active_version,
  admin_description: promptDetail.admin_description,
  admin_label: promptDetail.admin_label,
  is_advanced: promptDetail.is_advanced,
  output_contract: promptDetail.output_contract,
  prompt_key: promptDetail.prompt_key,
  provider_role: promptDetail.provider_role,
  workflow: promptDetail.workflow,
};

// RU: Этот второй пункт помогает проверить группировку prompt по типу работы.
// FR: Ce deuxieme element aide a verifier le classement des prompts par type de travail.
const fabricPromptListItem: AdminPromptListItem = {
  active_version: null,
  admin_description: "Base material-transfer prompt.",
  admin_label: "Fabric render initial",
  is_advanced: false,
  output_contract: "Return one generated image only.",
  prompt_key: "fabric_render.initial",
  provider_role: "gemini_image_generation",
  workflow: "fabric_render",
};

function createDependencies(
  overrides: Partial<AdminSettingsPageDependencies> = {},
): AdminSettingsPageDependencies {
  return {
    clearTrustedDevice: vi.fn(async () => {}),
    getAccessToken: vi.fn(async () => "admin-token"),
    getAiPrompt: vi.fn(async () => promptDetail),
    listAiPrompts: vi.fn(async () => [promptListItem]),
    previewAiPrompt: vi.fn(async () => ({
      errors: [],
      ok: true,
      rendered: "Place a 2.8m sofa in a 4.2m room.",
      variables_used: ["sofa_width", "room_width"],
    })),
    redirect: vi.fn(),
    refreshAccessToken: vi.fn(async () => null),
    resetAiPrompt: vi.fn(async () => promptDetail),
    saveAiPrompt: vi.fn(async () => promptDetail),
    signOut: vi.fn(async () => {}),
    validateAiPrompt: vi.fn(async () => ({
      errors: [],
      ok: true,
      variables_used: ["sofa_width", "room_width"],
    })),
    verifyAdminSession: vi.fn(async () => ({
      ok: true,
      status: 200,
    })),
    ...overrides,
  };
}

describe("Admin settings page", () => {
  it("redirects anonymous visitors without loading prompt settings", async () => {
    const dependencies = createDependencies({
      getAccessToken: vi.fn(async () => null),
    });

    render(<AdminSettingsPage dependencies={dependencies} />);

    await waitFor(() => {
      expect(dependencies.redirect).toHaveBeenCalledWith("/admin/login");
    });
    expect(dependencies.listAiPrompts).not.toHaveBeenCalled();
  });

  it("loads AI prompt settings with body and variables without showing prompt versions", async () => {
    const dependencies = createDependencies();

    render(<AdminSettingsPage dependencies={dependencies} />);

    await screen.findByRole("heading", {
      name: "Réglages",
    });
    await screen.findByText("In-home placement: back wall");

    expect(dependencies.listAiPrompts).toHaveBeenCalledWith("admin-token");
    await waitFor(() => {
      expect(dependencies.getAiPrompt).toHaveBeenCalledWith(
        "admin-token",
        "in_home.placement.back_wall",
      );
    });
    expect(screen.getByLabelText("Prompt")).toHaveValue(
      "Place a sofa {{sofa_width}}m wide in a {{room_width}}m room.",
    );
    expect(screen.getByText("{{room_width}}")).toBeInTheDocument();
    expect(screen.queryByText("Version active")).not.toBeInTheDocument();
    expect(screen.queryByText("Historique")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Version 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Version 2" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rendre active" })).toBeNull();
    expect(
      screen.queryByText(
        "Default placement prompt using {{sofa_width}} and {{room_width}}.",
      ),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Tighten sizing.")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("service_role");
    expect(document.body.textContent).not.toContain("object_path");
  });

  it("groups prompt navigation by workflow and refreshes the selected prompt", async () => {
    const getAiPrompt = vi.fn(async () => promptDetail);
    const dependencies = createDependencies({
      getAiPrompt,
      listAiPrompts: vi.fn(async () => [promptListItem, fabricPromptListItem]),
    });

    render(<AdminSettingsPage dependencies={dependencies} />);

    expect(
      await screen.findByRole("heading", { name: "In-home" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Canapés" }),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(getAiPrompt).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: /In-home placement: back wall/,
      }),
    );

    await waitFor(() => {
      expect(getAiPrompt).toHaveBeenCalledTimes(2);
    });
    expect(getAiPrompt).toHaveBeenLastCalledWith(
      "admin-token",
      "in_home.placement.back_wall",
    );
  });

  it("validates and previews the edited prompt", async () => {
    const dependencies = createDependencies({
      validateAiPrompt: vi.fn(async () => ({
        errors: [
          {
            code: "unknown_variable",
            message: "Unknown prompt variable: width",
            variableName: "width",
          },
        ],
        ok: false,
        variables_used: ["width"],
      })),
    });

    render(<AdminSettingsPage dependencies={dependencies} />);

    const promptInput = await screen.findByLabelText("Prompt");
    fireEvent.change(promptInput, {
      target: {
        value: "Place {{width}}.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));

    expect(
      await screen.findByText("Cette variable n'est pas autorisée. (width)"),
    ).toBeInTheDocument();
    expect(dependencies.validateAiPrompt).toHaveBeenCalledWith(
      "admin-token",
      "in_home.placement.back_wall",
      "Place {{width}}.",
    );

    fireEvent.change(promptInput, {
      target: {
        value: "Place {{sofa_width}} into {{room_width}}.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Prévisualiser" }));

    expect(
      await screen.findByText("Place a 2.8m sofa in a 4.2m room."),
    ).toBeInTheDocument();
  });

  it("saves a new prompt version and resets by activating the seeded default", async () => {
    const dependencies = createDependencies();

    render(<AdminSettingsPage dependencies={dependencies} />);

    const promptInput = await screen.findByLabelText("Prompt");
    fireEvent.change(promptInput, {
      target: {
        value: "Place {{sofa_width}} into {{room_width}}.",
      },
    });
    fireEvent.change(screen.getByLabelText("Note de changement"), {
      target: {
        value: "Shorter wording.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => {
      expect(dependencies.saveAiPrompt).toHaveBeenCalledWith(
        "admin-token",
        "in_home.placement.back_wall",
        {
          body: "Place {{sofa_width}} into {{room_width}}.",
          change_note: "Shorter wording.",
        },
      );
    });
    expect(
      await screen.findByText("Prompt enregistré."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Réinitialiser" }));

    await waitFor(() => {
      expect(dependencies.resetAiPrompt).toHaveBeenCalledWith(
        "admin-token",
        "in_home.placement.back_wall",
      );
    });
  });
});
