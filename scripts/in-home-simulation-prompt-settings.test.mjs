import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

import {
  buildVisionValidationPrompt
} from "../supabase/functions/in-home-simulation-worker/lib/providers/openai-vision.ts";
import {
  buildCleaningPrompt
} from "../supabase/functions/in-home-simulation-worker/lib/providers/openai-cleaning.ts";
import {
  buildCornersPrompt
} from "../supabase/functions/in-home-simulation-worker/lib/providers/openai-corners.ts";
import {
  buildPlacementPrompt
} from "../supabase/functions/in-home-simulation-worker/lib/providers/openai-placement.ts";
import {
  buildMeasurementPrompt
} from "../supabase/functions/in-home-simulation-worker/lib/providers/openai-placement-measurement.ts";

const migrationPath =
  "supabase/migrations/20260522000100_admin_ai_prompt_settings.sql";
const workerPath = "supabase/functions/in-home-simulation-worker/index.ts";
const providersPath =
  "supabase/functions/in-home-simulation-worker/lib/providers.ts";

describe("PLAN-0105 in-home simulation managed prompts", () => {
  it("renders managed validation, cleaning, corners, placement, and measurement prompts", () => {
    expect(
      buildVisionValidationPrompt(
        "Return {{json_contract}} and no prose."
      )
    ).toBe(
      'Return {"ok": boolean, "confidence": number, "failure_reason": string} and no prose.'
    );

    expect(buildCleaningPrompt("Clean the room only.")).toBe(
      "Clean the room only."
    );

    expect(
      buildCornersPrompt({
        managedPromptBody: "Mode {{scene_mode_label}} needs {{expected_dot_count}} dots.",
        mode: "corner"
      })
    ).toBe("Mode inner room corner needs 6 dots.");

    expect(
      buildPlacementPrompt({
        managedPromptBody:
          "{{feedback_block}}Width {{sofa_width}}/{{room_width}} {{unit}} -> {{sofa_to_room_width_percent}}%. {{placement_intent}}",
        mode: "back_wall",
        suppliedDimensions: {
          wall_width: 4,
          wall_height: 2.5,
          sofa_width: 2,
          sofa_height: 1
        },
        feedback: "PREVIOUS ATTEMPT FEEDBACK",
        position: "left"
      })
    ).toContain("Width 2/4 m -> 50.0%.");

    expect(
      buildMeasurementPrompt("Return {{json_contract}} only.")
    ).toBe(
      'Return {"sofa_width_pct": number, "sofa_height_pct": number, "position": "left"|"center"|"right"} only.'
    );
  });

  it("freezes active prompt refs when in-home checkpoints are enqueued", async () => {
    const sql = await readFile(migrationPath, "utf8");

    expect(sql).toContain("alter table public.in_home_simulation_checkpoints");
    expect(sql).toContain("in_home_simulation_prompt_key_for_checkpoint");
    expect(sql).toContain("in_home_simulation_resolve_checkpoint_prompt");
    expect(sql).toContain("prompt_definition_id = coalesce(");
    expect(sql).toContain("prompt_version_id = coalesce(");
    expect(sql).toContain("active_version_id");
    expect(sql).toContain("p_checkpoint_id uuid");
    expect(sql).toContain("p_prompt_key text");
    expect(sql).toContain("'prompt_body', target_version.body");
  });

  it("resolves checkpoint prompt bodies before provider-backed worker steps", async () => {
    const source = await readFile(workerPath, "utf8");

    expect(source).toContain("type ResolvedInHomePrompt");
    expect(source).toContain("resolveInHomeCheckpointPrompt");
    expect(source).toContain('"in_home_simulation_resolve_checkpoint_prompt"');

    for (const promptKey of [
      "in_home.room_validation",
      "in_home.room_cleaning",
      "in_home.corners.back_wall",
      "in_home.corners.corner",
      "in_home.placement.back_wall",
      "in_home.placement.corner",
      "in_home.placement_measurement"
    ]) {
      expect(source).toContain(promptKey);
    }

    expect(source).toContain("validationPromptBody");
    expect(source).toContain("cleaningPromptBody");
    expect(source).toContain("cornersBackWallPromptBody");
    expect(source).toContain("cornersCornerPromptBody");
    expect(source).toContain("placementBackWallPromptBody");
    expect(source).toContain("placementCornerPromptBody");
    expect(source).toContain("measurementPromptBody");
  });

  it("passes managed prompt bodies through live provider selection", async () => {
    const source = await readFile(providersPath, "utf8");

    expect(source).toContain("type Stage1PromptBodies");
    expect(source).toContain("type Stage2PromptBodies");
    expect(source).toContain("validationPromptBody");
    expect(source).toContain("cleaningPromptBody");
    expect(source).toContain("cornersBackWallPromptBody");
    expect(source).toContain("placementBackWallPromptBody");
    expect(source).toContain("measurementPromptBody");
  });

  it("copies the placement generation prompt refs onto generated outputs", async () => {
    const source = await readFile(workerPath, "utf8");

    expect(source).toContain("fetchPlacementGenerationPromptRefs");
    expect(source).toContain("persistSimulationGeneratedOutputPromptRefs");
    expect(source).toContain("simulation_generated_outputs");
    expect(source).toContain("prompt_definition_id");
    expect(source).toContain("prompt_version_id");
  });
});
