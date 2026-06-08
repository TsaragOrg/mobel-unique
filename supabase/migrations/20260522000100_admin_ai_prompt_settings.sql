-- PLAN-0105 Admin AI Prompt Settings
--
-- Versioned prompt definitions for administrator-managed AI prompt settings.
-- Prompt bodies are immutable; saving writes a new version, while activating or
-- resetting moves the active pointer to an existing version.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.ai_prompt_definitions (
  id uuid primary key default gen_random_uuid(),
  prompt_key text not null unique,
  workflow text not null,
  admin_label text not null,
  admin_description text not null,
  provider_role text not null,
  output_contract text,
  is_advanced boolean not null default false,
  variables jsonb not null default '[]'::jsonb,
  default_version_id uuid,
  active_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_prompt_definitions_prompt_key_not_blank check (length(btrim(prompt_key)) > 0),
  constraint ai_prompt_definitions_workflow_not_blank check (length(btrim(workflow)) > 0),
  constraint ai_prompt_definitions_admin_label_not_blank check (length(btrim(admin_label)) > 0),
  constraint ai_prompt_definitions_provider_role_not_blank check (length(btrim(provider_role)) > 0),
  constraint ai_prompt_definitions_variables_array check (jsonb_typeof(variables) = 'array')
);

create table if not exists public.ai_prompt_versions (
  id uuid primary key default gen_random_uuid(),
  prompt_definition_id uuid not null references public.ai_prompt_definitions (id) on delete restrict,
  version_number integer not null,
  body text not null,
  body_checksum text not null,
  variables_used jsonb not null default '[]'::jsonb,
  created_by_admin_user_id uuid,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  archived_at timestamptz,
  is_seeded_default boolean not null default false,
  change_note text,
  constraint ai_prompt_versions_definition_version_unique unique (prompt_definition_id, version_number),
  constraint ai_prompt_versions_version_number_positive check (version_number > 0),
  constraint ai_prompt_versions_body_not_blank check (length(btrim(body)) > 0),
  constraint ai_prompt_versions_checksum_not_blank check (length(btrim(body_checksum)) > 0),
  constraint ai_prompt_versions_variables_used_array check (jsonb_typeof(variables_used) = 'array')
);

alter table public.ai_prompt_definitions
  drop constraint if exists ai_prompt_definitions_default_version_fk;

alter table public.ai_prompt_definitions
  add constraint ai_prompt_definitions_default_version_fk
  foreign key (default_version_id)
  references public.ai_prompt_versions (id)
  on delete restrict;

alter table public.ai_prompt_definitions
  drop constraint if exists ai_prompt_definitions_active_version_fk;

alter table public.ai_prompt_definitions
  add constraint ai_prompt_definitions_active_version_fk
  foreign key (active_version_id)
  references public.ai_prompt_versions (id)
  on delete restrict;

create index if not exists ai_prompt_versions_prompt_definition_id_idx
  on public.ai_prompt_versions (prompt_definition_id, created_at desc);

drop trigger if exists set_ai_prompt_definitions_updated_at
  on public.ai_prompt_definitions;

create trigger set_ai_prompt_definitions_updated_at
  before update on public.ai_prompt_definitions
  for each row
  execute function public.set_updated_at();

alter table public.ai_prompt_definitions enable row level security;
alter table public.ai_prompt_versions enable row level security;

revoke all on table public.ai_prompt_definitions from anon, authenticated;
revoke all on table public.ai_prompt_versions from anon, authenticated;

grant all on table public.ai_prompt_definitions to service_role;
grant all on table public.ai_prompt_versions to service_role;

with prompt_seed(prompt_key, workflow, admin_label, admin_description, provider_role, output_contract, is_advanced, variables, body, variables_used) as (
  values
    (
      'fabric_render.initial',
      'fabric_render',
      'Fabric render initial',
      'Base material-transfer prompt for initial sofa image generation.',
      'gemini_image_generation',
      'Return one generated image only.',
      false,
      '[
        {"name":"fabric_role_label","label":"Fabric role label","description":"Text describing input image 1 as the material source.","required":false,"example":"INPUT IMAGE 1 = FABRIC SOURCE ONLY.","fallback":"INPUT IMAGE 1 = FABRIC SOURCE ONLY."},
        {"name":"target_sofa_role_label","label":"Target sofa role label","description":"Text describing input image 2 as the locked target photo.","required":false,"example":"INPUT IMAGE 2 = LOCKED TARGET PHOTO.","fallback":"INPUT IMAGE 2 = LOCKED TARGET PHOTO."},
        {"name":"prompt_note_block","label":"Prompt note block","description":"Optional per-job administrator prompt note.","required":false,"example":"ADDITIONAL IMPORTANT NOTE FROM THIS RUN: Keep seams visible.","fallback":""}
      ]'::jsonb,
      'You are performing a controlled upholstery material transfer on a locked target photo.

{{fabric_role_label}}
Use image 1 only as a flat material reference: color, weave, fiber texture, pattern scale, surface finish, and material feel. Do not copy image 1 shape, folds, seams, shadows, buttons, tufting, room context, or camera angle.

{{target_sofa_role_label}}
Preserve the target sofa geometry, silhouette, camera view, crop, composition, cushion count, seams, folds, wrinkles, arms, legs, room, lighting, shadows, and background exactly.

Generate the same target photo with only the visible upholstery material replaced by the fabric material from image 1. Do not redesign the sofa, change the camera, add objects, add text, or copy physical details from image 1.

{{prompt_note_block}}

Return one generated image only.',
      '["fabric_role_label","target_sofa_role_label","prompt_note_block"]'::jsonb
    ),
    (
      'fabric_render.refine_wrapper',
      'fabric_render',
      'Fabric render refine wrapper',
      'Worker wrapper around the administrator refine instruction.',
      'gemini_image_generation',
      'Return one generated image only.',
      false,
      '[
        {"name":"refine_prompt","label":"Refine prompt","description":"Per-job administrator refine instruction.","required":true,"example":"Reduce wrinkles on the left arm.","fallback":null}
      ]'::jsonb,
      'You are refining one existing generated product sofa output image.
Image 1 is the current output to edit.
Apply only the administrator refine instruction to the current output.
Preserve the same sofa identity, camera view, composition, canvas, and product-photo style unless the instruction explicitly asks for a visible detail change.
Return one generated image only.

Administrator refine instruction:
{{refine_prompt}}',
      '["refine_prompt"]'::jsonb
    ),
    (
      'in_home.room_validation',
      'in_home_simulation',
      'In-home room validation',
      'Vision prompt that validates whether an uploaded room photo is usable.',
      'openai_vision_json',
      '{"ok": boolean, "confidence": number, "failure_reason": string}',
      true,
      '[
        {"name":"json_contract","label":"JSON contract","description":"Strict JSON shape the provider must return.","required":true,"example":"{\"ok\": true, \"confidence\": 0.95, \"failure_reason\": \"\"}","fallback":null}
      ]'::jsonb,
      'You are validating a customer-uploaded room photograph for an indoor furniture visualization service. Decide whether the photograph is a usable interior residential room photo with a visible main wall or room corner and adequate lighting.

Return strict JSON only matching this contract:
{{json_contract}}',
      '["json_contract"]'::jsonb
    ),
    (
      'in_home.room_cleaning',
      'in_home_simulation',
      'In-home room cleaning',
      'Image-edit prompt that removes movable furniture without inventing room features.',
      'openai_image_edit',
      'Return one edited image only.',
      false,
      '[]'::jsonb,
      'You are editing a residential room photograph with two strict rules.

Rule 1: REMOVE all movable items from the photo: sofas, chairs, tables, ottomans, shelving, lamps, beds, mattresses, rugs, plants, screens, decorations, and any other movable items.

Rule 2: DO NOT ADD anything that is not already visible in the input. Do not invent furniture, fixtures, decoration, text, or any architectural element.

Keep the same walls, floor, ceiling, openings, fixtures, lighting, color cast, perspective, and focal length.

Return only the edited photograph, with no captions, watermarks, or annotations.',
      '[]'::jsonb
    ),
    (
      'in_home.corners.back_wall',
      'in_home_simulation',
      'In-home corners: back wall',
      'Image-edit prompt that places exactly four yellow dots on a back-wall room.',
      'openai_image_edit',
      'Return one annotated image with only yellow dots added.',
      true,
      '[
        {"name":"expected_dot_count","label":"Expected dot count","description":"Required number of yellow dots.","required":true,"example":"4","fallback":null},
        {"name":"scene_mode_label","label":"Scene mode label","description":"Readable scene mode label.","required":true,"example":"flat back wall","fallback":null}
      ]'::jsonb,
      'You are looking at a residential room photograph. This photo is a {{scene_mode_label}}.

Place EXACTLY {{expected_dot_count}} small bright yellow dots, one at each architectural corner of the back wall: top-left, top-right, bottom-left, bottom-right.

Place dots on true wall seams where the back wall meets side walls, ceiling, and floor. Do not place dots on photo frame edges unless the wall truly reaches the frame edge. Do not use doors, windows, sockets, radiators, vents, or fixtures as wall corners.

Do not draw lines, arrows, shapes, numbers, labels, text, or any markings except the yellow dots. Keep the photograph unchanged except for the dots.

Return only the annotated image.',
      '["expected_dot_count","scene_mode_label"]'::jsonb
    ),
    (
      'in_home.corners.corner',
      'in_home_simulation',
      'In-home corners: room corner',
      'Image-edit prompt that places exactly six yellow dots on a corner room.',
      'openai_image_edit',
      'Return one annotated image with only yellow dots added.',
      true,
      '[
        {"name":"expected_dot_count","label":"Expected dot count","description":"Required number of yellow dots.","required":true,"example":"6","fallback":null},
        {"name":"scene_mode_label","label":"Scene mode label","description":"Readable scene mode label.","required":true,"example":"inner room corner","fallback":null}
      ]'::jsonb,
      'You are looking at a residential room photograph. This photo is an {{scene_mode_label}}.

Place EXACTLY {{expected_dot_count}} small bright yellow dots: two on the inner vertical edge where the two walls meet, two on the left wall edge at floor and ceiling, and two on the right wall edge at floor and ceiling.

The top inner-edge dot and bottom inner-edge dot must align vertically. The three bottom dots must sit at floor level. The three top dots must sit at ceiling level.

Do not draw lines, arrows, shapes, numbers, labels, text, or any markings except the yellow dots. Keep the photograph unchanged except for the dots.

Return only the annotated image.',
      '["expected_dot_count","scene_mode_label"]'::jsonb
    ),
    (
      'in_home.placement.back_wall',
      'in_home_simulation',
      'In-home placement: back wall',
      'Image-edit prompt that places a sofa against a back wall at supplied dimensions.',
      'openai_image_edit',
      'Return one final photorealistic image.',
      false,
      '[
        {"name":"feedback_block","label":"Feedback block","description":"Worker-generated corrective feedback from a previous attempt.","required":false,"example":"PREVIOUS ATTEMPT FEEDBACK: enlarge the sofa width.","fallback":""},
        {"name":"room_width","label":"Room width","description":"Back wall width.","required":true,"example":"4.2","fallback":null},
        {"name":"room_height","label":"Room height","description":"Room height.","required":true,"example":"2.6","fallback":null},
        {"name":"room_depth","label":"Room depth","description":"Room depth or unspecified.","required":true,"example":"unspecified","fallback":"unspecified"},
        {"name":"sofa_width","label":"Sofa width","description":"Sofa real width.","required":true,"example":"2.8","fallback":null},
        {"name":"sofa_height","label":"Sofa height","description":"Sofa real height.","required":true,"example":"0.9","fallback":null},
        {"name":"sofa_to_room_width_percent","label":"Sofa to room width percent","description":"Sofa width as a percent of room width.","required":true,"example":"66.7","fallback":null},
        {"name":"sofa_to_room_height_percent","label":"Sofa to room height percent","description":"Sofa height as a percent of room height.","required":true,"example":"34.6","fallback":null},
        {"name":"placement_intent","label":"Placement intent","description":"Worker-generated placement intent.","required":true,"example":"Place the sofa centered against the back wall.","fallback":null},
        {"name":"unit","label":"Unit","description":"Measurement unit.","required":true,"example":"m","fallback":"m"}
      ]'::jsonb,
      'You are creating a photorealistic interior image edit from two reference images.

{{feedback_block}}
INPUT IMAGE 1 = ROOM BASE PHOTO. Preserve the same camera, perspective, crop, room architecture, floor, walls, ceiling, lighting, visible objects, and shadows except where the sofa naturally occludes the scene.

INPUT IMAGE 2 = SOFA REFERENCE. Use this image only as the sofa to insert into the room. Preserve sofa design, proportions, upholstery, color, legs, arms, cushions, backrest, seams, softness, and material feel.

Room width: {{room_width}} {{unit}}. Room height: {{room_height}} {{unit}}. Room depth: {{room_depth}} {{unit}}.
Sofa width: EXACTLY {{sofa_width}} {{unit}} ({{sofa_to_room_width_percent}}% of the room width). Sofa height: EXACTLY {{sofa_height}} {{unit}} ({{sofa_to_room_height_percent}}% of the room height).

PLACEMENT INTENT: {{placement_intent}}

Doors, windows, AC units, sockets, switches, vents, radiators, and wall features must not shrink, shift, tilt, or resize the sofa. If the sofa overlaps them, render the sofa in front of them at full requested size.

Do not redesign the room. Do not change the sofa design. Do not add text, labels, logos, watermarks, extra furniture, or decorations.

Generate one final photorealistic image.',
      '["feedback_block","room_width","room_height","room_depth","sofa_width","sofa_height","sofa_to_room_width_percent","sofa_to_room_height_percent","placement_intent","unit"]'::jsonb
    ),
    (
      'in_home.placement.corner',
      'in_home_simulation',
      'In-home placement: corner',
      'Image-edit prompt that places an L-shaped sofa in a room corner.',
      'openai_image_edit',
      'Return one final photorealistic image.',
      false,
      '[
        {"name":"feedback_block","label":"Feedback block","description":"Worker-generated corrective feedback from a previous attempt.","required":false,"example":"","fallback":""},
        {"name":"wall_left","label":"Left wall length","description":"Left wall length.","required":true,"example":"3.2","fallback":null},
        {"name":"wall_right","label":"Right wall length","description":"Right wall length.","required":true,"example":"3.8","fallback":null},
        {"name":"wall_height","label":"Wall height","description":"Wall height.","required":true,"example":"2.6","fallback":null},
        {"name":"room_depth","label":"Room depth","description":"Room depth or unspecified.","required":true,"example":"unspecified","fallback":"unspecified"},
        {"name":"sofa_left","label":"Sofa left length","description":"Sofa length along left wall.","required":true,"example":"2.4","fallback":null},
        {"name":"sofa_right","label":"Sofa right length","description":"Sofa length along right wall.","required":true,"example":"2.8","fallback":null},
        {"name":"sofa_height","label":"Sofa height","description":"Sofa real height.","required":true,"example":"0.9","fallback":null},
        {"name":"sofa_to_left_percent","label":"Sofa to left wall percent","description":"Sofa left side as a percent of left wall.","required":true,"example":"75.0","fallback":null},
        {"name":"sofa_to_right_percent","label":"Sofa to right wall percent","description":"Sofa right side as a percent of right wall.","required":true,"example":"73.7","fallback":null},
        {"name":"unit","label":"Unit","description":"Measurement unit.","required":true,"example":"m","fallback":"m"}
      ]'::jsonb,
      'You are creating a photorealistic interior image edit from two reference images.

{{feedback_block}}
INPUT IMAGE 1 = ROOM BASE PHOTO. Preserve the room camera, perspective, crop, architecture, floor, walls, ceiling, lighting, objects, and shadows except where the sofa naturally occludes the scene.

INPUT IMAGE 2 = SOFA REFERENCE. Use this image only as the L-shaped sofa to insert into the room.

Left wall length: {{wall_left}} {{unit}}. Right wall length: {{wall_right}} {{unit}}. Wall height: {{wall_height}} {{unit}}. Room depth: {{room_depth}} {{unit}}.
Sofa left side: EXACTLY {{sofa_left}} {{unit}} ({{sofa_to_left_percent}}% of left wall). Sofa right side: EXACTLY {{sofa_right}} {{unit}} ({{sofa_to_right_percent}}% of right wall). Sofa height: EXACTLY {{sofa_height}} {{unit}}.

Place the L-shaped sofa inside the inner architectural corner. The left side runs flush against the left wall. The right side runs flush against the right wall. Doors and wall features must not shrink or shift the sofa.

Do not redesign the room. Do not change the sofa design. Do not add text, labels, logos, watermarks, extra furniture, or decorations.

Generate one final photorealistic image.',
      '["feedback_block","wall_left","wall_right","wall_height","room_depth","sofa_left","sofa_right","sofa_height","sofa_to_left_percent","sofa_to_right_percent","unit"]'::jsonb
    ),
    (
      'in_home.placement_measurement',
      'in_home_simulation',
      'In-home placement measurement',
      'Vision prompt that measures generated back-wall sofa placement.',
      'openai_vision_json',
      '{"sofa_width_pct": number, "sofa_height_pct": number, "position": "left"|"center"|"right"}',
      true,
      '[
        {"name":"json_contract","label":"JSON contract","description":"Strict JSON shape the provider must return.","required":true,"example":"{\"sofa_width_pct\": 66.7, \"sofa_height_pct\": 34.6, \"position\": \"center\"}","fallback":null}
      ]'::jsonb,
      'Measure the sofa placement in the attached generated room image.

Estimate sofa_width_pct as visible sofa width divided by visible back-wall width times 100. Estimate sofa_height_pct as visible sofa height divided by visible room height times 100. Estimate position as left, center, or right based on the sofa center on the back wall.

Return strict JSON only matching this contract:
{{json_contract}}',
      '["json_contract"]'::jsonb
    )
),
upserted_definitions as (
  insert into public.ai_prompt_definitions (
    prompt_key,
    workflow,
    admin_label,
    admin_description,
    provider_role,
    output_contract,
    is_advanced,
    variables
  )
  select
    prompt_key,
    workflow,
    admin_label,
    admin_description,
    provider_role,
    output_contract,
    is_advanced,
    variables
  from prompt_seed
  on conflict (prompt_key) do update
  set
    workflow = excluded.workflow,
    admin_label = excluded.admin_label,
    admin_description = excluded.admin_description,
    provider_role = excluded.provider_role,
    output_contract = excluded.output_contract,
    is_advanced = excluded.is_advanced,
    variables = excluded.variables,
    updated_at = now()
  returning id, prompt_key
),
seeded as (
  insert into public.ai_prompt_versions (
    prompt_definition_id,
    version_number,
    body,
    body_checksum,
    variables_used,
    activated_at,
    is_seeded_default,
    change_note
  )
  select
    definition.id,
    1 as version_number,
    seed.body,
    encode(extensions.digest(seed.body, 'sha256'), 'hex') as body_checksum,
    seed.variables_used,
    now(),
    true,
    'Seeded by PLAN-0105 admin AI prompt settings migration.'
  from prompt_seed as seed
  join upserted_definitions as definition
    on definition.prompt_key = seed.prompt_key
  on conflict (prompt_definition_id, version_number) do update
  set
    body = excluded.body,
    body_checksum = excluded.body_checksum,
    variables_used = excluded.variables_used,
    activated_at = coalesce(public.ai_prompt_versions.activated_at, excluded.activated_at),
    is_seeded_default = true,
    change_note = excluded.change_note
  returning prompt_definition_id, id as version_id
)
update public.ai_prompt_definitions as definition
set
  default_version_id = seeded.version_id,
  active_version_id = seeded.version_id,
  updated_at = now()
from seeded
where definition.id = seeded.prompt_definition_id
  and (
    definition.default_version_id is distinct from seeded.version_id
    or definition.active_version_id is null
  );

with first_seeded_versions as (
  select distinct on (prompt_definition_id)
    prompt_definition_id,
    id as version_id
  from public.ai_prompt_versions
  where version_number = 1
    and is_seeded_default = true
  order by prompt_definition_id, created_at asc
)
update public.ai_prompt_definitions as definition
set
  default_version_id = coalesce(definition.default_version_id, first_seeded_versions.version_id),
  active_version_id = coalesce(definition.active_version_id, first_seeded_versions.version_id),
  updated_at = now()
from first_seeded_versions
where definition.id = first_seeded_versions.prompt_definition_id
  and (
    definition.default_version_id is null
    or definition.active_version_id is null
  );

create or replace function public.admin_create_ai_prompt_version(
  p_prompt_key text,
  p_body text,
  p_body_checksum text,
  p_variables_used jsonb,
  p_created_by_admin_user_id uuid default null,
  p_change_note text default null
)
returns public.ai_prompt_versions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_definition public.ai_prompt_definitions%rowtype;
  v_version public.ai_prompt_versions%rowtype;
  v_version_number integer;
begin
  select *
  into v_definition
  from public.ai_prompt_definitions
  where prompt_key = p_prompt_key
  for update;

  if not found then
    raise exception 'AI_PROMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select coalesce(max(version_number), 0) + 1
  into v_version_number
  from public.ai_prompt_versions
  where prompt_definition_id = v_definition.id;

  insert into public.ai_prompt_versions (
    prompt_definition_id,
    version_number,
    body,
    body_checksum,
    variables_used,
    created_by_admin_user_id,
    activated_at,
    is_seeded_default,
    change_note
  )
  values (
    v_definition.id,
    v_version_number,
    p_body,
    p_body_checksum,
    p_variables_used,
    p_created_by_admin_user_id,
    now(),
    false,
    nullif(btrim(p_change_note), '')
  )
  returning * into v_version;

  update public.ai_prompt_definitions
  set
    active_version_id = v_version.id,
    updated_at = now()
  where id = v_definition.id;

  return v_version;
end;
$$;

revoke all on function public.admin_create_ai_prompt_version(text, text, text, jsonb, uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_create_ai_prompt_version(text, text, text, jsonb, uuid, text)
  to service_role;

create or replace function public.admin_activate_ai_prompt_version(
  p_prompt_key text,
  p_version_id uuid
)
returns public.ai_prompt_versions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_definition public.ai_prompt_definitions%rowtype;
  v_version public.ai_prompt_versions%rowtype;
begin
  select *
  into v_definition
  from public.ai_prompt_definitions
  where prompt_key = p_prompt_key
  for update;

  if not found then
    raise exception 'AI_PROMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select *
  into v_version
  from public.ai_prompt_versions
  where id = p_version_id
    and prompt_definition_id = v_definition.id;

  if not found then
    raise exception 'AI_PROMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.ai_prompt_definitions
  set
    active_version_id = v_version.id,
    updated_at = now()
  where id = v_definition.id;

  return v_version;
end;
$$;

revoke all on function public.admin_activate_ai_prompt_version(text, uuid)
  from public, anon, authenticated;
grant execute on function public.admin_activate_ai_prompt_version(text, uuid)
  to service_role;

create or replace function public.admin_reset_ai_prompt_version(
  p_prompt_key text
)
returns public.ai_prompt_versions
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_default public.ai_prompt_versions%rowtype;
  v_definition public.ai_prompt_definitions%rowtype;
begin
  select *
  into v_definition
  from public.ai_prompt_definitions
  where prompt_key = p_prompt_key
  for update;

  if not found then
    raise exception 'AI_PROMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  select *
  into v_default
  from public.ai_prompt_versions
  where id = v_definition.default_version_id;

  if not found then
    raise exception 'AI_PROMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.ai_prompt_definitions
  set
    active_version_id = v_default.id,
    updated_at = now()
  where id = v_definition.id;

  return v_default;
end;
$$;

drop function if exists public.admin_reset_ai_prompt_version(text, uuid);

revoke all on function public.admin_reset_ai_prompt_version(text)
  from public, anon, authenticated;
grant execute on function public.admin_reset_ai_prompt_version(text)
  to service_role;

alter table public.fabric_render_jobs
  add column if not exists prompt_definition_id uuid references public.ai_prompt_definitions (id) on delete restrict,
  add column if not exists prompt_version_id uuid references public.ai_prompt_versions (id) on delete restrict;

alter table public.fabric_render_candidates
  add column if not exists prompt_definition_id uuid references public.ai_prompt_definitions (id) on delete restrict,
  add column if not exists prompt_version_id uuid references public.ai_prompt_versions (id) on delete restrict;

alter table public.simulation_generated_outputs
  add column if not exists prompt_definition_id uuid references public.ai_prompt_definitions (id) on delete restrict,
  add column if not exists prompt_version_id uuid references public.ai_prompt_versions (id) on delete restrict;

alter table public.in_home_simulation_checkpoints
  add column if not exists prompt_definition_id uuid references public.ai_prompt_definitions (id) on delete restrict,
  add column if not exists prompt_version_id uuid references public.ai_prompt_versions (id) on delete restrict;

create index if not exists fabric_render_jobs_prompt_version_id_idx
  on public.fabric_render_jobs (prompt_version_id);

create index if not exists fabric_render_candidates_prompt_version_id_idx
  on public.fabric_render_candidates (prompt_version_id);

create index if not exists simulation_generated_outputs_prompt_version_id_idx
  on public.simulation_generated_outputs (prompt_version_id);

create index if not exists in_home_simulation_checkpoints_prompt_version_id_idx
  on public.in_home_simulation_checkpoints (prompt_version_id);

create or replace function public.in_home_simulation_prompt_key_for_checkpoint(
  p_checkpoint_key public.simulation_checkpoint_key,
  p_room_geometry_mode public.room_geometry_mode
)
returns text
language sql
stable
as $$
  select case
    when p_checkpoint_key = 'room_validation' then 'in_home.room_validation'
    when p_checkpoint_key = 'room_cleaning' then 'in_home.room_cleaning'
    when p_checkpoint_key = 'room_corners'
      and p_room_geometry_mode = 'corner' then 'in_home.corners.corner'
    when p_checkpoint_key = 'room_corners'
      then 'in_home.corners.back_wall'
    when p_checkpoint_key = 'placement_generation'
      and p_room_geometry_mode = 'corner' then 'in_home.placement.corner'
    when p_checkpoint_key = 'placement_generation'
      then 'in_home.placement.back_wall'
    when p_checkpoint_key = 'placement_measurement'
      then 'in_home.placement_measurement'
    else null
  end;
$$;

revoke all on function public.in_home_simulation_prompt_key_for_checkpoint(
  public.simulation_checkpoint_key,
  public.room_geometry_mode
) from public, anon, authenticated;
grant execute on function public.in_home_simulation_prompt_key_for_checkpoint(
  public.simulation_checkpoint_key,
  public.room_geometry_mode
) to service_role;

create or replace function public.in_home_simulation_resolve_checkpoint_prompt(
  p_checkpoint_id uuid,
  p_prompt_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_checkpoint public.in_home_simulation_checkpoints%rowtype;
  target_definition public.ai_prompt_definitions%rowtype;
  target_version public.ai_prompt_versions%rowtype;
begin
  if p_checkpoint_id is null then
    raise exception 'p_checkpoint_id is required';
  end if;

  if p_prompt_key is null or length(btrim(p_prompt_key)) = 0 then
    raise exception 'p_prompt_key is required';
  end if;

  select *
  into target_checkpoint
  from public.in_home_simulation_checkpoints
  where id = p_checkpoint_id
  for update;

  if target_checkpoint.id is null then
    raise exception 'in_home_simulation_checkpoints row not found for id %', p_checkpoint_id;
  end if;

  if target_checkpoint.prompt_version_id is null then
    select *
    into target_definition
    from public.ai_prompt_definitions
    where prompt_key = p_prompt_key;

    if target_definition.id is null or target_definition.active_version_id is null then
      raise exception 'Active AI prompt version is missing for %', p_prompt_key;
    end if;

    select *
    into target_version
    from public.ai_prompt_versions
    where id = target_definition.active_version_id;

    if target_version.id is null then
      raise exception 'Active AI prompt version is missing for %', p_prompt_key;
    end if;

    update public.in_home_simulation_checkpoints
    set
      prompt_definition_id = target_definition.id,
      prompt_version_id = target_version.id,
      updated_at = now()
    where id = target_checkpoint.id;
  else
    select *
    into target_version
    from public.ai_prompt_versions
    where id = target_checkpoint.prompt_version_id;

    if target_version.id is null then
      raise exception 'AI prompt version % is missing', target_checkpoint.prompt_version_id;
    end if;

    select *
    into target_definition
    from public.ai_prompt_definitions
    where id = target_version.prompt_definition_id;

    if target_definition.id is null then
      raise exception 'AI prompt definition % is missing', target_version.prompt_definition_id;
    end if;

    if target_definition.prompt_key <> p_prompt_key then
      raise exception 'Checkpoint % prompt key mismatch: expected %, found %',
        p_checkpoint_id,
        p_prompt_key,
        target_definition.prompt_key;
    end if;
  end if;

  return jsonb_build_object(
    'prompt_definition_id', target_definition.id,
    'prompt_version_id', target_version.id,
    'prompt_key', target_definition.prompt_key,
    'version_number', target_version.version_number,
    'prompt_body', target_version.body
  );
end;
$$;

revoke all on function public.in_home_simulation_resolve_checkpoint_prompt(uuid, text)
  from public, anon, authenticated;
grant execute on function public.in_home_simulation_resolve_checkpoint_prompt(uuid, text)
  to service_role;

create or replace function public.enqueue_in_home_simulation_checkpoint(
  p_simulation_job_id uuid,
  p_checkpoint_key public.simulation_checkpoint_key,
  p_generation_index integer default null,
  p_max_attempts integer default 3,
  p_progress_step_key text default null,
  p_progress_step_ordinal integer default null,
  p_progress_total_steps integer default null
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  target_job public.in_home_simulation_jobs%rowtype;
  checkpoint_id uuid;
  next_job_status public.simulation_job_status;
  selected_prompt_key text;
  selected_prompt_definition_id uuid;
  selected_prompt_version_id uuid;
begin
  if p_simulation_job_id is null then
    raise exception 'p_simulation_job_id is required';
  end if;

  if p_checkpoint_key is null then
    raise exception 'p_checkpoint_key is required';
  end if;

  if p_max_attempts is null or p_max_attempts <= 0 then
    raise exception 'p_max_attempts must be positive';
  end if;

  if p_generation_index is not null and p_generation_index not in (0, 1, 2) then
    raise exception 'p_generation_index must be 0, 1, 2, or null';
  end if;

  select *
  into target_job
  from public.in_home_simulation_jobs
  where id = p_simulation_job_id
  for update;

  if target_job.id is null then
    raise exception 'in_home_simulation_jobs row not found for id %', p_simulation_job_id;
  end if;

  if target_job.retention_deadline <= now() then
    raise exception 'in_home_simulation_jobs row % is past retention deadline', p_simulation_job_id;
  end if;

  selected_prompt_key := public.in_home_simulation_prompt_key_for_checkpoint(
    p_checkpoint_key,
    target_job.room_geometry_mode
  );

  if selected_prompt_key is not null then
    select d.id, v.id
    into selected_prompt_definition_id, selected_prompt_version_id
    from public.ai_prompt_definitions as d
    join public.ai_prompt_versions as v
      on v.id = d.active_version_id
    where d.prompt_key = selected_prompt_key;

    if selected_prompt_definition_id is null or selected_prompt_version_id is null then
      raise exception 'Active AI prompt version is missing for %', selected_prompt_key;
    end if;
  end if;

  next_job_status := public.in_home_simulation_checkpoint_job_status(p_checkpoint_key);

  insert into public.in_home_simulation_checkpoints (
    in_home_simulation_job_id,
    checkpoint_key,
    status,
    attempt_number,
    max_attempts,
    generation_index,
    prompt_definition_id,
    prompt_version_id
  )
  values (
    p_simulation_job_id,
    p_checkpoint_key,
    'queued',
    1,
    p_max_attempts,
    p_generation_index,
    selected_prompt_definition_id,
    selected_prompt_version_id
  )
  on conflict (
    in_home_simulation_job_id,
    checkpoint_key,
    (coalesce(generation_index, -1))
  )
  where status in ('queued', 'processing', 'retrying')
  do update set
    status = case
      when public.in_home_simulation_checkpoints.status = 'processing'
        then public.in_home_simulation_checkpoints.status
      else 'queued'::public.simulation_checkpoint_status
    end,
    max_attempts = greatest(public.in_home_simulation_checkpoints.max_attempts, excluded.max_attempts),
    prompt_definition_id = coalesce(
      public.in_home_simulation_checkpoints.prompt_definition_id,
      excluded.prompt_definition_id
    ),
    prompt_version_id = coalesce(
      public.in_home_simulation_checkpoints.prompt_version_id,
      excluded.prompt_version_id
    ),
    updated_at = now()
  returning id into checkpoint_id;

  update public.in_home_simulation_jobs
  set
    status = case
      when next_job_status in ('failed', 'expired', 'succeeded', 'awaiting_dimensions')
        then next_job_status
      else status
    end,
    current_checkpoint = p_checkpoint_key,
    current_checkpoint_status = 'queued',
    updated_at = now()
  where id = p_simulation_job_id;

  perform public.record_in_home_simulation_progress(
    p_simulation_job_id,
    p_checkpoint_key,
    'queued',
    coalesce(p_progress_step_key, p_checkpoint_key::text),
    p_progress_step_ordinal,
    p_progress_total_steps,
    p_checkpoint_key = 'awaiting_dimensions',
    p_checkpoint_key = 'awaiting_dimensions',
    target_job.generated_output_count > 0,
    target_job.status = 'succeeded' and target_job.generated_output_count < 3
  );

  if public.is_in_home_simulation_worker_checkpoint_key(p_checkpoint_key) then
    perform public.enqueue_in_home_simulation_checkpoint_dispatch(
      checkpoint_id,
      'checkpoint_enqueued',
      5
    );
  end if;

  return checkpoint_id;
end;
$$;

revoke all on function public.enqueue_in_home_simulation_checkpoint(
  uuid,
  public.simulation_checkpoint_key,
  integer,
  integer,
  text,
  integer,
  integer
) from public, anon, authenticated;
grant execute on function public.enqueue_in_home_simulation_checkpoint(
  uuid,
  public.simulation_checkpoint_key,
  integer,
  integer,
  text,
  integer,
  integer
) to service_role;

create or replace function public.fabric_render_worker_resolve_prompt(
  job_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pgmq, extensions
as $$
declare
  target_job public.fabric_render_jobs%rowtype;
  target_definition public.ai_prompt_definitions%rowtype;
  target_version public.ai_prompt_versions%rowtype;
begin
  select *
  into target_job
  from public.fabric_render_jobs as frj
  where frj.id = $1
    and frj.status = 'processing';

  if target_job.id is null then
    raise exception 'Fabric render job % is not processing', $1;
  end if;

  if target_job.prompt_version_id is null then
    return jsonb_build_object(
      'prompt_definition_id', null,
      'prompt_version_id', null,
      'prompt_key', null,
      'prompt_version', target_job.prompt_version,
      'prompt_body', null
    );
  end if;

  select *
  into target_version
  from public.ai_prompt_versions
  where id = target_job.prompt_version_id;

  if target_version.id is null then
    raise exception 'AI prompt version % is missing', target_job.prompt_version_id;
  end if;

  select *
  into target_definition
  from public.ai_prompt_definitions
  where id = target_version.prompt_definition_id;

  if target_definition.id is null then
    raise exception 'AI prompt definition % is missing', target_version.prompt_definition_id;
  end if;

  return jsonb_build_object(
    'prompt_definition_id', target_definition.id,
    'prompt_version_id', target_version.id,
    'prompt_key', target_definition.prompt_key,
    'prompt_version', target_job.prompt_version,
    'prompt_body', target_version.body
  );
end;
$$;

revoke all on function public.fabric_render_worker_resolve_prompt(uuid)
  from public, anon, authenticated;
grant execute on function public.fabric_render_worker_resolve_prompt(uuid)
  to service_role;

create or replace function public.fabric_render_candidate_copy_prompt_refs()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  source_job public.fabric_render_jobs%rowtype;
begin
  if new.job_id is null then
    return new;
  end if;

  if new.prompt_definition_id is not null
    and new.prompt_version_id is not null
  then
    return new;
  end if;

  select *
  into source_job
  from public.fabric_render_jobs
  where id = new.job_id;

  if source_job.id is null then
    return new;
  end if;

  new.prompt_definition_id = coalesce(
    new.prompt_definition_id,
    source_job.prompt_definition_id
  );
  new.prompt_version_id = coalesce(
    new.prompt_version_id,
    source_job.prompt_version_id
  );

  return new;
end;
$$;

drop trigger if exists copy_fabric_render_candidate_prompt_refs
  on public.fabric_render_candidates;

create trigger copy_fabric_render_candidate_prompt_refs
  before insert on public.fabric_render_candidates
  for each row
  execute function public.fabric_render_candidate_copy_prompt_refs();

revoke all on function public.fabric_render_candidate_copy_prompt_refs()
  from public, anon, authenticated;
grant execute on function public.fabric_render_candidate_copy_prompt_refs()
  to service_role;
