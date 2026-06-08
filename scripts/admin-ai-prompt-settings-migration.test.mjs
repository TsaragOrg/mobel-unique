import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH =
  "supabase/migrations/20260522000100_admin_ai_prompt_settings.sql";

describe("PLAN-0105 admin AI prompt settings migration", () => {
  const sql = readFileSync(MIGRATION_PATH, "utf8");

  it("creates service-role-only prompt definition and version tables", () => {
    expect(sql).toContain(
      "create table if not exists public.ai_prompt_definitions",
    );
    expect(sql).toContain(
      "create table if not exists public.ai_prompt_versions",
    );
    expect(sql).toContain("prompt_key text not null");
    expect(sql).toContain("variables jsonb not null default '[]'::jsonb");
    expect(sql).toContain("body_checksum text not null");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on table public.ai_prompt_definitions");
    expect(sql).toContain("revoke all on table public.ai_prompt_versions");
    expect(sql).toContain("to service_role");
    expect(sql).not.toContain("to authenticated");
    expect(sql).not.toContain("to anon");
  });

  it("seeds every managed prompt key", () => {
    for (const promptKey of [
      "fabric_render.initial",
      "fabric_render.refine_wrapper",
      "in_home.room_validation",
      "in_home.room_cleaning",
      "in_home.corners.back_wall",
      "in_home.corners.corner",
      "in_home.placement.back_wall",
      "in_home.placement.corner",
      "in_home.placement_measurement",
    ]) {
      expect(sql).toContain(promptKey);
    }
  });

  it("stores immutable seeded defaults and active/default pointers", () => {
    expect(sql).toContain("is_seeded_default boolean not null default false");
    expect(sql).toContain("is_seeded_default");
    expect(sql).toContain("default_version_id = seeded.version_id");
    expect(sql).toContain("active_version_id = seeded.version_id");
    expect(sql).toContain("1 as version_number");
    expect(sql).toContain("body_checksum");
    expect(sql).toContain("digest(");
  });

  it("creates atomic service-role functions for version activation and reset", () => {
    expect(sql).toContain(
      "create or replace function public.admin_create_ai_prompt_version",
    );
    expect(sql).toContain(
      "create or replace function public.admin_activate_ai_prompt_version",
    );
    expect(sql).toContain(
      "create or replace function public.admin_reset_ai_prompt_version",
    );
    expect(sql).toContain("for update");
    expect(sql).toContain("active_version_id = v_version.id");
    expect(sql).toContain("active_version_id = v_default.id");
    expect(sql).not.toContain("Reset to seeded default prompt.");
    expect(sql).toContain(
      "revoke all on function public.admin_create_ai_prompt_version",
    );
    expect(sql).toContain(
      "grant execute on function public.admin_activate_ai_prompt_version",
    );
    expect(sql).toContain(
      "grant execute on function public.admin_reset_ai_prompt_version",
    );
    expect(sql).toContain("to service_role");
  });

  it("adds prompt version references to generated work tables", () => {
    expect(sql).toContain("alter table public.fabric_render_jobs");
    expect(sql).toContain("alter table public.fabric_render_candidates");
    expect(sql).toContain("alter table public.simulation_generated_outputs");
    expect(sql).toContain("alter table public.in_home_simulation_checkpoints");
    expect(sql).toContain("add column if not exists prompt_definition_id uuid");
    expect(sql).toContain("add column if not exists prompt_version_id uuid");
    expect(sql).toContain("references public.ai_prompt_definitions");
    expect(sql).toContain("references public.ai_prompt_versions");
  });

  it("lets workers resolve frozen prompt bodies and copies prompt refs to candidates", () => {
    expect(sql).toContain(
      "create or replace function public.fabric_render_worker_resolve_prompt",
    );
    expect(sql).toContain("'prompt_body', target_version.body");
    expect(sql).toContain(
      "create or replace function public.fabric_render_candidate_copy_prompt_refs",
    );
    expect(sql).toContain("copy_fabric_render_candidate_prompt_refs");
    expect(sql).toContain("source_job.prompt_version_id");
  });
});
