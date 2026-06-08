import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import {
  renderPromptTemplatePreview,
  validatePromptTemplate,
  type PromptTemplateRenderResult,
  type PromptTemplateValidationResult,
  type PromptVariableDefinition,
} from "@mobel-unique/shared";

type JsonObject = Record<string, unknown>;
type SupabaseAiPromptClient = any;

export const ADMIN_AI_PROMPT_MAX_BODY_LENGTH = 16000;
export const ADMIN_AI_PROMPT_CHANGE_NOTE_MAX_LENGTH = 500;

export type AdminAiPromptErrorStatus = 404 | 409 | 422 | 500;

export type AdminAiPromptErrorCode =
  | "AI_PROMPT_CONFLICT"
  | "AI_PROMPT_NOT_FOUND"
  | "AI_PROMPTS_UNAVAILABLE"
  | "VALIDATION_FAILED";

export interface AdminAiPromptOperationErrorData {
  code: AdminAiPromptErrorCode | string;
  details?: JsonObject;
  message: string;
  status: AdminAiPromptErrorStatus;
}

export class AdminAiPromptOperationError extends Error {
  code: AdminAiPromptOperationErrorData["code"];
  details?: JsonObject;
  status: AdminAiPromptErrorStatus;

  constructor(error: AdminAiPromptOperationErrorData) {
    super(error.message);
    this.code = error.code;
    this.details = error.details;
    this.status = error.status;
  }
}

export interface AdminAiPromptVersionSummary {
  activated_at: string | null;
  archived_at: string | null;
  body_checksum: string;
  change_note: string | null;
  created_at: string;
  created_by_admin_user_id: string | null;
  id: string;
  is_seeded_default: boolean;
  prompt_definition_id: string;
  variables_used: string[];
  version_number: number;
}

export interface AdminAiPromptActiveVersion extends AdminAiPromptVersionSummary {
  body: string;
}

export type AdminAiPromptVersionDetail = AdminAiPromptActiveVersion;

export interface AdminAiPromptBase {
  active_version: AdminAiPromptVersionSummary | null;
  active_version_id: string | null;
  admin_description: string;
  admin_label: string;
  created_at: string;
  default_version_id: string | null;
  id: string;
  is_advanced: boolean;
  output_contract: string | null;
  prompt_key: string;
  provider_role: string;
  updated_at: string;
  variables: PromptVariableDefinition[];
  workflow: string;
}

export type AdminAiPromptListItem = AdminAiPromptBase;

export interface AdminAiPromptDetail extends Omit<
  AdminAiPromptBase,
  "active_version"
> {
  active_version: AdminAiPromptActiveVersion | null;
  versions: AdminAiPromptVersionDetail[];
}

export interface CreateAdminAiPromptVersionInput {
  body: string;
  change_note?: string | null;
  created_by_admin_user_id?: string | null;
  variables_used: string[];
}

export interface AdminAiPromptStore {
  activatePromptVersion(
    promptKey: string,
    versionId: string,
  ): Promise<AdminAiPromptDetail | null>;
  createPromptVersion(
    promptKey: string,
    input: CreateAdminAiPromptVersionInput,
  ): Promise<AdminAiPromptDetail | null>;
  getPrompt(promptKey: string): Promise<AdminAiPromptDetail | null>;
  listPrompts(): Promise<AdminAiPromptListItem[]>;
  resetPrompt(promptKey: string): Promise<AdminAiPromptDetail | null>;
}

export function validateAdminAiPromptBody(input: {
  body: string;
  variables: PromptVariableDefinition[];
}): PromptTemplateValidationResult {
  return validatePromptTemplate({
    body: input.body,
    maxBodyLength: ADMIN_AI_PROMPT_MAX_BODY_LENGTH,
    variables: input.variables,
  });
}

export function previewAdminAiPromptBody(input: {
  body: string;
  variables: PromptVariableDefinition[];
}): PromptTemplateRenderResult {
  return renderPromptTemplatePreview({
    body: input.body,
    maxBodyLength: ADMIN_AI_PROMPT_MAX_BODY_LENGTH,
    variables: input.variables,
  });
}

export function shapeAiPromptListItemResponse(prompt: AdminAiPromptListItem) {
  return {
    active_version: prompt.active_version
      ? shapeAiPromptVersionSummaryResponse(prompt.active_version)
      : null,
    admin_description: prompt.admin_description,
    admin_label: prompt.admin_label,
    is_advanced: prompt.is_advanced,
    output_contract: prompt.output_contract,
    prompt_key: prompt.prompt_key,
    provider_role: prompt.provider_role,
    workflow: prompt.workflow,
  };
}

export function shapeAiPromptDetailResponse(prompt: AdminAiPromptDetail) {
  return {
    ...shapeAiPromptListItemResponse(prompt),
    active_version: prompt.active_version
      ? shapeAiPromptActiveVersionResponse(prompt.active_version)
      : null,
    active_version_id: prompt.active_version_id,
    created_at: prompt.created_at,
    default_version_id: prompt.default_version_id,
    id: prompt.id,
    updated_at: prompt.updated_at,
    variables: prompt.variables,
    versions: prompt.versions.map(shapeAiPromptVersionDetailResponse),
  };
}

export function shapeAiPromptValidationResponse(
  result: PromptTemplateValidationResult,
) {
  return {
    errors: result.errors,
    ok: result.ok,
    variables_used: result.variablesUsed,
  };
}

export function shapeAiPromptPreviewResponse(
  result: PromptTemplateRenderResult,
) {
  return {
    ...shapeAiPromptValidationResponse(result),
    rendered: result.rendered,
  };
}

export function createSupabaseAdminAiPromptStore(
  env: NodeJS.ProcessEnv = process.env,
): AdminAiPromptStore {
  const supabaseUrl = requiredEnv(
    env,
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_URL",
  );
  const serviceRoleKey = requiredEnv(env, "SUPABASE_SERVICE_ROLE_KEY");
  const client = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }) as SupabaseAiPromptClient;

  return {
    async activatePromptVersion(promptKey, versionId) {
      const { error } = await client.rpc("admin_activate_ai_prompt_version", {
        p_prompt_key: promptKey,
        p_version_id: versionId,
      });

      if (error) {
        throw mapAiPromptSupabaseError(error);
      }

      return this.getPrompt(promptKey);
    },
    async createPromptVersion(promptKey, input) {
      const { error } = await client.rpc("admin_create_ai_prompt_version", {
        p_body: input.body,
        p_body_checksum: checksumPromptBody(input.body),
        p_change_note: input.change_note ?? null,
        p_created_by_admin_user_id: input.created_by_admin_user_id ?? null,
        p_prompt_key: promptKey,
        p_variables_used: input.variables_used,
      });

      if (error) {
        throw mapAiPromptSupabaseError(error);
      }

      return this.getPrompt(promptKey);
    },
    async getPrompt(promptKey) {
      return fetchPromptDetail(client, promptKey);
    },
    async listPrompts() {
      const definitions = await fetchPromptDefinitions(client);
      const activeVersionIds = uniqueNonEmptyIds(
        definitions.map((definition) => definition.active_version_id),
      );
      const activeVersions = await fetchPromptVersionsByIds(
        client,
        activeVersionIds,
      );

      return definitions.map((definition) =>
        toPromptListItem(definition, activeVersions),
      );
    },
    async resetPrompt(promptKey) {
      const { error } = await client.rpc("admin_reset_ai_prompt_version", {
        p_prompt_key: promptKey,
      });

      if (error) {
        throw mapAiPromptSupabaseError(error);
      }

      return this.getPrompt(promptKey);
    },
  };
}

function shapeAiPromptVersionSummaryResponse(
  version: AdminAiPromptVersionSummary,
) {
  return {
    activated_at: version.activated_at,
    archived_at: version.archived_at,
    body_checksum: version.body_checksum,
    change_note: version.change_note,
    created_at: version.created_at,
    created_by_admin_user_id: version.created_by_admin_user_id,
    id: version.id,
    is_seeded_default: version.is_seeded_default,
    prompt_definition_id: version.prompt_definition_id,
    variables_used: version.variables_used,
    version_number: version.version_number,
  };
}

function shapeAiPromptActiveVersionResponse(
  version: AdminAiPromptActiveVersion,
) {
  return {
    ...shapeAiPromptVersionSummaryResponse(version),
    body: version.body,
  };
}

function shapeAiPromptVersionDetailResponse(
  version: AdminAiPromptVersionDetail,
) {
  return shapeAiPromptActiveVersionResponse(version);
}

async function fetchPromptDetail(
  client: SupabaseAiPromptClient,
  promptKey: string,
): Promise<AdminAiPromptDetail | null> {
  const definition = await fetchPromptDefinition(client, promptKey);

  if (!definition) {
    return null;
  }

  const [activeVersionMap, versions] = await Promise.all([
    fetchPromptVersionsByIds(
      client,
      uniqueNonEmptyIds([definition.active_version_id]),
    ),
    fetchPromptVersionsForDefinition(client, definition.id),
  ]);
  const activeVersion = definition.active_version_id
    ? (activeVersionMap.get(definition.active_version_id) ?? null)
    : null;

  return {
    ...toPromptListItem(definition, activeVersionMap),
    active_version: activeVersion,
    versions,
  };
}

async function fetchPromptDefinitions(
  client: SupabaseAiPromptClient,
): Promise<NormalizedPromptDefinition[]> {
  const { data, error } = await client
    .from("ai_prompt_definitions")
    .select(PROMPT_DEFINITION_SELECT)
    .order("workflow", { ascending: true })
    .order("admin_label", { ascending: true });

  if (error) {
    throw mapAiPromptSupabaseError(error);
  }

  return (data ?? []).map(normalizePromptDefinition);
}

async function fetchPromptDefinition(
  client: SupabaseAiPromptClient,
  promptKey: string,
) {
  const { data, error } = await client
    .from("ai_prompt_definitions")
    .select(PROMPT_DEFINITION_SELECT)
    .eq("prompt_key", promptKey)
    .maybeSingle();

  if (error) {
    throw mapAiPromptSupabaseError(error);
  }

  return data ? normalizePromptDefinition(data) : null;
}

async function fetchPromptVersionsByIds(
  client: SupabaseAiPromptClient,
  versionIds: string[],
): Promise<Map<string, AdminAiPromptActiveVersion>> {
  if (versionIds.length === 0) {
    return new Map<string, AdminAiPromptActiveVersion>();
  }

  const { data, error } = await client
    .from("ai_prompt_versions")
    .select(PROMPT_VERSION_SELECT)
    .in("id", versionIds);

  if (error) {
    throw mapAiPromptSupabaseError(error);
  }

  const versions = new Map<string, AdminAiPromptActiveVersion>();

  for (const row of data ?? []) {
    const version = normalizePromptVersion(row);
    versions.set(version.id, version);
  }

  return versions;
}

async function fetchPromptVersionsForDefinition(
  client: SupabaseAiPromptClient,
  promptDefinitionId: string,
): Promise<AdminAiPromptVersionDetail[]> {
  const { data, error } = await client
    .from("ai_prompt_versions")
    .select(PROMPT_VERSION_SELECT)
    .eq("prompt_definition_id", promptDefinitionId)
    .order("version_number", { ascending: false })
    .limit(20);

  if (error) {
    throw mapAiPromptSupabaseError(error);
  }

  return (data ?? []).map(normalizePromptVersion);
}

function toPromptListItem(
  definition: NormalizedPromptDefinition,
  activeVersions: Map<string, AdminAiPromptActiveVersion>,
): AdminAiPromptListItem {
  return {
    ...definition,
    active_version: definition.active_version_id
      ? (activeVersions.get(definition.active_version_id) ?? null)
      : null,
  };
}

interface NormalizedPromptDefinition {
  active_version: AdminAiPromptActiveVersion | null;
  active_version_id: string | null;
  admin_description: string;
  admin_label: string;
  created_at: string;
  default_version_id: string | null;
  id: string;
  is_advanced: boolean;
  output_contract: string | null;
  prompt_key: string;
  provider_role: string;
  updated_at: string;
  variables: PromptVariableDefinition[];
  workflow: string;
}

function normalizePromptDefinition(row: unknown): NormalizedPromptDefinition {
  const value = asRecord(row);

  return {
    active_version: null,
    active_version_id: readNullableString(value.active_version_id),
    admin_description: readString(value.admin_description),
    admin_label: readString(value.admin_label),
    created_at: readString(value.created_at),
    default_version_id: readNullableString(value.default_version_id),
    id: readString(value.id),
    is_advanced: value.is_advanced === true,
    output_contract: readNullableString(value.output_contract),
    prompt_key: readString(value.prompt_key),
    provider_role: readString(value.provider_role),
    updated_at: readString(value.updated_at),
    variables: readPromptVariables(value.variables),
    workflow: readString(value.workflow),
  };
}

function normalizePromptVersion(row: unknown): AdminAiPromptActiveVersion {
  const value = asRecord(row);

  return {
    activated_at: readNullableString(value.activated_at),
    archived_at: readNullableString(value.archived_at),
    body: readString(value.body),
    body_checksum: readString(value.body_checksum),
    change_note: readNullableString(value.change_note),
    created_at: readString(value.created_at),
    created_by_admin_user_id: readNullableString(
      value.created_by_admin_user_id,
    ),
    id: readString(value.id),
    is_seeded_default: value.is_seeded_default === true,
    prompt_definition_id: readString(value.prompt_definition_id),
    variables_used: Array.isArray(value.variables_used)
      ? value.variables_used.filter(
          (item): item is string => typeof item === "string",
        )
      : [],
    version_number:
      typeof value.version_number === "number" ? value.version_number : 0,
  };
}

function readPromptVariables(value: unknown): PromptVariableDefinition[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item) => ({
      description: readString(item.description),
      example: readString(item.example),
      fallback: readNullableString(item.fallback),
      label: readString(item.label),
      name: readString(item.name),
      required: item.required === true,
    }));
}

function checksumPromptBody(body: string) {
  return createHash("sha256").update(body).digest("hex");
}

function uniqueNonEmptyIds(ids: Array<string | null | undefined>) {
  return Array.from(
    new Set(
      ids.filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );
}

function mapAiPromptSupabaseError(error: unknown) {
  const code = isRecord(error) ? readNullableString(error.code) : null;
  const message = isRecord(error) ? readNullableString(error.message) : null;

  if (code === "P0002" || message === "AI_PROMPT_NOT_FOUND") {
    return new AdminAiPromptOperationError({
      code: "AI_PROMPT_NOT_FOUND",
      message: "AI prompt was not found.",
      status: 404,
    });
  }

  if (code === "23505") {
    return new AdminAiPromptOperationError({
      code: "AI_PROMPT_CONFLICT",
      message: "AI prompt version could not be created.",
      status: 409,
    });
  }

  return new AdminAiPromptOperationError({
    code: "AI_PROMPTS_UNAVAILABLE",
    message: "AI prompt settings are unavailable.",
    status: 500,
  });
}

function requiredEnv(env: NodeJS.ProcessEnv, ...names: string[]) {
  for (const name of names) {
    const value = env[name]?.trim();

    if (value) {
      return value;
    }
  }

  throw new Error(
    `Missing required environment variable: ${names.join(" or ")}`,
  );
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readNullableString(value: unknown) {
  return typeof value === "string" ? value : null;
}

const PROMPT_DEFINITION_SELECT = [
  "id",
  "prompt_key",
  "workflow",
  "admin_label",
  "admin_description",
  "provider_role",
  "output_contract",
  "is_advanced",
  "variables",
  "default_version_id",
  "active_version_id",
  "created_at",
  "updated_at",
].join(",");

const PROMPT_VERSION_SELECT = [
  "id",
  "prompt_definition_id",
  "version_number",
  "body",
  "body_checksum",
  "variables_used",
  "created_by_admin_user_id",
  "created_at",
  "activated_at",
  "archived_at",
  "is_seeded_default",
  "change_note",
].join(",");
