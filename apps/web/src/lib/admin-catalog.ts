import { createClient } from "@supabase/supabase-js";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  CATALOG_IMAGE_VARIANT_KINDS,
  CATALOG_RENDER_IMAGE_VARIANT_KINDS,
  PUBLIC_CATALOG_IMAGE_CACHE_CONTROL_SECONDS,
  ensureCatalogImageVariants,
  ensureFabricSwatchSmallVariant,
  resolveCatalogImageDeliveryAsset,
  type CatalogImageDeliveryVariant,
  type CatalogImageVariantRepository,
  type CatalogImageVariantStorage,
  type CatalogStorageAssetRecord,
} from "./catalog-image-variants";

type JsonObject = Record<string, unknown>;
type SupabaseCatalogClient = any;

export type AdminCatalogErrorStatus = 400 | 404 | 409 | 422 | 500;

export type AdminCatalogErrorCode =
  | "CATALOG_UNAVAILABLE"
  | "FABRIC_ARCHIVED"
  | "FABRIC_CONFLICT"
  | "FABRIC_RENDER_CANDIDATE_NOT_FOUND"
  | "FABRIC_NOT_FOUND"
  | "FABRIC_RENDER_JOB_CONFLICT"
  | "FABRIC_RENDER_JOB_NOT_FOUND"
  | "MANUAL_RENDER_NOT_FOUND"
  | "RENDER_CELL_NOT_FOUND"
  | "SOFA_FABRIC_NOT_FOUND"
  | "SOFA_FABRIC_ORDER_CONFLICT"
  | "SOFA_CONFLICT"
  | "SOFA_NOT_FOUND"
  | "STORAGE_ASSET_NOT_FOUND"
  | "TAG_CONFLICT"
  | "TAG_IN_USE"
  | "TAG_NOT_FOUND"
  | "VISUAL_MATRIX_COLUMN_CONFLICT"
  | "VISUAL_MATRIX_COLUMN_NOT_FOUND"
  | "UPLOAD_NOT_FOUND"
  | "UPLOAD_VARIANTS_FAILED";

export interface AdminCatalogOperationErrorData {
  code: AdminCatalogErrorCode | string;
  details?: JsonObject;
  message: string;
  status: AdminCatalogErrorStatus;
}

export class AdminCatalogOperationError extends Error {
  code: AdminCatalogOperationErrorData["code"];
  details?: JsonObject;
  status: AdminCatalogErrorStatus;

  constructor(error: AdminCatalogOperationErrorData) {
    super(error.message);
    this.code = error.code;
    this.details = error.details;
    this.status = error.status;
  }
}

export interface AdminTagRecord {
  id: string;
  public_label: string;
  slug: string;
}

export interface AdminSofaRecord {
  archived_at?: string | null;
  created_at: string;
  depth_cm?: number | null;
  footprint_measurements?: unknown;
  footprint_type?: string | null;
  height_cm?: number | null;
  id: string;
  internal_name: string;
  lifecycle_state: string;
  manual_public_order?: number | null;
  price_cents?: number | null;
  price_currency?: string | null;
  public_description?: string | null;
  public_name?: string | null;
  public_slug?: string | null;
  shopify_order_url?: string | null;
  source_photo_count?: number | null;
  source_photo_preview_asset_id?: string | null;
  source_photo_preview_url?: string | null;
  tags?: AdminTagRecord[];
  updated_at: string;
  length_cm?: number | null;
}

export interface AdminStorageAssetRecord {
  asset_kind: string;
  bucket_id?: string;
  byte_size?: number | null;
  content_type: string;
  height_px?: number | null;
  id: string;
  lifecycle_state: string;
  object_path?: string;
  visibility: string;
  width_px?: number | null;
}

export interface AdminStorageAssetPreviewRecord {
  body: Blob;
  content_type: string;
}

export interface AdminFabricRecord {
  ai_reference_asset?: AdminStorageAssetRecord | JsonObject | null;
  ai_reference_asset_id: string;
  archived_at?: string | null;
  created_at: string;
  id: string;
  internal_name: string;
  is_premium: boolean;
  lifecycle_state: string;
  public_name: string;
  swatch_asset?: AdminStorageAssetRecord | JsonObject | null;
  swatch_asset_id: string;
  updated_at: string;
}

export interface AdminUploadRecord {
  cache_control_seconds: string;
  expires_at: string;
  method: "signed_upload";
  signed_upload_url: string;
  upload_id: string;
}

export interface AdminSofaFabricRecord {
  assigned_at: string;
  fabric?: AdminFabricRecord | JsonObject | null;
  fabric_id: string;
  public_order: number | null;
  sofa_id: string;
  updated_at: string;
}

export interface AdminSofaSourcePhotoRecord {
  asset?: AdminStorageAssetRecord | JsonObject | null;
  asset_id: string;
  created_at: string;
  id: string;
  original_fabric_id: string;
  preview_url?: string | null;
  sofa_id: string;
  updated_at: string;
  visual_matrix_column_id: string;
}

export interface AdminVisualMatrixColumnRecord {
  admin_label: string | null;
  created_at: string;
  current_source_photo?: AdminSofaSourcePhotoRecord | JsonObject | null;
  current_source_photo_id: string | null;
  deleted_at: string | null;
  id: string;
  public_label: string | null;
  sequence: number;
  sofa_id: string;
  updated_at: string;
}

export interface AdminFabricRenderJobRecord {
  attempt_count: number;
  completed_at: string | null;
  created_at: string;
  fabric_ai_reference_asset_id: string;
  fabric_id: string;
  generation_mode: string;
  id: string;
  last_error_message: string | null;
  max_attempts: number;
  prompt_definition_id?: string | null;
  prompt_note: string | null;
  prompt_version_id?: string | null;
  prompt_version: string;
  queued_at: string | null;
  request_id: string;
  refinement_source_asset_id: string | null;
  refine_prompt: string | null;
  render_cell_id: string;
  sofa_id: string;
  status: string;
  target_sofa_asset_id: string;
  updated_at: string;
  visual_matrix_column_id: string;
}

export interface AdminFabricRenderJobBatchRecord {
  fabric_render_jobs: Array<AdminFabricRenderJobRecord | JsonObject>;
  job_ids: string[];
  request_id: string | null;
  status: "noop" | "queued";
  total_jobs: number;
}

export interface AdminFabricRenderResumeRecord {
  preferred_job_id?: string | null;
  render_cell_id?: string | null;
  request_ids: string[];
  status: "noop" | "started";
  total_requests: number;
}

export interface AdminFabricRenderCandidateRecord {
  accepted_at: string | null;
  asset?: AdminStorageAssetRecord | JsonObject | null;
  asset_id: string;
  created_at: string;
  fabric_id: string;
  generation_mode: string;
  id: string;
  is_current?: boolean;
  job_id: string;
  preview_url?: string | null;
  prompt_definition_id?: string | null;
  prompt_version_id?: string | null;
  prompt_version: string;
  provider_model: string;
  provider_name: string;
  render_cell_id: string;
  sofa_id: string;
  visual_matrix_column_id: string;
}

export interface AdminRenderCellRecord {
  blockers?: string[];
  can_generate_initial?: boolean;
  candidate_count?: number;
  accepted_fabric_render_candidate_id?: string | null;
  current_private_asset_id: string | null;
  current_private_preview_url?: string | null;
  current_public_asset_id: string | null;
  fabric_id: string;
  has_private_render?: boolean;
  has_public_render?: boolean;
  id: string;
  latest_job?: AdminFabricRenderJobRecord | JsonObject | null;
  sofa_id: string;
  source_photo_id: string | null;
  source_type: string;
  updated_at: string;
  visual_matrix_column_id: string;
}

export interface AdminRenderCoverageRecord {
  render_cells: Array<AdminRenderCellRecord | JsonObject>;
  sofa_fabrics: Array<AdminSofaFabricRecord | JsonObject>;
  sofa_id: string;
  visual_matrix_columns: Array<AdminVisualMatrixColumnRecord | JsonObject>;
}

export interface AdminSofaRenderExportRecord {
  asset_id: string | null;
  completed_at: string | null;
  created_at: string;
  download_url?: string | null;
  expires_at: string | null;
  id: string;
  included_render_count: number | null;
  last_error_message: string | null;
  sofa_id: string;
  status: string;
}

export interface AdminCatalogStore {
  archiveSofa(
    sofaId: string,
  ): Promise<
    AdminSofaRecord | JsonObject | AdminCatalogOperationErrorData | null
  >;
  unarchiveSofa(
    sofaId: string,
  ): Promise<
    AdminSofaRecord | JsonObject | AdminCatalogOperationErrorData | null
  >;
  archiveFabric(
    fabricId: string,
  ): Promise<AdminFabricRecord | JsonObject | null>;
  assignSofaFabric(
    sofaId: string,
    fabricId: string,
    input: SofaFabricMutationInput,
  ): Promise<
    AdminSofaFabricRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  completeUpload(
    uploadId: string,
  ): Promise<
    AdminStorageAssetRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  createFabric(
    input: FabricMutationInput,
  ): Promise<AdminFabricRecord | JsonObject>;
  createSofa(input: SofaMutationInput): Promise<AdminSofaRecord | JsonObject>;
  createSofaRenderExport(
    sofaId: string,
  ): Promise<
    AdminSofaRenderExportRecord | JsonObject | AdminCatalogOperationErrorData | null
  >;
  createTag(input: TagMutationInput): Promise<AdminTagRecord | JsonObject>;
  createUpload(
    input: UploadCreateInput,
  ): Promise<AdminUploadRecord | JsonObject>;
  createFabricRenderJob(
    input: FabricRenderJobCreateInput,
  ): Promise<
    AdminFabricRenderJobRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  createFabricRenderJobsForSofa(
    sofaId: string,
  ): Promise<
    | AdminFabricRenderJobBatchRecord
    | JsonObject
    | AdminCatalogOperationErrorData
  >;
  resumeFabricRenderJobs(
    input: FabricRenderResumeInput,
  ): Promise<
    AdminFabricRenderResumeRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  retryFabricRenderJob(
    jobId: string,
  ): Promise<
    AdminFabricRenderJobRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  createVisualMatrixColumn(
    sofaId: string,
    input: VisualMatrixColumnMutationInput,
  ): Promise<
    AdminVisualMatrixColumnRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  deleteVisualMatrixColumn(
    columnId: string,
  ): Promise<AdminCatalogOperationErrorData | null>;
  deleteTag(tagId: string): Promise<AdminCatalogOperationErrorData | null>;
  deleteRenderCandidate(
    candidateId: string,
  ): Promise<AdminCatalogOperationErrorData | null>;
  getFabric(fabricId: string): Promise<AdminFabricRecord | JsonObject | null>;
  getFabricRenderJob(
    jobId: string,
  ): Promise<AdminFabricRenderJobRecord | JsonObject | null>;
  getRenderCoverage(
    sofaId: string,
  ): Promise<AdminRenderCoverageRecord | JsonObject | null>;
  getSofa(sofaId: string): Promise<AdminSofaRecord | JsonObject | null>;
  getStorageAssetPreview(
    assetId: string,
    variant?: CatalogImageDeliveryVariant,
  ): Promise<AdminStorageAssetPreviewRecord | null>;
  getSofaPublicationReadiness(
    sofaId: string,
  ): Promise<PublicationReadiness | null>;
  getSofaRenderExport(
    exportId: string,
  ): Promise<AdminSofaRenderExportRecord | JsonObject | null>;
  publishSofa(
    sofaId: string,
  ): Promise<
    AdminSofaRecord | JsonObject | AdminCatalogOperationErrorData | null
  >;
  unpublishSofa(
    sofaId: string,
  ): Promise<
    AdminSofaRecord | JsonObject | AdminCatalogOperationErrorData | null
  >;
  listFabrics(): Promise<Array<AdminFabricRecord | JsonObject>>;
  listRenderCellCandidates(
    renderCellId: string,
  ): Promise<Array<AdminFabricRenderCandidateRecord | JsonObject> | null>;
  listSofas(): Promise<Array<AdminSofaRecord | JsonObject>>;
  listSofaFabrics(
    sofaId: string,
  ): Promise<Array<AdminSofaFabricRecord | JsonObject> | null>;
  listTags(): Promise<Array<AdminTagRecord | JsonObject>>;
  listVisualMatrixColumns(
    sofaId: string,
  ): Promise<Array<AdminVisualMatrixColumnRecord | JsonObject> | null>;
  removeSofaFabric(
    sofaId: string,
    fabricId: string,
  ): Promise<AdminCatalogOperationErrorData | null>;
  setManualRender(
    renderCellId: string,
    input: ManualRenderMutationInput,
  ): Promise<
    AdminRenderCellRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  updateFabric(
    fabricId: string,
    input: FabricPatchInput,
  ): Promise<AdminFabricRecord | JsonObject | null>;
  updateSofa(
    sofaId: string,
    input: SofaPatchInput,
  ): Promise<AdminSofaRecord | JsonObject | null>;
  updateSofaFabric(
    sofaId: string,
    fabricId: string,
    input: SofaFabricMutationInput,
  ): Promise<
    AdminSofaFabricRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  updateTag(
    tagId: string,
    input: TagMutationInput,
  ): Promise<AdminTagRecord | JsonObject | null>;
  updateVisualMatrixColumn(
    columnId: string,
    input: VisualMatrixColumnPatchInput,
  ): Promise<
    AdminVisualMatrixColumnRecord | JsonObject | AdminCatalogOperationErrorData
  >;
  useRenderCandidate(
    candidateId: string,
  ): Promise<
    | AdminFabricRenderCandidateRecord
    | JsonObject
    | AdminCatalogOperationErrorData
  >;
}

export interface PublicationReadiness {
  errors: Array<{
    code: string;
    message: string;
  }>;
  ready: boolean;
}

export type ValidationResult<T> =
  | {
      ok: true;
      value: T;
    }
  | {
      error: {
        code: "INVALID_REQUEST" | "UNSUPPORTED_FIELD" | "VALIDATION_FAILED";
        details: JsonObject;
        message: string;
      };
      ok: false;
      status: 400 | 422;
    };

export interface SofaMutationInput {
  depth_cm?: number | null;
  footprint_measurements?: unknown;
  footprint_type?: string | null;
  height_cm?: number | null;
  internal_name: string;
  manual_public_order?: number | null;
  price_cents?: number | null;
  public_description?: string | null;
  public_name?: string | null;
  shopify_order_url?: string | null;
  tag_ids: string[];
  length_cm?: number | null;
}

export type SofaPatchInput = Partial<Omit<SofaMutationInput, "internal_name">> &
  Pick<Partial<SofaMutationInput>, "internal_name">;

export interface TagMutationInput {
  public_label: string;
  slug: string;
}

export interface FabricMutationInput {
  ai_reference_asset_id: string;
  internal_name: string;
  is_premium: boolean;
  public_name: string;
  swatch_asset_id: string;
}

export type FabricPatchInput = Partial<FabricMutationInput>;

export interface UploadCreateInput {
  byte_size: number;
  content_type: string;
  original_fabric_id?: string;
  purpose: UploadPurpose;
  render_cell_id?: string;
  sofa_id?: string;
  visual_matrix_column_id?: string;
}

export type UploadPurpose =
  | "fabric_swatch"
  | "fabric_ai_reference"
  | "sofa_source_photo"
  | "manual_render";

export interface ManualRenderMutationInput {
  asset_id: string;
}

export interface SofaFabricMutationInput {
  public_order: number | null;
}

export interface VisualMatrixColumnMutationInput {
  admin_label: string | null;
  public_label: string | null;
  sequence: number;
}

export type VisualMatrixColumnPatchInput =
  Partial<VisualMatrixColumnMutationInput> & {
    source_original_fabric_id?: string;
  };

export type FabricRenderJobCreateInput =
  | {
      fabric_id: string;
      generation_mode: "initial";
      idempotency_key?: string;
      prompt_note: string | null;
      refinement_source_asset_id?: null;
      refine_prompt?: null;
      sofa_id: string;
      visual_matrix_column_id: string;
    }
  | {
      fabric_id: string;
      generation_mode: "refine";
      idempotency_key?: string;
      prompt_note?: null;
      refinement_source_asset_id: string;
      refine_prompt: string;
      sofa_id: string;
      visual_matrix_column_id: string;
    };

export type FabricRenderResumeInput =
  | {
      render_cell_id?: null;
      request_id: string;
      sofa_id?: null;
    }
  | {
      render_cell_id?: null;
      request_id?: null;
      sofa_id: string;
    }
  | {
      render_cell_id: string;
      request_id?: null;
      sofa_id?: null;
    };

const SOFA_FIELDS = [
  "internal_name",
  "public_name",
  "shopify_order_url",
  "public_description",
  "length_cm",
  "depth_cm",
  "height_cm",
  "price_cents",
  "footprint_type",
  "footprint_measurements",
  "manual_public_order",
  "tag_ids",
] as const;

const TAG_FIELDS = ["public_label"] as const;

const FABRIC_FIELDS = [
  "internal_name",
  "public_name",
  "swatch_asset_id",
  "ai_reference_asset_id",
  "is_premium",
] as const;

const UPLOAD_FIELDS = [
  "purpose",
  "content_type",
  "byte_size",
  "sofa_id",
  "visual_matrix_column_id",
  "original_fabric_id",
  "render_cell_id",
] as const;

const SOFA_FABRIC_FIELDS = ["public_order"] as const;

const VISUAL_MATRIX_COLUMN_CREATE_FIELDS = [
  "sequence",
  "admin_label",
  "public_label",
] as const;

const VISUAL_MATRIX_COLUMN_PATCH_FIELDS = [
  "sequence",
  "admin_label",
  "public_label",
  "source_original_fabric_id",
] as const;

const FABRIC_RENDER_JOB_FIELDS = [
  "sofa_id",
  "fabric_id",
  "visual_matrix_column_id",
  "generation_mode",
  "prompt_note",
  "idempotency_key",
  "refinement_source_asset_id",
  "refine_prompt",
] as const;

const FABRIC_RENDER_RESUME_FIELDS = [
  "request_id",
  "sofa_id",
  "render_cell_id",
] as const;

const UPLOAD_PURPOSES = [
  "fabric_swatch",
  "fabric_ai_reference",
  "sofa_source_photo",
  "manual_render",
] as const;

const IMAGE_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const GENERATION_INPUT_IMAGE_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
] as const;
const GENERATION_INPUT_UPLOAD_PURPOSES = [
  "fabric_ai_reference",
  "manual_render",
  "sofa_source_photo",
] as const;

const MAX_ADMIN_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_RENDER_INPUT_EDGE_PX = 2048;
const ADMIN_SIGNED_UPLOAD_DEFAULT_CACHE_CONTROL_SECONDS = "3600";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validateSofaCreatePayload(
  payload: unknown,
): ValidationResult<SofaMutationInput> {
  const baseResult = validateSofaPayload(payload, {
    requireInternalName: true,
  });

  if (!baseResult.ok) {
    return baseResult;
  }

  return {
    ok: true,
    value: {
      ...baseResult.value,
      internal_name: baseResult.value.internal_name ?? "",
      tag_ids: baseResult.value.tag_ids ?? [],
    },
  };
}

export function validateSofaPatchPayload(
  payload: unknown,
): ValidationResult<SofaPatchInput> {
  const baseResult = validateSofaPayload(payload, {
    requireInternalName: false,
  });

  if (!baseResult.ok) {
    return baseResult;
  }

  return {
    ok: true,
    value: baseResult.value,
  };
}

export function validateTagMutationPayload(
  payload: unknown,
): ValidationResult<TagMutationInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(payload, TAG_FIELDS);

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const publicLabel = readStringField(payload, "public_label", {
    allowNull: false,
    required: true,
  });

  if (!publicLabel.ok) {
    return validationFailed(publicLabel.fields);
  }

  const publicLabelValue = publicLabel.value ?? "";

  return {
    ok: true,
    value: {
      public_label: publicLabelValue,
      slug: buildPublicTagSlug(publicLabelValue),
    },
  };
}

export function validateFabricCreatePayload(
  payload: unknown,
): ValidationResult<FabricMutationInput> {
  const result = validateFabricPayload(payload, {
    requireAll: true,
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    value: {
      ai_reference_asset_id: result.value.ai_reference_asset_id ?? "",
      internal_name: result.value.internal_name ?? "",
      is_premium: result.value.is_premium ?? false,
      public_name: result.value.public_name ?? "",
      swatch_asset_id: result.value.swatch_asset_id ?? "",
    },
  };
}

export function validateFabricPatchPayload(
  payload: unknown,
): ValidationResult<FabricPatchInput> {
  return validateFabricPayload(payload, {
    requireAll: false,
  });
}

export function validateUploadCreatePayload(
  payload: unknown,
): ValidationResult<UploadCreateInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(payload, UPLOAD_FIELDS);

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const fields: string[] = [];
  const purpose =
    typeof payload.purpose === "string" &&
    (UPLOAD_PURPOSES as readonly string[]).includes(payload.purpose)
      ? (payload.purpose as UploadPurpose)
      : null;
  const contentType =
    typeof payload.content_type === "string"
      ? payload.content_type.trim().toLowerCase()
      : null;
  const byteSize = payload.byte_size;

  if (!purpose) {
    fields.push("purpose");
  }

  if (
    !contentType ||
    !isUploadContentTypeAllowedForPurpose(purpose, contentType)
  ) {
    fields.push("content_type");
  }

  if (
    typeof byteSize !== "number" ||
    !Number.isInteger(byteSize) ||
    byteSize <= 0 ||
    byteSize > MAX_ADMIN_UPLOAD_BYTES
  ) {
    fields.push("byte_size");
  }

  const sofaId = readUuidField(payload, "sofa_id", {
    required: purpose === "sofa_source_photo",
  });
  const visualMatrixColumnId = readUuidField(
    payload,
    "visual_matrix_column_id",
    {
      required: purpose === "sofa_source_photo",
    },
  );
  const originalFabricId = readUuidField(payload, "original_fabric_id", {
    required: purpose === "sofa_source_photo",
  });
  const renderCellId = readUuidField(payload, "render_cell_id", {
    required: purpose === "manual_render",
  });

  for (const [field, result] of [
    ["sofa_id", sofaId],
    ["visual_matrix_column_id", visualMatrixColumnId],
    ["original_fabric_id", originalFabricId],
    ["render_cell_id", renderCellId],
  ] as const) {
    if (!result.ok) {
      fields.push(field);
    }
  }

  if (purpose && purpose !== "sofa_source_photo") {
    for (const field of [
      "sofa_id",
      "visual_matrix_column_id",
      "original_fabric_id",
    ] as const) {
      if (Object.prototype.hasOwnProperty.call(payload, field)) {
        fields.push(field);
      }
    }
  }

  if (purpose && purpose !== "manual_render") {
    if (Object.prototype.hasOwnProperty.call(payload, "render_cell_id")) {
      fields.push("render_cell_id");
    }
  }

  if (fields.length > 0) {
    return validationFailed([...new Set(fields)]);
  }

  const value: UploadCreateInput = {
    byte_size: byteSize as number,
    content_type: contentType as string,
    purpose: purpose as UploadPurpose,
  };

  if (purpose === "sofa_source_photo") {
    value.sofa_id = sofaId.ok && sofaId.present ? sofaId.value : undefined;
    value.visual_matrix_column_id =
      visualMatrixColumnId.ok && visualMatrixColumnId.present
        ? visualMatrixColumnId.value
        : undefined;
    value.original_fabric_id =
      originalFabricId.ok && originalFabricId.present
        ? originalFabricId.value
        : undefined;
  }

  if (purpose === "manual_render") {
    value.render_cell_id =
      renderCellId.ok && renderCellId.present ? renderCellId.value : undefined;
  }

  return {
    ok: true,
    value,
  };
}

export function validateManualRenderMutationPayload(
  payload: unknown,
): ValidationResult<ManualRenderMutationInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(payload, ["asset_id"]);

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const assetId = readUuidField(payload, "asset_id", {
    required: true,
  });

  if (!assetId.ok || !assetId.present) {
    return validationFailed(["asset_id"]);
  }

  return {
    ok: true,
    value: {
      asset_id: assetId.value,
    },
  };
}

export function validateSofaFabricMutationPayload(
  payload: unknown,
): ValidationResult<SofaFabricMutationInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(payload, SOFA_FABRIC_FIELDS);

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const publicOrder = readPositiveNumberField(payload, "public_order", {
    integer: true,
    zeroAllowed: true,
  });

  if (!publicOrder.ok) {
    return validationFailed(["public_order"]);
  }

  return {
    ok: true,
    value: {
      public_order: publicOrder.present ? publicOrder.value : null,
    },
  };
}

export function validateVisualMatrixColumnCreatePayload(
  payload: unknown,
): ValidationResult<VisualMatrixColumnMutationInput> {
  const result = validateVisualMatrixColumnPayload(payload, {
    allowSourceOriginalFabricId: false,
    requireSequence: true,
  });

  if (!result.ok) {
    return result;
  }

  return {
    ok: true,
    value: {
      admin_label: result.value.admin_label ?? null,
      public_label: result.value.public_label ?? null,
      sequence: result.value.sequence ?? 0,
    },
  };
}

export function validateVisualMatrixColumnPatchPayload(
  payload: unknown,
): ValidationResult<VisualMatrixColumnPatchInput> {
  return validateVisualMatrixColumnPayload(payload, {
    allowSourceOriginalFabricId: true,
    requireSequence: false,
  });
}

export function validateFabricRenderJobCreatePayload(
  payload: unknown,
): ValidationResult<FabricRenderJobCreateInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(
    payload,
    FABRIC_RENDER_JOB_FIELDS,
  );

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const fields: string[] = [];
  const value: {
    fabric_id?: string;
    generation_mode?: "initial" | "refine";
    idempotency_key?: string;
    prompt_note?: string | null;
    refinement_source_asset_id?: string | null;
    refine_prompt?: string | null;
    sofa_id?: string;
    visual_matrix_column_id?: string;
  } = {};

  for (const field of [
    "sofa_id",
    "fabric_id",
    "visual_matrix_column_id",
  ] as const) {
    const result = readUuidField(payload, field, {
      required: true,
    });

    if (!result.ok) {
      fields.push(field);
    } else {
      value[field] = result.value;
    }
  }

  const generationMode =
    payload.generation_mode === "initial" ||
    payload.generation_mode === "refine"
      ? payload.generation_mode
      : null;

  if (!generationMode) {
    fields.push("generation_mode");
  } else {
    value.generation_mode = generationMode;
  }

  const idempotencyKey = readStringField(payload, "idempotency_key", {
    allowNull: false,
    required: false,
  });

  if (!idempotencyKey.ok) {
    fields.push(...idempotencyKey.fields);
  } else if (idempotencyKey.present) {
    value.idempotency_key = idempotencyKey.value ?? undefined;
  }

  if (generationMode === "initial") {
    const promptNote = readStringField(payload, "prompt_note", {
      allowNull: true,
      required: false,
    });

    if (!promptNote.ok) {
      fields.push(...promptNote.fields);
    } else if (promptNote.present) {
      value.prompt_note = promptNote.value;
    } else {
      value.prompt_note = null;
    }

    if (
      Object.prototype.hasOwnProperty.call(
        payload,
        "refinement_source_asset_id",
      ) &&
      payload.refinement_source_asset_id !== null
    ) {
      fields.push("refinement_source_asset_id");
    }

    if (
      Object.prototype.hasOwnProperty.call(payload, "refine_prompt") &&
      payload.refine_prompt !== null
    ) {
      fields.push("refine_prompt");
    }
  }

  if (generationMode === "refine") {
    const refinementSourceAssetId = readUuidField(
      payload,
      "refinement_source_asset_id",
      {
        required: true,
      },
    );
    const refinePrompt = readStringField(payload, "refine_prompt", {
      allowNull: false,
      required: true,
    });

    if (!refinementSourceAssetId.ok || !refinementSourceAssetId.present) {
      fields.push("refinement_source_asset_id");
    } else {
      value.refinement_source_asset_id = refinementSourceAssetId.value;
    }

    if (!refinePrompt.ok || !refinePrompt.present) {
      fields.push("refine_prompt");
    } else {
      value.refine_prompt = refinePrompt.value;
    }

    if (
      Object.prototype.hasOwnProperty.call(payload, "prompt_note") &&
      payload.prompt_note !== null
    ) {
      fields.push("prompt_note");
    } else {
      value.prompt_note = null;
    }
  }

  if (fields.length > 0) {
    return validationFailed([...new Set(fields)]);
  }

  return {
    ok: true,
    value: value as FabricRenderJobCreateInput,
  };
}

export function validateFabricRenderResumePayload(
  payload: unknown,
): ValidationResult<FabricRenderResumeInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(
    payload,
    FABRIC_RENDER_RESUME_FIELDS,
  );

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const requestId = readUuidField(payload, "request_id", {
    required: false,
  });
  const sofaId = readUuidField(payload, "sofa_id", {
    required: false,
  });
  const renderCellId = readUuidField(payload, "render_cell_id", {
    required: false,
  });
  const fields: string[] = [];

  if (!requestId.ok) {
    fields.push("request_id");
  }

  if (!sofaId.ok) {
    fields.push("sofa_id");
  }

  if (!renderCellId.ok) {
    fields.push("render_cell_id");
  }

  const presentFields = [
    requestId.present ? "request_id" : null,
    sofaId.present ? "sofa_id" : null,
    renderCellId.present ? "render_cell_id" : null,
  ].filter((field): field is string => field !== null);

  if (presentFields.length > 1) {
    fields.push(...presentFields);
  }

  if (presentFields.length === 0) {
    fields.push("request_id");
  }

  if (fields.length > 0) {
    return validationFailed([...new Set(fields)]);
  }

  if (requestId.present) {
    return {
      ok: true,
      value: {
        render_cell_id: null,
        request_id: requestId.value ?? "",
        sofa_id: null,
      },
    };
  }

  if (sofaId.present) {
    return {
      ok: true,
      value: {
        render_cell_id: null,
        request_id: null,
        sofa_id: sofaId.value ?? "",
      },
    };
  }

  return {
    ok: true,
    value: {
      render_cell_id: renderCellId.value ?? "",
      request_id: null,
      sofa_id: null,
    },
  };
}

export function buildPublicTagSlug(value: string) {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "tag";
}

export function buildPublicRenderAssetObjectPath(input: {
  contentType: string;
  publicAssetId: string;
  renderCellId: string;
  sofaId: string;
}) {
  const extension = extensionForContentType(input.contentType);

  return `sofas/${input.sofaId}/renders/${input.renderCellId}/${input.publicAssetId}.${extension}`;
}

export function shapeSofaResponse(record: AdminSofaRecord | JsonObject) {
  return {
    archived_at: stringOrNull(record.archived_at),
    created_at: stringOrNull(record.created_at),
    depth_cm: numberOrNull(record.depth_cm),
    footprint_measurements:
      record.footprint_measurements === undefined
        ? null
        : record.footprint_measurements,
    footprint_type: stringOrNull(record.footprint_type),
    height_cm: numberOrNull(record.height_cm),
    id: stringOrNull(record.id),
    internal_name: stringOrNull(record.internal_name),
    lifecycle_state: stringOrNull(record.lifecycle_state),
    manual_public_order: numberOrNull(record.manual_public_order),
    price_cents: numberOrNull(record.price_cents),
    price_currency: stringOrNull(record.price_currency),
    public_description: stringOrNull(record.public_description),
    public_name: stringOrNull(record.public_name),
    public_slug: stringOrNull(record.public_slug),
    shopify_order_url: stringOrNull(record.shopify_order_url),
    source_photo_count: numberOrNull(record.source_photo_count) ?? 0,
    source_photo_preview_asset_id: stringOrNull(
      record.source_photo_preview_asset_id,
    ),
    source_photo_preview_url: stringOrNull(record.source_photo_preview_url),
    tags: readTags(record.tags),
    updated_at: stringOrNull(record.updated_at),
    length_cm: numberOrNull(record.length_cm),
  };
}

export function shapeTagResponse(record: AdminTagRecord | JsonObject) {
  return {
    id: stringOrNull(record.id),
    public_label: stringOrNull(record.public_label),
    slug: stringOrNull(record.slug),
  };
}

export function shapeStorageAssetResponse(
  record: AdminStorageAssetRecord | JsonObject | null | undefined,
) {
  if (!record || !isRecord(record)) {
    return null;
  }

  return {
    asset_kind: stringOrNull(record.asset_kind),
    byte_size: numberOrNull(record.byte_size),
    content_type: stringOrNull(record.content_type),
    height_px: numberOrNull(record.height_px),
    id: stringOrNull(record.id),
    lifecycle_state: stringOrNull(record.lifecycle_state),
    visibility: stringOrNull(record.visibility),
    width_px: numberOrNull(record.width_px),
  };
}

function buildAdminPublicAssetUrl(asset: JsonObject | null) {
  if (
    !asset ||
    asset.bucket_id !== "catalog-public-assets" ||
    asset.visibility !== "public" ||
    typeof asset.object_path !== "string"
  ) {
    return null;
  }

  const publicAssetBaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? null;

  if (!publicAssetBaseUrl) {
    return null;
  }

  const baseUrl = publicAssetBaseUrl.replace(/\/+$/, "");
  const encodedPath = asset.object_path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${baseUrl}/storage/v1/object/public/catalog-public-assets/${encodedPath}`;
}

export function shapeFabricResponse(record: AdminFabricRecord | JsonObject) {
  const aiReferenceAsset = isRecord(record.ai_reference_asset)
    ? record.ai_reference_asset
    : null;
  const swatchAsset = isRecord(record.swatch_asset)
    ? record.swatch_asset
    : null;

  return {
    ai_reference_asset: shapeStorageAssetResponse(aiReferenceAsset),
    ai_reference_asset_id: stringOrNull(record.ai_reference_asset_id),
    archived_at: stringOrNull(record.archived_at),
    created_at: stringOrNull(record.created_at),
    id: stringOrNull(record.id),
    internal_name: stringOrNull(record.internal_name),
    is_premium: Boolean(record.is_premium),
    lifecycle_state: stringOrNull(record.lifecycle_state),
    public_name: stringOrNull(record.public_name),
    swatch_preview_url: buildAdminPublicAssetUrl(swatchAsset),
    swatch_asset: shapeStorageAssetResponse(swatchAsset),
    swatch_asset_id: stringOrNull(record.swatch_asset_id),
    updated_at: stringOrNull(record.updated_at),
  };
}

export function shapeUploadResponse(record: AdminUploadRecord | JsonObject) {
  return {
    cache_control_seconds: stringOrNull(record.cache_control_seconds),
    expires_at: stringOrNull(record.expires_at),
    method: record.method === "signed_upload" ? "signed_upload" : null,
    signed_upload_url: stringOrNull(record.signed_upload_url),
    upload_id: stringOrNull(record.upload_id),
  };
}

export function shapeSofaFabricResponse(
  record: AdminSofaFabricRecord | JsonObject,
) {
  return {
    assigned_at: stringOrNull(record.assigned_at),
    fabric: isRecord(record.fabric) ? shapeFabricResponse(record.fabric) : null,
    fabric_id: stringOrNull(record.fabric_id),
    public_order: numberOrNull(record.public_order),
    sofa_id: stringOrNull(record.sofa_id),
    updated_at: stringOrNull(record.updated_at),
  };
}

export function shapeSofaSourcePhotoResponse(
  record: AdminSofaSourcePhotoRecord | JsonObject | null | undefined,
) {
  if (!record || !isRecord(record)) {
    return null;
  }

  return {
    asset: shapeStorageAssetResponse(
      isRecord(record.asset) ? record.asset : null,
    ),
    asset_id: stringOrNull(record.asset_id),
    created_at: stringOrNull(record.created_at),
    id: stringOrNull(record.id),
    original_fabric_id: stringOrNull(record.original_fabric_id),
    preview_url: null,
    sofa_id: stringOrNull(record.sofa_id),
    updated_at: stringOrNull(record.updated_at),
    visual_matrix_column_id: stringOrNull(record.visual_matrix_column_id),
  };
}

export function shapeVisualMatrixColumnResponse(
  record: AdminVisualMatrixColumnRecord | JsonObject,
) {
  return {
    admin_label: stringOrNull(record.admin_label),
    created_at: stringOrNull(record.created_at),
    current_source_photo: shapeSofaSourcePhotoResponse(
      isRecord(record.current_source_photo)
        ? record.current_source_photo
        : null,
    ),
    current_source_photo_id: stringOrNull(record.current_source_photo_id),
    deleted_at: stringOrNull(record.deleted_at),
    id: stringOrNull(record.id),
    public_label: stringOrNull(record.public_label),
    sequence: numberOrNull(record.sequence),
    sofa_id: stringOrNull(record.sofa_id),
    updated_at: stringOrNull(record.updated_at),
  };
}

export function shapeFabricRenderJobResponse(
  record: AdminFabricRenderJobRecord | JsonObject | null | undefined,
) {
  if (!record || !isRecord(record)) {
    return null;
  }

  return {
    attempt_count: numberOrNull(record.attempt_count),
    completed_at: stringOrNull(record.completed_at),
    created_at: stringOrNull(record.created_at),
    fabric_id: stringOrNull(record.fabric_id),
    generation_mode: stringOrNull(record.generation_mode),
    id: stringOrNull(record.id),
    last_error_message: stringOrNull(record.last_error_message),
    max_attempts: numberOrNull(record.max_attempts),
    prompt_definition_id: stringOrNull(record.prompt_definition_id),
    prompt_note: stringOrNull(record.prompt_note),
    prompt_version: stringOrNull(record.prompt_version),
    prompt_version_id: stringOrNull(record.prompt_version_id),
    queued_at: stringOrNull(record.queued_at),
    request_id: stringOrNull(record.request_id),
    refinement_source_asset_id: stringOrNull(record.refinement_source_asset_id),
    refine_prompt: stringOrNull(record.refine_prompt),
    render_cell_id: stringOrNull(record.render_cell_id),
    sofa_id: stringOrNull(record.sofa_id),
    status: stringOrNull(record.status),
    updated_at: stringOrNull(record.updated_at),
    visual_matrix_column_id: stringOrNull(record.visual_matrix_column_id),
  };
}

export function shapeFabricRenderCandidateResponse(
  record: AdminFabricRenderCandidateRecord | JsonObject | null | undefined,
) {
  if (!record || !isRecord(record)) {
    return null;
  }

  return {
    accepted_at: stringOrNull(record.accepted_at),
    asset: shapeStorageAssetResponse(
      isRecord(record.asset) ? record.asset : null,
    ),
    asset_id: stringOrNull(record.asset_id),
    created_at: stringOrNull(record.created_at),
    fabric_id: stringOrNull(record.fabric_id),
    generation_mode: stringOrNull(record.generation_mode),
    id: stringOrNull(record.id),
    is_current: Boolean(record.is_current),
    job_id: stringOrNull(record.job_id),
    preview_url: null,
    prompt_definition_id: stringOrNull(record.prompt_definition_id),
    prompt_version: stringOrNull(record.prompt_version),
    prompt_version_id: stringOrNull(record.prompt_version_id),
    provider_model: stringOrNull(record.provider_model),
    provider_name: stringOrNull(record.provider_name),
    render_cell_id: stringOrNull(record.render_cell_id),
    sofa_id: stringOrNull(record.sofa_id),
    visual_matrix_column_id: stringOrNull(record.visual_matrix_column_id),
  };
}

export function shapeRenderCellResponse(
  record: AdminRenderCellRecord | JsonObject,
) {
  return {
    blockers: readStringList(record.blockers),
    can_generate_initial: Boolean(record.can_generate_initial),
    candidate_count: numberOrNull(record.candidate_count) ?? 0,
    current_private_asset_id: stringOrNull(record.current_private_asset_id),
    current_private_preview_url: null,
    current_public_asset_id: stringOrNull(record.current_public_asset_id),
    fabric_id: stringOrNull(record.fabric_id),
    has_private_render:
      typeof record.has_private_render === "boolean"
        ? record.has_private_render
        : Boolean(record.current_private_asset_id),
    has_public_render:
      typeof record.has_public_render === "boolean"
        ? record.has_public_render
        : Boolean(record.current_public_asset_id),
    id: stringOrNull(record.id),
    latest_job: shapeFabricRenderJobResponse(
      isRecord(record.latest_job) ? record.latest_job : null,
    ),
    sofa_id: stringOrNull(record.sofa_id),
    source_photo_id: stringOrNull(record.source_photo_id),
    source_type: stringOrNull(record.source_type),
    updated_at: stringOrNull(record.updated_at),
    visual_matrix_column_id: stringOrNull(record.visual_matrix_column_id),
  };
}

export function shapeRenderCoverageResponse(
  record: AdminRenderCoverageRecord | JsonObject,
) {
  const visualMatrixColumns = Array.isArray(record.visual_matrix_columns)
    ? record.visual_matrix_columns.filter(isRecord)
    : [];
  const sofaFabrics = Array.isArray(record.sofa_fabrics)
    ? record.sofa_fabrics.filter(isRecord)
    : [];
  const renderCells = Array.isArray(record.render_cells)
    ? record.render_cells.filter(isRecord)
    : [];
  const currentRenderCells = filterRenderCellsForCoveragePairs(
    renderCells,
    sofaFabrics,
    visualMatrixColumns,
  );

  return {
    render_cells: currentRenderCells.map(shapeRenderCellResponse),
    sofa_fabrics: sofaFabrics.map(shapeSofaFabricResponse),
    sofa_id: stringOrNull(record.sofa_id),
    visual_matrix_columns: visualMatrixColumns.map(
      shapeVisualMatrixColumnResponse,
    ),
  };
}

export function shapeSofaRenderExportResponse(
  record: AdminSofaRenderExportRecord | JsonObject,
) {
  return {
    asset_id: stringOrNull(record.asset_id),
    completed_at: stringOrNull(record.completed_at),
    created_at: stringOrNull(record.created_at),
    download_url: stringOrNull(record.download_url),
    expires_at: stringOrNull(record.expires_at),
    id: stringOrNull(record.id),
    included_render_count: numberOrNull(record.included_render_count),
    last_error_message: stringOrNull(record.last_error_message),
    sofa_id: stringOrNull(record.sofa_id),
    status: stringOrNull(record.status),
  };
}

function filterRenderCellsForCoveragePairs<
  T extends { fabric_id?: unknown; visual_matrix_column_id?: unknown },
>(
  renderCells: T[],
  sofaFabrics: Array<{ fabric_id?: unknown }>,
  visualMatrixColumns: Array<{ id?: unknown }>,
) {
  const fabricIds = new Set(
    sofaFabrics
      .map((sofaFabric) => sofaFabric.fabric_id)
      .filter((id): id is string => typeof id === "string"),
  );
  const columnIds = new Set(
    visualMatrixColumns
      .map((column) => column.id)
      .filter((id): id is string => typeof id === "string"),
  );
  const currentKeys = new Set<string>();

  for (const fabricId of fabricIds) {
    for (const columnId of columnIds) {
      currentKeys.add(renderCellKey(fabricId, columnId));
    }
  }

  return renderCells.filter(
    (cell) =>
      typeof cell.fabric_id === "string" &&
      typeof cell.visual_matrix_column_id === "string" &&
      currentKeys.has(
        renderCellKey(cell.fabric_id, cell.visual_matrix_column_id),
      ),
  );
}

export function createSupabaseAdminCatalogStore(
  env: NodeJS.ProcessEnv = process.env,
): AdminCatalogStore {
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
  }) as SupabaseCatalogClient;

  return {
    async archiveSofa(sofaId) {
      const sofa = await fetchSofaWithTags(client, sofaId);

      if (!sofa) {
        return null;
      }

      const publicRenderAssets = await collectPublicRenderAssetsForSofa(
        client,
        sofaId,
      );

      const { error } = await client.rpc("admin_archive_sofa", {
        p_sofa_id: sofaId,
      });

      if (error) {
        throw mapSofaPublicationRpcError(error, {
          conflictMessage: "Sofa could not be archived.",
        });
      }

      await deactivateAndRemovePublicRenderAssets(client, publicRenderAssets);

      return fetchSofaWithTags(client, sofaId);
    },
    async unarchiveSofa(sofaId) {
      const sofa = await fetchSofaWithTags(client, sofaId);

      if (!sofa) {
        return null;
      }

      const { error } = await client.rpc("admin_unarchive_sofa", {
        p_sofa_id: sofaId,
      });

      if (error) {
        throw mapSofaPublicationRpcError(error, {
          conflictMessage: "Sofa could not be restored from archive.",
        });
      }

      return fetchSofaWithTags(client, sofaId);
    },
    async archiveFabric(fabricId) {
      const existing = await fetchFabricWithAssets(client, fabricId);

      if (!existing) {
        return null;
      }

      const { error } = await client
        .from("fabrics")
        .update({
          archived_at: new Date().toISOString(),
          lifecycle_state: "archived",
        })
        .eq("id", fabricId);

      if (error) {
        throw mapSupabaseError(error);
      }

      return fetchFabricWithAssets(client, fabricId);
    },
    async assignSofaFabric(sofaId, fabricId, input) {
      const relationError = await validateSofaFabricRelation(client, {
        allowArchivedExistingAssignment: false,
        fabricId,
        sofaId,
      });

      if (relationError) {
        return relationError;
      }

      if (input.public_order !== null) {
        const orderError = await validateSofaFabricPublicOrder(client, {
          fabricId,
          publicOrder: input.public_order,
          sofaId,
        });

        if (orderError) {
          return orderError;
        }
      }

      const { error } = await client.from("sofa_fabrics").upsert({
        fabric_id: fabricId,
        public_order: input.public_order,
        sofa_id: sofaId,
      });

      if (error) {
        return mapSofaFabricMutationError(error);
      }

      const assignment = await fetchSofaFabricAssignment(
        client,
        sofaId,
        fabricId,
      );

      if (!assignment) {
        return {
          code: "SOFA_FABRIC_NOT_FOUND",
          message: "Sofa fabric assignment was not found.",
          status: 404,
        };
      }

      return assignment;
    },
    async completeUpload(uploadId) {
      const descriptor = readUploadDescriptor(uploadId, env);

      if (!descriptor) {
        return {
          code: "UPLOAD_NOT_FOUND",
          message: "Upload was not found.",
          status: 404,
        };
      }

      if (new Date(descriptor.expires_at).getTime() <= Date.now()) {
        return {
          code: "UPLOAD_NOT_FOUND",
          message: "Upload was not found.",
          status: 404,
        };
      }

      const { data: blob, error: downloadError } = await client.storage
        .from(descriptor.bucket_id)
        .download(descriptor.object_path);

      if (downloadError || !blob) {
        return {
          code: "UPLOAD_NOT_FOUND",
          message: "Upload was not found.",
          status: 404,
        };
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      const imageMetadata = readImageMetadata(bytes, descriptor.content_type);

      if (!imageMetadata) {
        return {
          code: "UPLOAD_NOT_FOUND",
          message: "Upload was not found.",
          status: 404,
        };
      }

      if (
        isGenerationInputUploadPurpose(descriptor.purpose) &&
        Math.max(imageMetadata.width_px, imageMetadata.height_px) >
          MAX_RENDER_INPUT_EDGE_PX
      ) {
        return {
          code: "UPLOAD_NOT_FOUND",
          message: "Upload was not found.",
          status: 404,
        };
      }

      if (descriptor.purpose === "sofa_source_photo") {
        const relationError = await validateSourcePhotoUploadContext(
          client,
          descriptor,
        );

        if (relationError) {
          return relationError;
        }
      }

      if (descriptor.purpose === "manual_render") {
        const relationError = await validateManualRenderUploadContext(
          client,
          descriptor,
        );

        if (relationError) {
          return relationError;
        }
      }

      const { data, error } = await client
        .from("storage_assets")
        .insert({
          asset_kind: assetKindForUploadPurpose(descriptor.purpose),
          bucket_id: descriptor.bucket_id,
          byte_size: bytes.byteLength,
          content_type: descriptor.content_type,
          height_px: imageMetadata.height_px,
          object_path: descriptor.object_path,
          visibility:
            descriptor.purpose === "fabric_swatch" ? "public" : "private",
          width_px: imageMetadata.width_px,
        })
        .select(STORAGE_ASSET_SELECT)
        .single();

      if (error) {
        throw mapSupabaseError(error);
      }

      if (uploadPurposeRequiresCatalogImageVariants(descriptor.purpose)) {
        const variantError = await ensureUploadCatalogImageVariants(client, {
          bytes,
          originalAsset: data as AdminStorageAssetRecord,
          purpose: descriptor.purpose,
        });

        if (variantError) {
          return variantError;
        }
      }

      if (descriptor.purpose === "sofa_source_photo") {
        await attachSourcePhotoToColumn(client, descriptor, data.id as string);
      }

      return data as AdminStorageAssetRecord;
    },
    async createFabric(input) {
      await verifyFabricAssets(client, input);

      const { data, error } = await client
        .from("fabrics")
        .insert({
          ...input,
          lifecycle_state: "active",
        })
        .select(FABRIC_SELECT)
        .single();

      if (error) {
        throw mapSupabaseError(error, {
          duplicateCode: "FABRIC_CONFLICT",
          duplicateMessage: "A fabric with these details already exists.",
        });
      }

      const fabric = await fetchFabricWithAssets(client, data.id as string);

      if (!fabric) {
        throw new AdminCatalogOperationError({
          code: "FABRIC_NOT_FOUND",
          message: "Created fabric could not be loaded.",
          status: 404,
        });
      }

      return fabric;
    },
    async createSofa(input) {
      await verifyTagsExist(client, input.tag_ids);

      const { tag_ids: tagIds, ...sofaInput } = input;
      const { data, error } = await client
        .from("sofas")
        .insert({
          ...sofaInput,
          lifecycle_state: "draft",
        })
        .select(SOFA_SELECT)
        .single();

      if (error) {
        throw mapSupabaseError(error);
      }

      await replaceSofaTags(client, data.id as string, tagIds);

      const sofa = await fetchSofaWithTags(client, data.id as string);

      if (!sofa) {
        throw new AdminCatalogOperationError({
          code: "SOFA_NOT_FOUND",
          message: "Created sofa could not be loaded.",
          status: 404,
        });
      }

      return sofa;
    },
    async createSofaRenderExport(sofaId) {
      const sofa = await fetchSofaLifecycle(client, sofaId);

      if (!sofa) {
        return null;
      }

      const exportId = randomUUID();
      const now = new Date();
      const expiresAt = new Date(
        now.getTime() + renderExportArtifactTtlMs(env),
      ).toISOString();
      const { data: exportRow, error: createError } = await client
        .from("sofa_render_exports")
        .insert({
          expires_at: expiresAt,
          id: exportId,
          included_render_count: 0,
          sofa_id: sofaId,
          status: "queued",
        })
        .select(SOFA_RENDER_EXPORT_SELECT)
        .single();

      if (createError || !exportRow) {
        throw mapSupabaseError(createError ?? {});
      }

      try {
        const coverage = await fetchAdminRenderCoverage(client, sofaId, env);
        const items = coverage
          ? await collectSofaRenderExportItems(client, coverage)
          : [];

        if (items.length === 0) {
          throw new AdminCatalogOperationError({
            code: "SOFA_CONFLICT",
            message: "Sofa has no render assets to export.",
            status: 409,
          });
        }

        const zipBytes = buildZipArchive(items);
        const assetId = randomUUID();
        const objectPath = buildSofaRenderExportObjectPath({
          exportId,
          sofaId,
        });
        const { error: uploadError } = await client.storage
          .from("catalog-private-assets")
          .upload(objectPath, zipBytes, {
            contentType: "application/zip",
            upsert: true,
          });

        if (uploadError) {
          throw mapSupabaseError(uploadError);
        }

        const { error: assetError } = await client
          .from("storage_assets")
          .insert({
            asset_kind: "sofa_render_export",
            bucket_id: "catalog-private-assets",
            byte_size: zipBytes.byteLength,
            content_type: "application/zip",
            id: assetId,
            lifecycle_state: "active",
            object_path: objectPath,
            visibility: "private",
          });

        if (assetError) {
          throw mapSupabaseError(assetError);
        }

        const { data: completedExport, error: updateError } = await client
          .from("sofa_render_exports")
          .update({
            asset_id: assetId,
            completed_at: new Date().toISOString(),
            included_render_count: items.length,
            status: "succeeded",
          })
          .eq("id", exportId)
          .select(SOFA_RENDER_EXPORT_SELECT)
          .single();

        if (updateError || !completedExport) {
          throw mapSupabaseError(updateError ?? {});
        }

        return completedExport as AdminSofaRenderExportRecord;
      } catch (error) {
        await markSofaRenderExportFailed(client, {
          error,
          exportId,
        });

        throw error;
      }
    },
    async createTag(input) {
      const { data, error } = await client
        .from("public_tags")
        .insert(input)
        .select(TAG_SELECT)
        .single();

      if (error) {
        throw mapSupabaseError(error, {
          duplicateCode: "TAG_CONFLICT",
          duplicateMessage: "A tag with this label or slug already exists.",
        });
      }

      return data as AdminTagRecord;
    },
    async createUpload(input) {
      const descriptor = createUploadDescriptor(input, env);
      const { data, error } = await client.storage
        .from(descriptor.bucket_id)
        .createSignedUploadUrl(descriptor.object_path);

      if (error || !data?.signedUrl) {
        throw mapSupabaseError(error ?? {});
      }

      return {
        cache_control_seconds: cacheControlSecondsForUploadPurpose(
          descriptor.purpose,
        ),
        expires_at: descriptor.expires_at,
        method: "signed_upload",
        signed_upload_url: data.signedUrl,
        upload_id: signUploadDescriptor(descriptor, env),
      };
    },
    async createFabricRenderJob(input) {
      const relationError =
        input.generation_mode === "refine"
          ? await validateRefineRenderJobInput(client, input)
          : await validateInitialRenderJobInput(client, input);

      if (relationError) {
        return relationError;
      }

      const [fabric, column] = await Promise.all([
        fetchFabricWithAssets(client, input.fabric_id),
        fetchVisualMatrixColumn(client, input.visual_matrix_column_id),
      ]);
      const sourcePhoto = isRecord(column?.current_source_photo)
        ? (column?.current_source_photo as unknown as AdminSofaSourcePhotoRecord)
        : null;
      const renderCell =
        (await fetchRenderCellForPair(client, {
          fabricId: input.fabric_id,
          sofaId: input.sofa_id,
          visualMatrixColumnId: input.visual_matrix_column_id,
        })) ??
        (await createRenderCellForJob(client, {
          column: column as AdminVisualMatrixColumnRecord,
          fabricId: input.fabric_id,
          sofaId: input.sofa_id,
        }));

      if (!fabric || !column || !sourcePhoto || !renderCell) {
        return {
          code: "FABRIC_RENDER_JOB_CONFLICT",
          message: "Fabric render job inputs are incomplete.",
          status: 422,
        };
      }

      const activePrompt = await fetchActiveFabricRenderPromptVersion(
        client,
        input.generation_mode,
      );
      const promptVersion = activePrompt.prompt_version;
      const promptNote =
        input.generation_mode === "initial"
          ? (input.prompt_note ?? null)
          : null;
      const refinementSourceAssetId =
        input.generation_mode === "refine"
          ? input.refinement_source_asset_id
          : null;
      const refinePrompt =
        input.generation_mode === "refine" ? input.refine_prompt : null;
      const duplicate = await findActiveFabricRenderJob(client, {
        fabricAiReferenceAssetId: fabric.ai_reference_asset_id,
        fabricId: input.fabric_id,
        generationMode: input.generation_mode,
        promptNote,
        promptVersion,
        refinementSourceAssetId,
        refinePrompt,
        sofaId: input.sofa_id,
        targetSofaAssetId: sourcePhoto.asset_id,
        visualMatrixColumnId: input.visual_matrix_column_id,
      });

      if (duplicate) {
        return {
          code: "FABRIC_RENDER_JOB_CONFLICT",
          message: "An equivalent active fabric render job already exists.",
          status: 409,
        };
      }

      const requestId = randomUUID();
      const { data, error } = await client
        .from("fabric_render_jobs")
        .insert({
          fabric_ai_reference_asset_id: fabric.ai_reference_asset_id,
          fabric_id: input.fabric_id,
          generation_mode: input.generation_mode,
          max_attempts: Number(env.FABRIC_RENDER_MAX_ATTEMPTS ?? 3),
          prompt_definition_id: activePrompt.prompt_definition_id,
          prompt_note: promptNote,
          prompt_version: promptVersion,
          prompt_version_id: activePrompt.prompt_version_id,
          queued_at: new Date().toISOString(),
          request_id: requestId,
          refinement_source_asset_id: refinementSourceAssetId,
          refine_prompt: refinePrompt,
          render_cell_id: renderCell.id,
          sofa_id: input.sofa_id,
          status: "queued",
          target_sofa_asset_id: sourcePhoto.asset_id,
          visual_matrix_column_id: input.visual_matrix_column_id,
        })
        .select(FABRIC_RENDER_JOB_SELECT)
        .single();

      if (error) {
        return mapFabricRenderJobMutationError(error);
      }

      try {
        await invokeFabricRenderPump({
          env,
          requestId,
          supabaseUrl,
        });
      } catch (error) {
        await markFabricRenderRequestStartFailed(client, requestId);
        throw error;
      }

      return data as AdminFabricRenderJobRecord;
    },
    async createFabricRenderJobsForSofa(sofaId) {
      const coverage = await fetchAdminRenderCoverage(client, sofaId, env);

      if (!coverage) {
        return {
          code: "SOFA_NOT_FOUND",
          message: "Sofa was not found.",
          status: 404,
        };
      }

      const requestId = randomUUID();
      const now = new Date().toISOString();
      const activePrompt = await fetchActiveFabricRenderPromptVersion(
        client,
        "initial",
      );
      const promptVersion = activePrompt.prompt_version;
      const fabricById = new Map(
        coverage.sofa_fabrics.map((sofaFabric) => [
          sofaFabric.fabric_id,
          isRecord(sofaFabric.fabric)
            ? (sofaFabric.fabric as unknown as AdminFabricRecord)
            : null,
        ]),
      );
      const columnById = new Map(
        coverage.visual_matrix_columns.map((column) => [column.id, column]),
      );
      const jobsToInsert: JsonObject[] = [];

      for (const cell of coverage.render_cells) {
        if (
          cell.can_generate_initial !== true ||
          cell.current_private_asset_id
        ) {
          continue;
        }

        const fabric = fabricById.get(cell.fabric_id);
        const column = columnById.get(cell.visual_matrix_column_id);
        const sourcePhoto = sourcePhotoForColumn(column);

        if (!fabric?.ai_reference_asset_id || !sourcePhoto?.asset_id) {
          continue;
        }

        jobsToInsert.push({
          fabric_ai_reference_asset_id: fabric.ai_reference_asset_id,
          fabric_id: cell.fabric_id,
          generation_mode: "initial",
          max_attempts: Number(env.FABRIC_RENDER_MAX_ATTEMPTS ?? 3),
          prompt_definition_id: activePrompt.prompt_definition_id,
          prompt_note: null,
          prompt_version: promptVersion,
          prompt_version_id: activePrompt.prompt_version_id,
          queued_at: now,
          request_id: requestId,
          refinement_source_asset_id: null,
          refine_prompt: null,
          render_cell_id: cell.id,
          sofa_id: sofaId,
          status: "queued",
          target_sofa_asset_id: sourcePhoto.asset_id,
          visual_matrix_column_id: cell.visual_matrix_column_id,
        });
      }

      if (jobsToInsert.length === 0) {
        return {
          fabric_render_jobs: [],
          job_ids: [],
          request_id: null,
          status: "noop",
          total_jobs: 0,
        };
      }

      const { data, error } = await client
        .from("fabric_render_jobs")
        .insert(jobsToInsert)
        .select(FABRIC_RENDER_JOB_SELECT);

      if (error) {
        return mapFabricRenderJobMutationError(error);
      }

      try {
        await invokeFabricRenderPump({
          env,
          requestId,
          supabaseUrl,
        });
      } catch (error) {
        await markFabricRenderRequestStartFailed(client, requestId);
        throw error;
      }

      const jobs = (data ?? []) as AdminFabricRenderJobRecord[];

      return {
        fabric_render_jobs: jobs,
        job_ids: jobs.map((job) => job.id),
        request_id: requestId,
        status: "queued",
        total_jobs: jobs.length,
      };
    },
    async resumeFabricRenderJobs(input) {
      if (input.render_cell_id) {
        const queuedJob = await fetchQueuedFabricRenderJobForCell(
          client,
          input.render_cell_id,
        );

        if (!queuedJob) {
          return {
            code: "FABRIC_RENDER_QUEUED_JOB_NOT_FOUND",
            message: "Selected render cell has no queued image generation job.",
            status: 409,
          };
        }

        await markExpiredFabricRenderJobsForSofa(client, queuedJob.sofa_id);

        const processingJob = await fetchProcessingFabricRenderJobForSofa(
          client,
          queuedJob.sofa_id,
        );

        if (processingJob) {
          return {
            code: "FABRIC_RENDER_SOFA_PROCESSING_CONFLICT",
            message:
              "Another image generation is already running. Wait for it to finish before resuming a queued cell.",
            status: 409,
          };
        }

        try {
          await invokeFabricRenderPump({
            env,
            preferredJobId: queuedJob.id,
            requestId: queuedJob.request_id,
            supabaseUrl,
          });
        } catch (error) {
          await markFabricRenderRequestStartFailed(
            client,
            queuedJob.request_id,
          );
          throw error;
        }

        return {
          preferred_job_id: queuedJob.id,
          render_cell_id: input.render_cell_id,
          request_ids: [queuedJob.request_id],
          status: "started",
          total_requests: 1,
        };
      }

      const requestIds = await fetchQueuedFabricRenderRequestIds(client, input);

      if (requestIds.length === 0) {
        return {
          request_ids: [],
          status: "noop",
          total_requests: 0,
        };
      }

      for (const requestId of requestIds) {
        try {
          await invokeFabricRenderPump({
            env,
            requestId,
            supabaseUrl,
          });
        } catch (error) {
          await markFabricRenderRequestStartFailed(client, requestId);
          throw error;
        }
      }

      return {
        request_ids: requestIds,
        status: "started",
        total_requests: requestIds.length,
      };
    },
    async retryFabricRenderJob(jobId) {
      const existingJob = await fetchFabricRenderJob(client, jobId);

      if (!existingJob) {
        return {
          code: "FABRIC_RENDER_JOB_NOT_FOUND",
          message: "Fabric render job was not found.",
          status: 404,
        };
      }

      if (existingJob.status !== "failed") {
        return {
          code: "FABRIC_RENDER_JOB_CONFLICT",
          message: "Only failed fabric render jobs can be retried.",
          status: 409,
        };
      }

      const requestId = randomUUID();
      const { data, error } = await client
        .from("fabric_render_jobs")
        .insert({
          fabric_ai_reference_asset_id:
            existingJob.fabric_ai_reference_asset_id,
          fabric_id: existingJob.fabric_id,
          generation_mode: existingJob.generation_mode,
          max_attempts: Number(env.FABRIC_RENDER_MAX_ATTEMPTS ?? 3),
          prompt_definition_id: existingJob.prompt_definition_id,
          prompt_note: existingJob.prompt_note,
          prompt_version: existingJob.prompt_version,
          prompt_version_id: existingJob.prompt_version_id,
          queued_at: new Date().toISOString(),
          request_id: requestId,
          refinement_source_asset_id: existingJob.refinement_source_asset_id,
          refine_prompt: existingJob.refine_prompt,
          render_cell_id: existingJob.render_cell_id,
          sofa_id: existingJob.sofa_id,
          status: "queued",
          target_sofa_asset_id: existingJob.target_sofa_asset_id,
          visual_matrix_column_id: existingJob.visual_matrix_column_id,
        })
        .select(FABRIC_RENDER_JOB_SELECT)
        .single();

      if (error) {
        return mapFabricRenderJobMutationError(error);
      }

      try {
        await invokeFabricRenderPump({
          env,
          requestId,
          supabaseUrl,
        });
      } catch (error) {
        await markFabricRenderRequestStartFailed(client, requestId);
        throw error;
      }

      return data as AdminFabricRenderJobRecord;
    },
    async createVisualMatrixColumn(sofaId, input) {
      const sofa = await fetchSofaLifecycle(client, sofaId);

      if (!sofa) {
        return {
          code: "SOFA_NOT_FOUND",
          message: "Sofa was not found.",
          status: 404,
        };
      }

      if (sofa.lifecycle_state !== "draft") {
        return {
          code: "SOFA_CONFLICT",
          message: "Only draft sofa visual matrix columns can be edited.",
          status: 409,
        };
      }

      const { data, error } = await client
        .from("visual_matrix_columns")
        .insert({
          ...input,
          sofa_id: sofaId,
        })
        .select(VISUAL_MATRIX_COLUMN_SELECT)
        .single();

      if (error) {
        return mapVisualMatrixColumnMutationError(error);
      }

      const [column] = await attachSourcePhotosToColumns(client, [data]);

      return column;
    },
    async deleteVisualMatrixColumn(columnId) {
      const existing = await fetchVisualMatrixColumn(client, columnId);

      if (!existing || existing.deleted_at) {
        return {
          code: "VISUAL_MATRIX_COLUMN_NOT_FOUND",
          message: "Visual matrix column was not found.",
          status: 404,
        };
      }

      const sofa = await fetchSofaLifecycle(client, existing.sofa_id);

      if (sofa?.lifecycle_state !== "draft") {
        return {
          code: "SOFA_CONFLICT",
          message: "Only draft sofa visual matrix columns can be edited.",
          status: 409,
        };
      }

      const { error } = await client
        .from("visual_matrix_columns")
        .update({
          deleted_at: new Date().toISOString(),
        })
        .eq("id", columnId);

      if (error) {
        throw mapSupabaseError(error);
      }

      return null;
    },
    async deleteTag(tagId) {
      const { data: existing, error: existingError } = await client
        .from("public_tags")
        .select("id")
        .eq("id", tagId)
        .maybeSingle();

      if (existingError) {
        throw mapSupabaseError(existingError);
      }

      if (!existing) {
        return {
          code: "TAG_NOT_FOUND",
          message: "Tag was not found.",
          status: 404,
        };
      }

      const { count, error: usageError } = await client
        .from("sofa_tags")
        .select("sofa_id", {
          count: "exact",
          head: true,
        })
        .eq("tag_id", tagId);

      if (usageError) {
        throw mapSupabaseError(usageError);
      }

      if ((count ?? 0) > 0) {
        return {
          code: "TAG_IN_USE",
          message: "Assigned tags cannot be deleted.",
          status: 409,
        };
      }

      const { error } = await client
        .from("public_tags")
        .delete()
        .eq("id", tagId);

      if (error) {
        throw mapSupabaseError(error, {
          foreignKeyCode: "TAG_IN_USE",
          foreignKeyMessage: "Assigned tags cannot be deleted.",
        });
      }

      return null;
    },
    async deleteRenderCandidate(candidateId) {
      const candidate = await fetchRenderCandidateById(
        client,
        candidateId,
        env,
      );

      if (!candidate) {
        return {
          code: "FABRIC_RENDER_CANDIDATE_NOT_FOUND",
          message: "Fabric render candidate was not found.",
          status: 404,
        };
      }

      const renderCell = await fetchRenderCellById(
        client,
        candidate.render_cell_id,
      );

      if (!renderCell) {
        return {
          code: "RENDER_CELL_NOT_FOUND",
          message: "Render cell was not found.",
          status: 404,
        };
      }

      const sofa = await fetchSofaLifecycle(client, renderCell.sofa_id);

      if (!sofa) {
        return {
          code: "SOFA_NOT_FOUND",
          message: "Sofa was not found.",
          status: 404,
        };
      }

      if (!canEditPrivateRenderState(sofa.lifecycle_state)) {
        return {
          code: "SOFA_CONFLICT",
          message:
            "Only draft or published sofa render candidates can be deleted.",
          status: 409,
        };
      }

      if (
        renderCell.accepted_fabric_render_candidate_id === candidateId ||
        renderCell.current_private_asset_id === candidate.asset_id
      ) {
        return {
          code: "FABRIC_RENDER_CANDIDATE_IN_USE",
          message: "The current render candidate cannot be deleted.",
          status: 409,
        };
      }

      const { error } = await client
        .from("fabric_render_candidates")
        .delete()
        .eq("id", candidateId);

      if (error) {
        throw mapSupabaseError(error);
      }

      await tryMarkStorageAssetDeleted(client, candidate.asset_id);

      return null;
    },
    async getFabric(fabricId) {
      return fetchFabricWithAssets(client, fabricId);
    },
    async getFabricRenderJob(jobId) {
      return fetchFabricRenderJob(client, jobId);
    },
    async getRenderCoverage(sofaId) {
      return fetchAdminRenderCoverage(client, sofaId, env);
    },
    async getSofa(sofaId) {
      return fetchSofaWithTags(client, sofaId);
    },
    async getStorageAssetPreview(assetId, variant = "original") {
      let asset: CatalogStorageAssetRecord;

      try {
        asset = await resolveCatalogImageDeliveryAsset({
          originalAssetId: assetId,
          repository: createSupabaseCatalogImageVariantRepository(client),
          variant,
        });
      } catch {
        return null;
      }

      if (!isAdminPreviewablePrivateImageAsset(asset)) {
        return null;
      }

      const { data: body, error } = await client.storage
        .from(asset.bucket_id)
        .download(asset.object_path);

      if (error || !body) {
        return null;
      }

      return {
        body,
        content_type: asset.content_type,
      };
    },
    async getSofaPublicationReadiness(sofaId) {
      return fetchAdminSofaPublicationReadiness(client, sofaId);
    },
    async getSofaRenderExport(exportId) {
      const renderExport = await fetchSofaRenderExport(client, exportId);

      if (!renderExport) {
        return null;
      }

      if (
        renderExport.status !== "succeeded" ||
        typeof renderExport.asset_id !== "string"
      ) {
        return renderExport;
      }

      const asset = (
        await fetchAssetsByIds(client, [renderExport.asset_id])
      ).get(renderExport.asset_id);

      if (!asset) {
        return renderExport;
      }

      const downloadUrl = await createPrivateAssetSignedUrl(
        client,
        asset,
        env,
      );

      return {
        ...renderExport,
        download_url: downloadUrl,
      };
    },
    async publishSofa(sofaId) {
      const sofa = await fetchSofaWithTags(client, sofaId);

      if (!sofa) {
        return null;
      }

      if (sofa.lifecycle_state === "archived") {
        return {
          code: "SOFA_CONFLICT",
          message: "Archived sofas cannot be published.",
          status: 409,
        };
      }

      const readiness = await fetchAdminSofaPublicationReadiness(
        client,
        sofaId,
      );

      if (!readiness?.ready) {
        return {
          code: "SOFA_CONFLICT",
          details: {
            readiness_errors: readiness?.errors ?? [],
          },
          message: "Sofa is not ready for publication.",
          status: 409,
        };
      }

      const previousPublicRenderAssets =
        sofa.lifecycle_state === "published"
          ? await collectPublicRenderAssetsForSofa(client, sofaId)
          : null;
      const coverage = await fetchAdminRenderCoverage(client, sofaId, env);

      if (!coverage) {
        return {
          code: "SOFA_NOT_FOUND",
          message: "Sofa was not found.",
          status: 404,
        };
      }

      const mappings = await createPublicRenderAssetCopiesForPublication(
        client,
        coverage,
      );

      const { error } = await client.rpc("admin_publish_sofa", {
        p_public_render_assets: mappings,
        p_sofa_id: sofaId,
      });

      if (error) {
        await removeUploadedPublicRenderCopies(client, mappings);
        throw mapSofaPublicationRpcError(error, {
          conflictMessage: "Sofa could not be published.",
        });
      }

      if (previousPublicRenderAssets) {
        await deactivateAndRemovePublicRenderAssets(
          client,
          previousPublicRenderAssets,
        );
      }

      return fetchSofaWithTags(client, sofaId);
    },
    async unpublishSofa(sofaId) {
      const sofa = await fetchSofaWithTags(client, sofaId);

      if (!sofa) {
        return null;
      }

      if (sofa.lifecycle_state === "archived") {
        return {
          code: "SOFA_CONFLICT",
          message: "Archived sofas cannot be unpublished.",
          status: 409,
        };
      }

      const publicRenderAssets = await collectPublicRenderAssetsForSofa(
        client,
        sofaId,
      );

      const { error } = await client.rpc("admin_unpublish_sofa", {
        p_sofa_id: sofaId,
      });

      if (error) {
        throw mapSofaPublicationRpcError(error, {
          conflictMessage: "Sofa could not be unpublished.",
        });
      }

      await deactivateAndRemovePublicRenderAssets(client, publicRenderAssets);

      return fetchSofaWithTags(client, sofaId);
    },
    async listSofas() {
      const { data, error } = await client
        .from("sofas")
        .select(SOFA_SELECT)
        .order("created_at", {
          ascending: false,
        });

      if (error) {
        throw mapSupabaseError(error);
      }

      return attachSofaListDataToSofas(client, data ?? [], env);
    },
    async listTags() {
      const { data, error } = await client
        .from("public_tags")
        .select(TAG_SELECT)
        .order("public_label", {
          ascending: true,
        });

      if (error) {
        throw mapSupabaseError(error);
      }

      return (data ?? []) as AdminTagRecord[];
    },
    async listFabrics() {
      const { data, error } = await client
        .from("fabrics")
        .select(FABRIC_SELECT)
        .order("created_at", {
          ascending: false,
        });

      if (error) {
        throw mapSupabaseError(error);
      }

      return attachAssetsToFabrics(client, data ?? []);
    },
    async listRenderCellCandidates(renderCellId) {
      return fetchRenderCandidatesForCell(client, renderCellId, env);
    },
    async listSofaFabrics(sofaId) {
      const sofa = await fetchSofaLifecycle(client, sofaId);

      if (!sofa) {
        return null;
      }

      return fetchSofaFabricAssignments(client, sofaId);
    },
    async listVisualMatrixColumns(sofaId) {
      const sofa = await fetchSofaLifecycle(client, sofaId);

      if (!sofa) {
        return null;
      }

      return fetchVisualMatrixColumns(client, sofaId, env);
    },
    async removeSofaFabric(sofaId, fabricId) {
      const existing = await fetchSofaFabricAssignment(
        client,
        sofaId,
        fabricId,
      );

      if (!existing) {
        return {
          code: "SOFA_FABRIC_NOT_FOUND",
          message: "Sofa fabric assignment was not found.",
          status: 404,
        };
      }

      const sofa = await fetchSofaLifecycle(client, sofaId);

      if (sofa?.lifecycle_state !== "draft") {
        return {
          code: "SOFA_CONFLICT",
          message: "Only draft sofa fabric assignments can be edited.",
          status: 409,
        };
      }

      const { error } = await client
        .from("sofa_fabrics")
        .delete()
        .eq("sofa_id", sofaId)
        .eq("fabric_id", fabricId);

      if (error) {
        throw mapSupabaseError(error);
      }

      return null;
    },
    async setManualRender(renderCellId, input) {
      const renderCell = await fetchRenderCellById(client, renderCellId);

      if (!renderCell) {
        return {
          code: "RENDER_CELL_NOT_FOUND",
          message: "Render cell was not found.",
          status: 404,
        };
      }

      const sofa = await fetchSofaLifecycle(client, renderCell.sofa_id);

      if (!canEditPrivateRenderState(sofa?.lifecycle_state)) {
        return {
          code: "SOFA_CONFLICT",
          message: "Only draft or published sofa render cells can be edited.",
          status: 409,
        };
      }

      const assetMap = await fetchAssetsByIds(client, [input.asset_id]);
      const asset = assetMap.get(input.asset_id);

      if (
        !asset ||
        asset.asset_kind !== "manual_render" ||
        asset.visibility !== "private" ||
        asset.lifecycle_state !== "active" ||
        asset.bucket_id !== "catalog-private-assets" ||
        !asset.object_path?.startsWith(
          `renders/${renderCellId}/manual-renders/`,
        )
      ) {
        return {
          code: "MANUAL_RENDER_NOT_FOUND",
          message: "Manual render asset was not found.",
          status: 422,
        };
      }

      const variantError = await requireCatalogImageVariantsForAsset(
        client,
        input.asset_id,
        "MANUAL_RENDER_NOT_FOUND",
        "Manual render asset was not found.",
        422,
      );

      if (variantError) {
        return variantError;
      }

      const { data, error } = await client
        .from("sofa_render_cells")
        .update({
          accepted_fabric_render_candidate_id: null,
          current_private_asset_id: input.asset_id,
          current_public_asset_id:
            sofa?.lifecycle_state === "published"
              ? renderCell.current_public_asset_id
              : null,
          source_photo_id: null,
          source_type: "manual_upload",
          updated_at: new Date().toISOString(),
        })
        .eq("id", renderCellId)
        .select(RENDER_CELL_SELECT)
        .single();

      if (error) {
        throw mapSupabaseError(error);
      }

      const [decoratedCell] = await attachCurrentPrivatePreviewUrlsToRenderCells(
        client,
        [
          {
            ...(data as AdminRenderCellRecord),
            blockers: [],
            can_generate_initial: false,
            candidate_count: 0,
            has_private_render: Boolean(data.current_private_asset_id),
            has_public_render: Boolean(data.current_public_asset_id),
            latest_job: null,
          },
        ],
        env,
      );

      return decoratedCell;
    },
    async updateFabric(fabricId, input) {
      const existing = await fetchFabricWithAssets(client, fabricId);

      if (!existing) {
        return null;
      }

      if (existing.lifecycle_state === "archived") {
        throw new AdminCatalogOperationError({
          code: "FABRIC_ARCHIVED",
          message: "Archived fabrics cannot be edited.",
          status: 409,
        });
      }

      await verifyFabricAssets(client, {
        ai_reference_asset_id:
          input.ai_reference_asset_id ?? existing.ai_reference_asset_id,
        internal_name: input.internal_name ?? existing.internal_name,
        is_premium: input.is_premium ?? existing.is_premium,
        public_name: input.public_name ?? existing.public_name,
        swatch_asset_id: input.swatch_asset_id ?? existing.swatch_asset_id,
      });

      const updatePayload = removeUndefinedValues(input);

      if (Object.keys(updatePayload).length > 0) {
        const { error } = await client
          .from("fabrics")
          .update(updatePayload)
          .eq("id", fabricId);

        if (error) {
          throw mapSupabaseError(error, {
            duplicateCode: "FABRIC_CONFLICT",
            duplicateMessage: "A fabric with these details already exists.",
          });
        }
      }

      return fetchFabricWithAssets(client, fabricId);
    },
    async updateSofa(sofaId, input) {
      const existing = await fetchSofaWithTags(client, sofaId);

      if (!existing) {
        return null;
      }

      if (existing.lifecycle_state !== "draft") {
        if (existing.lifecycle_state === "published") {
          const publishedUpdate = buildPublishedSofaLiveUpdatePayload(
            existing,
            input,
          );

          if (!publishedUpdate.ok) {
            throw new AdminCatalogOperationError({
              code: "SOFA_CONFLICT",
              details: {
                fields: publishedUpdate.fields,
              },
              message:
                "Only price can be changed while the sofa is published. Unpublish the sofa to edit other basics.",
              status: 409,
            });
          }

          if (Object.keys(publishedUpdate.value).length > 0) {
            const { error } = await client
              .from("sofas")
              .update(publishedUpdate.value)
              .eq("id", sofaId);

            if (error) {
              throw mapSupabaseError(error);
            }
          }

          return fetchSofaWithTags(client, sofaId);
        }

        throw new AdminCatalogOperationError({
          code: "SOFA_CONFLICT",
          message: "Only draft sofas can be edited in this API slice.",
          status: 409,
        });
      }

      if (input.tag_ids) {
        await verifyTagsExist(client, input.tag_ids);
      }

      const { tag_ids: tagIds, ...sofaInput } = input;
      const updatePayload = removeUndefinedValues(sofaInput);

      if (Object.keys(updatePayload).length > 0) {
        const { error } = await client
          .from("sofas")
          .update(updatePayload)
          .eq("id", sofaId);

        if (error) {
          throw mapSupabaseError(error);
        }
      }

      if (tagIds) {
        await replaceSofaTags(client, sofaId, tagIds);
      }

      return fetchSofaWithTags(client, sofaId);
    },
    async updateSofaFabric(sofaId, fabricId, input) {
      const existing = await fetchSofaFabricAssignment(
        client,
        sofaId,
        fabricId,
      );

      if (!existing) {
        return {
          code: "SOFA_FABRIC_NOT_FOUND",
          message: "Sofa fabric assignment was not found.",
          status: 404,
        };
      }

      const relationError = await validateSofaFabricRelation(client, {
        allowArchivedExistingAssignment: true,
        fabricId,
        sofaId,
      });

      if (relationError) {
        return relationError;
      }

      if (input.public_order !== null) {
        const orderError = await validateSofaFabricPublicOrder(client, {
          fabricId,
          publicOrder: input.public_order,
          sofaId,
        });

        if (orderError) {
          return orderError;
        }
      }

      const { error } = await client
        .from("sofa_fabrics")
        .update({
          public_order: input.public_order,
        })
        .eq("sofa_id", sofaId)
        .eq("fabric_id", fabricId);

      if (error) {
        return mapSofaFabricMutationError(error);
      }

      return (
        (await fetchSofaFabricAssignment(client, sofaId, fabricId)) ?? {
          code: "SOFA_FABRIC_NOT_FOUND",
          message: "Sofa fabric assignment was not found.",
          status: 404,
        }
      );
    },
    async updateTag(tagId, input) {
      const { data, error } = await client
        .from("public_tags")
        .update(input)
        .eq("id", tagId)
        .select(TAG_SELECT)
        .maybeSingle();

      if (error) {
        throw mapSupabaseError(error, {
          duplicateCode: "TAG_CONFLICT",
          duplicateMessage: "A tag with this label or slug already exists.",
        });
      }

      return data as AdminTagRecord | null;
    },
    async updateVisualMatrixColumn(columnId, input) {
      const existing = await fetchVisualMatrixColumn(client, columnId);

      if (!existing || existing.deleted_at) {
        return {
          code: "VISUAL_MATRIX_COLUMN_NOT_FOUND",
          message: "Visual matrix column was not found.",
          status: 404,
        };
      }

      const sofa = await fetchSofaLifecycle(client, existing.sofa_id);

      if (sofa?.lifecycle_state !== "draft") {
        return {
          code: "SOFA_CONFLICT",
          message: "Only draft sofa visual matrix columns can be edited.",
          status: 409,
        };
      }

      const { source_original_fabric_id: sourceOriginalFabricId, ...columnInput } =
        input;
      const updatePayload = removeUndefinedValues(columnInput);

      if (sourceOriginalFabricId !== undefined) {
        const { error } = await client.rpc(
          "admin_update_visual_matrix_column_source_fabric",
          {
            p_admin_label: input.admin_label ?? null,
            p_column_id: columnId,
            p_public_label: input.public_label ?? null,
            p_sequence: input.sequence ?? null,
            p_source_original_fabric_id: sourceOriginalFabricId,
            p_update_admin_label: Object.prototype.hasOwnProperty.call(
              input,
              "admin_label",
            ),
            p_update_public_label: Object.prototype.hasOwnProperty.call(
              input,
              "public_label",
            ),
            p_update_sequence: Object.prototype.hasOwnProperty.call(
              input,
              "sequence",
            ),
          },
        );

        if (error) {
          return mapVisualMatrixColumnSourceFabricMutationError(error);
        }
      } else if (Object.keys(updatePayload).length > 0) {
        const { error } = await client
          .from("visual_matrix_columns")
          .update(updatePayload)
          .eq("id", columnId);

        if (error) {
          return mapVisualMatrixColumnMutationError(error);
        }
      }

      const column = await fetchVisualMatrixColumn(client, columnId, env);

      if (!column || column.deleted_at) {
        return {
          code: "VISUAL_MATRIX_COLUMN_NOT_FOUND",
          message: "Visual matrix column was not found.",
          status: 404,
        };
      }

      return column;
    },
    async useRenderCandidate(candidateId) {
      const candidate = await fetchRenderCandidateById(
        client,
        candidateId,
        env,
      );

      if (!candidate) {
        return {
          code: "FABRIC_RENDER_CANDIDATE_NOT_FOUND",
          message: "Fabric render candidate was not found.",
          status: 404,
        };
      }

      const renderCell = await fetchRenderCellById(
        client,
        candidate.render_cell_id,
      );

      if (!renderCell) {
        return {
          code: "RENDER_CELL_NOT_FOUND",
          message: "Render cell was not found.",
          status: 404,
        };
      }

      const sofa = await fetchSofaLifecycle(client, renderCell.sofa_id);

      if (!canEditPrivateRenderState(sofa?.lifecycle_state)) {
        return {
          code: "SOFA_CONFLICT",
          message: "Only draft or published sofa render cells can be edited.",
          status: 409,
        };
      }

      const variantError = await requireCatalogImageVariantsForAsset(
        client,
        candidate.asset_id,
        "FABRIC_RENDER_CANDIDATE_NOT_FOUND",
        "Fabric render candidate was not found.",
        404,
      );

      if (variantError) {
        return variantError;
      }

      const now = new Date().toISOString();
      const { error: clearError } = await client
        .from("fabric_render_candidates")
        .update({
          accepted_at: null,
        })
        .eq("render_cell_id", candidate.render_cell_id);

      if (clearError) {
        throw mapSupabaseError(clearError);
      }

      const { error: acceptError } = await client
        .from("fabric_render_candidates")
        .update({
          accepted_at: now,
        })
        .eq("id", candidateId);

      if (acceptError) {
        throw mapSupabaseError(acceptError);
      }

      const { error: cellError } = await client
        .from("sofa_render_cells")
        .update({
          accepted_fabric_render_candidate_id: candidateId,
          current_private_asset_id: candidate.asset_id,
          current_public_asset_id:
            sofa?.lifecycle_state === "published"
              ? renderCell.current_public_asset_id
              : null,
          source_type: "ai_generated",
          updated_at: now,
        })
        .eq("id", candidate.render_cell_id);

      if (cellError) {
        throw mapSupabaseError(cellError);
      }

      const acceptedCandidate = await fetchRenderCandidateById(
        client,
        candidateId,
        env,
      );

      if (!acceptedCandidate) {
        return {
          code: "FABRIC_RENDER_CANDIDATE_NOT_FOUND",
          message: "Fabric render candidate was not found.",
          status: 404,
        };
      }

      return acceptedCandidate;
    },
  };
}

function canEditPrivateRenderState(lifecycleState: string | undefined): boolean {
  return lifecycleState === "draft" || lifecycleState === "published";
}

const SOFA_SELECT = [
  "id",
  "lifecycle_state",
  "archived_at",
  "internal_name",
  "public_name",
  "public_slug",
  "shopify_order_url",
  "public_description",
  "length_cm",
  "depth_cm",
  "height_cm",
  "price_cents",
  "price_currency",
  "footprint_type",
  "footprint_measurements",
  "manual_public_order",
  "created_at",
  "updated_at",
].join(",");

const TAG_SELECT = "id,public_label,slug";

const FABRIC_SELECT = [
  "id",
  "lifecycle_state",
  "internal_name",
  "public_name",
  "swatch_asset_id",
  "ai_reference_asset_id",
  "is_premium",
  "archived_at",
  "created_at",
  "updated_at",
].join(",");

const STORAGE_ASSET_SELECT = [
  "id",
  "bucket_id",
  "visibility",
  "lifecycle_state",
  "asset_kind",
  "content_type",
  "byte_size",
  "width_px",
  "height_px",
  "object_path",
].join(",");

const SOFA_FABRIC_SELECT = [
  "sofa_id",
  "fabric_id",
  "public_order",
  "assigned_at",
  "updated_at",
].join(",");

const VISUAL_MATRIX_COLUMN_SELECT = [
  "id",
  "sofa_id",
  "sequence",
  "admin_label",
  "public_label",
  "current_source_photo_id",
  "deleted_at",
  "created_at",
  "updated_at",
].join(",");

const SOFA_SOURCE_PHOTO_SELECT = [
  "id",
  "sofa_id",
  "visual_matrix_column_id",
  "original_fabric_id",
  "asset_id",
  "created_at",
  "updated_at",
].join(",");

const RENDER_CELL_SELECT = [
  "id",
  "sofa_id",
  "fabric_id",
  "visual_matrix_column_id",
  "current_private_asset_id",
  "current_public_asset_id",
  "source_type",
  "source_photo_id",
  "accepted_fabric_render_candidate_id",
  "updated_at",
].join(",");

const SOFA_RENDER_EXPORT_SELECT = [
  "id",
  "sofa_id",
  "status",
  "asset_id",
  "included_render_count",
  "last_error_message",
  "expires_at",
  "completed_at",
  "created_at",
].join(",");

const FABRIC_RENDER_JOB_SELECT_FIELDS = [
  "id",
  "sofa_id",
  "fabric_id",
  "visual_matrix_column_id",
  "render_cell_id",
  "target_sofa_asset_id",
  "fabric_ai_reference_asset_id",
  "generation_mode",
  "prompt_note",
  "refinement_source_asset_id",
  "refine_prompt",
  "prompt_definition_id",
  "prompt_version",
  "prompt_version_id",
  "status",
  "attempt_count",
  "max_attempts",
  "queued_at",
  "request_id",
  "last_error_message",
  "completed_at",
  "created_at",
  "updated_at",
] as const;

const FABRIC_RENDER_JOB_SELECT = FABRIC_RENDER_JOB_SELECT_FIELDS.join(",");

const FABRIC_RENDER_JOB_LEGACY_SELECT = FABRIC_RENDER_JOB_SELECT_FIELDS.filter(
  (field) => field !== "request_id",
).join(",");

const FABRIC_RENDER_CANDIDATE_SELECT = [
  "id",
  "job_id",
  "render_cell_id",
  "asset_id",
  "generation_mode",
  "refinement_source_asset_id",
  "provider_name",
  "provider_model",
  "prompt_definition_id",
  "prompt_version",
  "prompt_version_id",
  "sofa_id",
  "fabric_id",
  "visual_matrix_column_id",
  "accepted_at",
  "created_at",
].join(",");

function validateSofaPayload(
  payload: unknown,
  options: {
    requireInternalName: boolean;
  },
): ValidationResult<Partial<SofaMutationInput>> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(payload, SOFA_FIELDS);

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const fields: string[] = [];
  const value: Partial<SofaMutationInput> = {};

  const internalName = readStringField(payload, "internal_name", {
    allowNull: false,
    required: options.requireInternalName,
  });

  if (!internalName.ok) {
    fields.push(...internalName.fields);
  } else if (internalName.present) {
    value.internal_name = internalName.value ?? "";
  }

  for (const field of [
    "public_name",
    "shopify_order_url",
    "public_description",
    "footprint_type",
  ] as const) {
    const result = readStringField(payload, field, {
      allowNull: true,
      required: false,
    });

    if (!result.ok) {
      fields.push(...result.fields);
    } else if (result.present) {
      value[field] = result.value;
    }
  }

  for (const field of ["length_cm", "depth_cm", "height_cm"] as const) {
    const result = readPositiveNumberField(payload, field, {
      integer: false,
    });

    if (!result.ok) {
      fields.push(field);
    } else if (result.present) {
      value[field] = result.value;
    }
  }

  const manualOrder = readPositiveNumberField(payload, "manual_public_order", {
    integer: true,
    zeroAllowed: true,
  });

  if (!manualOrder.ok) {
    fields.push("manual_public_order");
  } else if (manualOrder.present) {
    value.manual_public_order = manualOrder.value;
  }

  const priceCents = readPositiveNumberField(payload, "price_cents", {
    integer: true,
  });

  if (!priceCents.ok) {
    fields.push("price_cents");
  } else if (priceCents.present) {
    value.price_cents = priceCents.value;
  }

  if (Object.prototype.hasOwnProperty.call(payload, "footprint_measurements")) {
    const measurements = payload.footprint_measurements;

    if (
      measurements !== null &&
      (typeof measurements !== "object" || Array.isArray(measurements))
    ) {
      fields.push("footprint_measurements");
    } else {
      value.footprint_measurements = measurements;
    }
  }

  const tagIds = readTagIds(payload);

  if (!tagIds.ok) {
    fields.push("tag_ids");
  } else if (tagIds.present) {
    value.tag_ids = tagIds.value;
  }

  if (fields.length > 0) {
    return validationFailed([...new Set(fields)]);
  }

  return {
    ok: true,
    value,
  };
}

function buildPublishedSofaLiveUpdatePayload(
  existing: AdminSofaRecord,
  input: Partial<SofaMutationInput>,
):
  | {
      fields: string[];
      ok: false;
      value?: never;
    }
  | {
      fields?: never;
      ok: true;
      value: JsonObject;
    } {
  const { tag_ids: tagIds, ...sofaInput } = input;
  const blockedFields: string[] = [];
  const value: JsonObject = {};

  for (const [field, nextValue] of Object.entries(
    removeUndefinedValues(sofaInput),
  )) {
    if (field === "price_cents") {
      if (!sameCatalogValue(existing.price_cents ?? null, nextValue)) {
        value.price_cents = nextValue;
      }

      continue;
    }

    if (!sameCatalogValue(existing[field as keyof AdminSofaRecord], nextValue)) {
      blockedFields.push(field);
    }
  }

  if (
    tagIds &&
    !sameTagIdSet(
      (existing.tags ?? []).map((tag) => tag.id),
      tagIds,
    )
  ) {
    blockedFields.push("tag_ids");
  }

  if (blockedFields.length > 0) {
    return {
      fields: blockedFields,
      ok: false,
    };
  }

  return {
    ok: true,
    value,
  };
}

function sameTagIdSet(current: string[], next: string[]) {
  if (current.length !== next.length) {
    return false;
  }

  const currentSet = new Set(current);

  return next.every((tagId) => currentSet.has(tagId));
}

function sameCatalogValue(current: unknown, next: unknown) {
  if (Object.is(current, next)) {
    return true;
  }

  if (current === undefined && next === null) {
    return true;
  }

  if (current === null && next === undefined) {
    return true;
  }

  if (typeof current === "object" || typeof next === "object") {
    return JSON.stringify(current ?? null) === JSON.stringify(next ?? null);
  }

  return false;
}

function validateFabricPayload(
  payload: unknown,
  options: {
    requireAll: boolean;
  },
): ValidationResult<Partial<FabricMutationInput>> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(payload, FABRIC_FIELDS);

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const fields: string[] = [];
  const value: Partial<FabricMutationInput> = {};

  for (const field of ["internal_name", "public_name"] as const) {
    const result = readStringField(payload, field, {
      allowNull: false,
      required: options.requireAll,
    });

    if (!result.ok) {
      fields.push(...result.fields);
    } else if (result.present) {
      value[field] = result.value ?? "";
    }
  }

  for (const field of ["swatch_asset_id", "ai_reference_asset_id"] as const) {
    const result = readUuidField(payload, field, {
      required: options.requireAll,
    });

    if (!result.ok) {
      fields.push(field);
    } else if (result.present) {
      value[field] = result.value;
    }
  }

  const premiumResult = readBooleanField(payload, "is_premium", {
    required: options.requireAll,
  });

  if (!premiumResult.ok) {
    fields.push("is_premium");
  } else if (premiumResult.present) {
    value.is_premium = premiumResult.value;
  }

  if (fields.length > 0) {
    return validationFailed([...new Set(fields)]);
  }

  return {
    ok: true,
    value,
  };
}

function validateVisualMatrixColumnPayload(
  payload: unknown,
  options: {
    allowSourceOriginalFabricId: boolean;
    requireSequence: boolean;
  },
): ValidationResult<VisualMatrixColumnPatchInput> {
  if (!isRecord(payload)) {
    return invalidRequest("Request body must be a JSON object.");
  }

  const unsupportedFields = findUnsupportedFields(
    payload,
    options.allowSourceOriginalFabricId
      ? VISUAL_MATRIX_COLUMN_PATCH_FIELDS
      : VISUAL_MATRIX_COLUMN_CREATE_FIELDS,
  );

  if (unsupportedFields.length > 0) {
    return unsupportedField(unsupportedFields);
  }

  const fields: string[] = [];
  const value: VisualMatrixColumnPatchInput = {};
  const sequence = readPositiveNumberField(payload, "sequence", {
    integer: true,
  });

  if (
    !sequence.ok ||
    (options.requireSequence && !sequence.present) ||
    (sequence.present && sequence.value === null)
  ) {
    fields.push("sequence");
  } else if (sequence.present && sequence.value !== null) {
    value.sequence = sequence.value;
  }

  for (const field of ["admin_label", "public_label"] as const) {
    const result = readStringField(payload, field, {
      allowNull: true,
      required: false,
    });

    if (!result.ok) {
      fields.push(...result.fields);
    } else if (result.present) {
      value[field] = result.value;
    }
  }

  const sourceOriginalFabricId = readUuidField(
    payload,
    "source_original_fabric_id",
    {
      required: false,
    },
  );

  if (!sourceOriginalFabricId.ok) {
    fields.push("source_original_fabric_id");
  } else if (sourceOriginalFabricId.present) {
    value.source_original_fabric_id = sourceOriginalFabricId.value;
  }

  if (fields.length > 0) {
    return validationFailed([...new Set(fields)]);
  }

  return {
    ok: true,
    value,
  };
}

function findUnsupportedFields(
  payload: JsonObject,
  supportedFields: readonly string[],
) {
  return Object.keys(payload).filter(
    (field) => !supportedFields.includes(field),
  );
}

function readStringField(
  payload: JsonObject,
  field: string,
  options: {
    allowNull: boolean;
    required: boolean;
  },
):
  | {
      ok: false;
      fields: string[];
    }
  | {
      ok: true;
      present: false;
      value?: never;
    }
  | {
      ok: true;
      present: true;
      value: string | null;
    } {
  if (!Object.prototype.hasOwnProperty.call(payload, field)) {
    if (options.required) {
      return {
        fields: [field],
        ok: false,
      };
    }

    return {
      ok: true,
      present: false,
    };
  }

  const value = payload[field];

  if (value === null && options.allowNull) {
    return {
      ok: true,
      present: true,
      value: null,
    };
  }

  if (typeof value !== "string") {
    return {
      fields: [field],
      ok: false,
    };
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return {
      fields: [field],
      ok: false,
    };
  }

  return {
    ok: true,
    present: true,
    value: trimmed,
  };
}

function readPositiveNumberField(
  payload: JsonObject,
  field: string,
  options: {
    integer: boolean;
    zeroAllowed?: boolean;
  },
):
  | {
      ok: false;
      present: true;
      value?: never;
    }
  | {
      ok: true;
      present: false;
      value?: never;
    }
  | {
      ok: true;
      present: true;
      value: number | null;
    } {
  if (!Object.prototype.hasOwnProperty.call(payload, field)) {
    return {
      ok: true,
      present: false,
    };
  }

  const value = payload[field];

  if (value === null) {
    return {
      ok: true,
      present: true,
      value: null,
    };
  }

  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    (options.integer && !Number.isInteger(value)) ||
    (options.zeroAllowed ? value < 0 : value <= 0)
  ) {
    return {
      ok: false,
      present: true,
    };
  }

  return {
    ok: true,
    present: true,
    value,
  };
}

function readUuidField(
  payload: JsonObject,
  field: string,
  options: {
    required: boolean;
  },
):
  | {
      ok: false;
      present: true;
      value?: never;
    }
  | {
      ok: true;
      present: false;
      value?: never;
    }
  | {
      ok: true;
      present: true;
      value: string;
    } {
  if (!Object.prototype.hasOwnProperty.call(payload, field)) {
    return options.required
      ? {
          ok: false,
          present: true,
        }
      : {
          ok: true,
          present: false,
        };
  }

  const value = payload[field];

  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    return {
      ok: false,
      present: true,
    };
  }

  return {
    ok: true,
    present: true,
    value,
  };
}

function readBooleanField(
  payload: JsonObject,
  field: string,
  options: {
    required: boolean;
  },
):
  | {
      ok: false;
      present: true;
      value?: never;
    }
  | {
      ok: true;
      present: false;
      value?: never;
    }
  | {
      ok: true;
      present: true;
      value: boolean;
    } {
  if (!Object.prototype.hasOwnProperty.call(payload, field)) {
    return options.required
      ? {
          ok: false,
          present: true,
        }
      : {
          ok: true,
          present: false,
        };
  }

  const value = payload[field];

  if (typeof value !== "boolean") {
    return {
      ok: false,
      present: true,
    };
  }

  return {
    ok: true,
    present: true,
    value,
  };
}

function readTagIds(payload: JsonObject):
  | {
      ok: false;
      present: true;
      value?: never;
    }
  | {
      ok: true;
      present: false;
      value?: never;
    }
  | {
      ok: true;
      present: true;
      value: string[];
    } {
  if (!Object.prototype.hasOwnProperty.call(payload, "tag_ids")) {
    return {
      ok: true,
      present: false,
    };
  }

  const value = payload.tag_ids;

  if (
    !Array.isArray(value) ||
    value.some(
      (tagId) => typeof tagId !== "string" || !UUID_PATTERN.test(tagId),
    )
  ) {
    return {
      ok: false,
      present: true,
    };
  }

  return {
    ok: true,
    present: true,
    value: [...new Set(value)],
  };
}

function invalidRequest(message: string): ValidationResult<never> {
  return {
    error: {
      code: "INVALID_REQUEST",
      details: {},
      message,
    },
    ok: false,
    status: 400,
  };
}

function unsupportedField(fields: string[]): ValidationResult<never> {
  return {
    error: {
      code: "UNSUPPORTED_FIELD",
      details: {
        fields,
      },
      message: "Request contains unsupported fields.",
    },
    ok: false,
    status: 400,
  };
}

function validationFailed(fields: string[]): ValidationResult<never> {
  return {
    error: {
      code: "VALIDATION_FAILED",
      details: {
        fields,
      },
      message: "Request fields are invalid.",
    },
    ok: false,
    status: 422,
  };
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrNull(value: unknown) {
  return typeof value === "string" ? value : null;
}

function numberOrNull(value: unknown) {
  return typeof value === "number" ? value : null;
}

function readTags(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter(isRecord)
    .map((tag) => ({
      id: stringOrNull(tag.id),
      public_label: stringOrNull(tag.public_label),
      slug: stringOrNull(tag.slug),
    }))
    .filter((tag) => tag.id && tag.public_label && tag.slug);
}

function readStringList(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((entry): entry is string => typeof entry === "string");
}

function isUploadContentTypeAllowedForPurpose(
  purpose: UploadPurpose | null,
  contentType: string,
) {
  if (!(IMAGE_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    return false;
  }

  if (!purpose) {
    return true;
  }

  if (isGenerationInputUploadPurpose(purpose)) {
    return (GENERATION_INPUT_IMAGE_CONTENT_TYPES as readonly string[]).includes(
      contentType,
    );
  }

  return true;
}

function isGenerationInputUploadPurpose(
  purpose: UploadPurpose,
): purpose is (typeof GENERATION_INPUT_UPLOAD_PURPOSES)[number] {
  return (GENERATION_INPUT_UPLOAD_PURPOSES as readonly string[]).includes(
    purpose,
  );
}

interface UploadDescriptor extends UploadCreateInput {
  bucket_id: string;
  expires_at: string;
  object_path: string;
}

function createUploadDescriptor(
  input: UploadCreateInput,
  env: NodeJS.ProcessEnv,
): UploadDescriptor {
  const assetId = randomUUID();
  const extension = extensionForContentType(input.content_type);
  const bucketId =
    input.purpose === "fabric_swatch"
      ? "catalog-public-assets"
      : "catalog-private-assets";
  const prefix = uploadObjectPrefix(input, assetId);

  return {
    ...input,
    bucket_id: bucketId,
    expires_at: new Date(Date.now() + uploadTtlMs(env)).toISOString(),
    object_path: `${prefix}.${extension}`,
  };
}

function uploadObjectPrefix(input: UploadCreateInput, assetId: string) {
  if (input.purpose === "fabric_swatch") {
    return `fabrics/pending/swatches/${assetId}`;
  }

  if (input.purpose === "fabric_ai_reference") {
    return `fabrics/pending/ai-references/${assetId}`;
  }

  if (input.purpose === "manual_render") {
    return `renders/${input.render_cell_id}/manual-renders/${assetId}`;
  }

  return `sofas/${input.sofa_id}/source-photos/${input.visual_matrix_column_id}/${assetId}`;
}

function extensionForContentType(contentType: string) {
  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  };

  return extensions[contentType] ?? "bin";
}

function uploadTtlMs(env: NodeJS.ProcessEnv) {
  const seconds = Number(env.ADMIN_UPLOAD_TTL_SECONDS ?? 60 * 60 * 2);

  return Number.isFinite(seconds) && seconds > 0
    ? seconds * 1000
    : 60 * 60 * 2 * 1000;
}

function uploadPurposeRequiresCatalogImageVariants(
  purpose: UploadCreateInput["purpose"],
) {
  return (
    purpose === "sofa_source_photo" ||
    purpose === "manual_render" ||
    purpose === "fabric_swatch"
  );
}

function cacheControlSecondsForUploadPurpose(
  purpose: UploadCreateInput["purpose"],
) {
  return purpose === "fabric_swatch"
    ? PUBLIC_CATALOG_IMAGE_CACHE_CONTROL_SECONDS
    : ADMIN_SIGNED_UPLOAD_DEFAULT_CACHE_CONTROL_SECONDS;
}

async function ensureUploadCatalogImageVariants(
  client: SupabaseCatalogClient,
  input: {
    bytes: Uint8Array;
    originalAsset: AdminStorageAssetRecord;
    purpose: UploadCreateInput["purpose"];
  },
): Promise<AdminCatalogOperationErrorData | null> {
  try {
    const sharedInput = {
      bytes: input.bytes,
      originalAsset: input.originalAsset as CatalogStorageAssetRecord,
      repository: createSupabaseCatalogImageVariantRepository(client),
      storage: createSupabaseCatalogImageVariantStorage(client),
    };

    if (input.purpose === "fabric_swatch") {
      await ensureFabricSwatchSmallVariant(sharedInput);
    } else {
      await ensureCatalogImageVariants({
        ...sharedInput,
        variantKinds: CATALOG_RENDER_IMAGE_VARIANT_KINDS,
      });
    }

    return null;
  } catch {
    await tryMarkStorageAssetDeleted(client, input.originalAsset.id);

    return {
      code: "UPLOAD_VARIANTS_FAILED",
      message: "Image preview variants could not be created.",
      status: 500,
    };
  }
}

async function requireCatalogImageVariantsForAsset(
  client: SupabaseCatalogClient,
  assetId: string,
  code: AdminCatalogErrorCode,
  message: string,
  status: AdminCatalogErrorStatus,
): Promise<AdminCatalogOperationErrorData | null> {
  const repository = createSupabaseCatalogImageVariantRepository(client);

  try {
    await Promise.all([
      resolveCatalogImageDeliveryAsset({
        originalAssetId: assetId,
        repository,
        variant: "small",
      }),
      resolveCatalogImageDeliveryAsset({
        originalAssetId: assetId,
        repository,
        variant: "medium",
      }),
    ]);

    return null;
  } catch {
    return {
      code,
      message,
      status,
    };
  }
}

function createSupabaseCatalogImageVariantRepository(
  client: SupabaseCatalogClient,
): CatalogImageVariantRepository {
  return {
    async findActiveVariantAsset(originalAssetId, variantKind) {
      const { data, error } = await client
        .from("storage_asset_variants")
        .select("variant_asset_id")
        .eq("original_asset_id", originalAssetId)
        .eq("variant_kind", variantKind)
        .maybeSingle();

      if (error) {
        throw mapSupabaseError(error);
      }

      if (!data || typeof data.variant_asset_id !== "string") {
        return null;
      }

      const variantAsset = (
        await fetchAssetsByIds(client, [data.variant_asset_id])
      ).get(data.variant_asset_id);

      return variantAsset?.lifecycle_state === "active"
        ? (variantAsset as CatalogStorageAssetRecord)
        : null;
    },
    async findStorageAssetById(assetId) {
      return (
        ((await fetchAssetsByIds(client, [assetId])).get(assetId) as
          | CatalogStorageAssetRecord
          | undefined) ?? null
      );
    },
    async insertStorageAsset(asset) {
      const { error } = await client.from("storage_assets").insert(asset);

      if (error) {
        throw mapSupabaseError(error);
      }
    },
    async upsertVariantLink(input) {
      const { error } = await client.from("storage_asset_variants").upsert({
        generation_kind: input.generationKind,
        original_asset_id: input.originalAssetId,
        variant_asset_id: input.variantAssetId,
        variant_kind: input.variantKind,
      });

      if (error) {
        throw mapSupabaseError(error);
      }
    },
  };
}

function createSupabaseCatalogImageVariantStorage(
  client: SupabaseCatalogClient,
): CatalogImageVariantStorage {
  return {
    async removeObjects(input) {
      const { error } = await client.storage
        .from(input.bucketId)
        .remove(input.objectPaths);

      if (error) {
        throw mapSupabaseError(error);
      }
    },
    async uploadObject(input) {
      const { error } = await client.storage
        .from(input.bucketId)
        .upload(input.objectPath, input.body, {
          ...(input.cacheControl ? { cacheControl: input.cacheControl } : {}),
          contentType: input.contentType,
          upsert: true,
        });

      if (error) {
        throw mapSupabaseError(error);
      }
    },
  };
}

async function tryMarkStorageAssetDeleted(
  client: SupabaseCatalogClient,
  assetId: string,
) {
  try {
    await client
      .from("storage_assets")
      .update({
        deleted_at: new Date().toISOString(),
        lifecycle_state: "deleted",
      })
      .eq("id", assetId);
  } catch {
    // The upload response must stay safe even when best-effort cleanup fails.
  }
}

function signUploadDescriptor(
  descriptor: UploadDescriptor,
  env: NodeJS.ProcessEnv,
) {
  const payload = Buffer.from(JSON.stringify(descriptor)).toString("base64url");
  const signature = createHmac("sha256", uploadTokenSecret(env))
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

function readUploadDescriptor(
  uploadId: string,
  env: NodeJS.ProcessEnv,
): UploadDescriptor | null {
  const [payload, signature] = uploadId.split(".");

  if (!payload || !signature) {
    return null;
  }

  const expectedSignature = createHmac("sha256", uploadTokenSecret(env))
    .update(payload)
    .digest("base64url");

  if (!safeEqual(signature, expectedSignature)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );

    if (!isRecord(parsed)) {
      return null;
    }

    if (
      parsed.purpose !== "fabric_swatch" &&
      parsed.purpose !== "fabric_ai_reference" &&
      parsed.purpose !== "sofa_source_photo" &&
      parsed.purpose !== "manual_render"
    ) {
      return null;
    }

    if (
      typeof parsed.bucket_id !== "string" ||
      typeof parsed.object_path !== "string" ||
      typeof parsed.content_type !== "string" ||
      typeof parsed.byte_size !== "number" ||
      typeof parsed.expires_at !== "string"
    ) {
      return null;
    }

    const purpose = parsed.purpose as UploadPurpose;
    const contentType = parsed.content_type.trim().toLowerCase();

    if (!isUploadContentTypeAllowedForPurpose(purpose, contentType)) {
      return null;
    }

    if (
      parsed.purpose === "sofa_source_photo" &&
      (typeof parsed.sofa_id !== "string" ||
        typeof parsed.visual_matrix_column_id !== "string" ||
        typeof parsed.original_fabric_id !== "string")
    ) {
      return null;
    }

    if (
      parsed.purpose === "manual_render" &&
      typeof parsed.render_cell_id !== "string"
    ) {
      return null;
    }

    return {
      ...parsed,
      content_type: contentType,
      purpose,
    } as unknown as UploadDescriptor;
  } catch {
    return null;
  }
}

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  return (
    leftBuffer.byteLength === rightBuffer.byteLength &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function uploadTokenSecret(env: NodeJS.ProcessEnv) {
  return (
    env.ADMIN_UPLOAD_TOKEN_SECRET ??
    env.ADMIN_TRUSTED_DEVICE_SECRET ??
    env.SUPABASE_SERVICE_ROLE_KEY ??
    "local-admin-upload-token-secret"
  );
}

function assetKindForUploadPurpose(purpose: UploadPurpose) {
  if (purpose === "fabric_swatch") {
    return "fabric_swatch_public";
  }

  if (purpose === "fabric_ai_reference") {
    return "fabric_ai_reference";
  }

  if (purpose === "manual_render") {
    return "manual_render";
  }

  return "sofa_source_photo";
}

function readImageMetadata(bytes: Uint8Array, contentType: string) {
  if (contentType === "image/png") {
    return readPngMetadata(bytes);
  }

  if (contentType === "image/jpeg") {
    return readJpegMetadata(bytes);
  }

  if (contentType === "image/webp") {
    return readWebpMetadata(bytes);
  }

  return null;
}

function readPngMetadata(bytes: Uint8Array) {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return null;
  }

  return {
    height_px: readUint32Be(bytes, 20),
    width_px: readUint32Be(bytes, 16),
  };
}

function readJpegMetadata(bytes: Uint8Array) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;

  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    const marker = bytes[offset + 1];
    const length = readUint16Be(bytes, offset + 2);

    if (length < 2) {
      return null;
    }

    if (marker >= 0xc0 && marker <= 0xc3 && offset + 8 < bytes.length) {
      return {
        height_px: readUint16Be(bytes, offset + 5),
        width_px: readUint16Be(bytes, offset + 7),
      };
    }

    offset += 2 + length;
  }

  return null;
}

function readWebpMetadata(bytes: Uint8Array) {
  if (
    bytes.length < 30 ||
    ascii(bytes, 0, 4) !== "RIFF" ||
    ascii(bytes, 8, 4) !== "WEBP"
  ) {
    return null;
  }

  const chunkType = ascii(bytes, 12, 4);

  if (chunkType === "VP8X" && bytes.length >= 30) {
    return {
      height_px: 1 + readUint24Le(bytes, 27),
      width_px: 1 + readUint24Le(bytes, 24),
    };
  }

  if (chunkType === "VP8 " && bytes.length >= 30) {
    return {
      height_px: readUint16Le(bytes, 28) & 0x3fff,
      width_px: readUint16Le(bytes, 26) & 0x3fff,
    };
  }

  return null;
}

function readUint16Be(bytes: Uint8Array, offset: number) {
  return (bytes[offset] << 8) + bytes[offset + 1];
}

function readUint16Le(bytes: Uint8Array, offset: number) {
  return bytes[offset] + (bytes[offset + 1] << 8);
}

function readUint24Le(bytes: Uint8Array, offset: number) {
  return bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
}

function readUint32Be(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset] * 0x1000000 +
    ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
  );
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

async function fetchSofaWithTags(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const { data: sofa, error } = await client
    .from("sofas")
    .select(SOFA_SELECT)
    .eq("id", sofaId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  if (!sofa) {
    return null;
  }

  const tagMap = await fetchTagsBySofaIds(client, [sofaId]);

  return {
    ...sofa,
    tags: tagMap.get(sofaId) ?? [],
  } as AdminSofaRecord;
}

async function fetchAdminSofaPublicationReadiness(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const { data, error } = await client.rpc(
    "sofa_publication_readiness_errors",
    {
      p_sofa_id: sofaId,
    },
  );

  if (error) {
    throw mapSupabaseError(error);
  }

  const errorCodes = Array.isArray(data) ? data : [];

  if (errorCodes.includes("sofa_not_found")) {
    return null;
  }

  return {
    errors: errorCodes.map(mapReadinessError),
    ready: errorCodes.length === 0,
  };
}

async function fetchAdminRenderCoverage(
  client: SupabaseCatalogClient,
  sofaId: string,
  env: NodeJS.ProcessEnv,
) {
  const sofa = await fetchSofaLifecycle(client, sofaId);

  if (!sofa) {
    return null;
  }

  const [columns, sofaFabrics] = await Promise.all([
    fetchVisualMatrixColumns(client, sofaId),
    fetchSofaFabricAssignments(client, sofaId),
  ]);
  const ensuredRenderCells = await ensureRenderCellsForCoverage(client, {
    columns,
    sofaFabrics,
    sofaId,
  });
  const renderCells = filterRenderCellsForCoveragePairs(
    ensuredRenderCells,
    sofaFabrics,
    columns,
  );
  await markExpiredFabricRenderJobsForSofa(client, sofaId);
  const renderCellIds = renderCells.map((cell) => cell.id);
  const [jobsByCellId, candidateCountsByCellId] = await Promise.all([
    fetchLatestJobsByRenderCellIds(client, renderCellIds),
    fetchCandidateCountsByRenderCellIds(client, renderCellIds),
  ]);

  return {
    render_cells: await decorateRenderCells({
      candidateCountsByCellId,
      cells: renderCells,
      client,
      columns,
      env,
      jobsByCellId,
      sofaFabrics,
    }),
    sofa_fabrics: sofaFabrics,
    sofa_id: sofaId,
    visual_matrix_columns: columns,
  };
}

async function collectSofaRenderExportItems(
  client: SupabaseCatalogClient,
  coverage: AdminRenderCoverageRecord,
) {
  const cells = coverage.render_cells.filter(
    (cell): cell is AdminRenderCellRecord =>
      isRecord(cell) &&
      typeof cell.id === "string" &&
      typeof cell.current_private_asset_id === "string",
  );
  const privateAssetIds = cells
    .map((cell) => cell.current_private_asset_id)
    .filter((assetId): assetId is string => typeof assetId === "string");
  const assetMap = await fetchAssetsByIds(client, privateAssetIds);
  const fabricNameMap = new Map(
    coverage.sofa_fabrics
      .filter(isRecord)
      .map((assignment) => {
        const fabric = isRecord(assignment.fabric)
          ? assignment.fabric
          : null;
        const name =
          stringOrNull(fabric?.public_name) ??
          stringOrNull(fabric?.internal_name) ??
          stringOrNull(assignment.fabric_id) ??
          "fabric";

        return [stringOrNull(assignment.fabric_id), name] as const;
      })
      .filter((entry): entry is [string, string] => Boolean(entry[0])),
  );
  const columnNameMap = new Map(
    coverage.visual_matrix_columns
      .filter(isRecord)
      .map((column) => {
        const label =
          stringOrNull(column.public_label) ??
          stringOrNull(column.admin_label) ??
          stringOrNull(column.id) ??
          "view";

        return [stringOrNull(column.id), label] as const;
      })
      .filter((entry): entry is [string, string] => Boolean(entry[0])),
  );
  const items: ZipArchiveItem[] = [];

  for (const [index, cell] of cells.entries()) {
    const privateAssetId = cell.current_private_asset_id;

    if (typeof privateAssetId !== "string") {
      continue;
    }

    const asset = assetMap.get(privateAssetId);

    if (
      !asset ||
      asset.visibility !== "private" ||
      asset.lifecycle_state !== "active" ||
      asset.bucket_id !== "catalog-private-assets" ||
      !asset.object_path
    ) {
      continue;
    }

    const { data: blob, error } = await client.storage
      .from(asset.bucket_id)
      .download(asset.object_path);

    if (error || !blob) {
      throw mapSupabaseError(error ?? {});
    }

    const fabricName =
      fabricNameMap.get(cell.fabric_id) ?? cell.fabric_id ?? "fabric";
    const columnName =
      columnNameMap.get(cell.visual_matrix_column_id) ??
      cell.visual_matrix_column_id ??
      "view";
    const extension = extensionForContentType(asset.content_type);
    const fileName = [
      String(index + 1).padStart(2, "0"),
      sanitizeZipFileNameSegment(fabricName),
      sanitizeZipFileNameSegment(columnName),
    ].join("-");

    items.push({
      data: new Uint8Array(await blob.arrayBuffer()),
      name: `${fileName}.${extension}`,
    });
  }

  return items;
}

async function fetchSofaRenderExport(
  client: SupabaseCatalogClient,
  exportId: string,
) {
  const { data, error } = await client
    .from("sofa_render_exports")
    .select(SOFA_RENDER_EXPORT_SELECT)
    .eq("id", exportId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminSofaRenderExportRecord | null;
}

async function markSofaRenderExportFailed(
  client: SupabaseCatalogClient,
  input: {
    error: unknown;
    exportId: string;
  },
) {
  const message =
    input.error instanceof AdminCatalogOperationError
      ? input.error.message
      : "Unable to create ZIP export.";

  await client
    .from("sofa_render_exports")
    .update({
      completed_at: new Date().toISOString(),
      included_render_count: 0,
      last_error_message: message,
      status: "failed",
    })
    .eq("id", input.exportId);
}

function buildSofaRenderExportObjectPath(input: {
  exportId: string;
  sofaId: string;
}) {
  return `sofas/${input.sofaId}/render-exports/${input.exportId}.zip`;
}

function renderExportArtifactTtlMs(env: NodeJS.ProcessEnv) {
  const seconds = Number(env.ADMIN_RENDER_EXPORT_TTL_SECONDS ?? 60 * 60 * 24);

  return Number.isFinite(seconds) && seconds > 0
    ? seconds * 1000
    : 60 * 60 * 24 * 1000;
}

function sanitizeZipFileNameSegment(value: string) {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "item"
  );
}

interface ZipArchiveItem {
  data: Uint8Array;
  name: string;
}

function buildZipArchive(items: ZipArchiveItem[]) {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const item of items) {
    const fileName = Buffer.from(item.name, "utf8");
    const data = Buffer.from(item.data);
    const crc = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.byteLength, 18);
    localHeader.writeUInt32LE(data.byteLength, 22);
    localHeader.writeUInt16LE(fileName.byteLength, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, fileName, data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(data.byteLength, 20);
    centralHeader.writeUInt32LE(data.byteLength, 24);
    centralHeader.writeUInt16LE(fileName.byteLength, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, fileName);

    offset += localHeader.byteLength + fileName.byteLength + data.byteLength;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const localFiles = Buffer.concat(localParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(items.length, 8);
  end.writeUInt16LE(items.length, 10);
  end.writeUInt32LE(centralDirectory.byteLength, 12);
  end.writeUInt32LE(localFiles.byteLength, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([localFiles, centralDirectory, end]);
}

let crcTable: number[] | null = null;

function crc32(bytes: Uint8Array) {
  const table = crcTable ?? buildCrc32Table();
  crcTable = table;
  let crc = 0xffffffff;

  for (const byte of bytes) {
    crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function buildCrc32Table() {
  return Array.from({ length: 256 }, (_value, index) => {
    let value = index;

    for (let bit = 0; bit < 8; bit += 1) {
      value =
        value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }

    return value >>> 0;
  });
}

async function markExpiredFabricRenderJobsForSofa(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const now = new Date().toISOString();
  const { error } = await client
    .from("fabric_render_jobs")
    .update({
      claimed_by: null,
      claim_expires_at: null,
      completed_at: now,
      last_error_message: "Worker claim expired before manual resume",
      status: "failed",
      updated_at: now,
    })
    .eq("sofa_id", sofaId)
    .eq("status", "processing")
    .lt("claim_expires_at", now);

  if (error) {
    throw mapSupabaseError(error);
  }
}

async function fetchFabricWithAssets(
  client: SupabaseCatalogClient,
  fabricId: string,
) {
  const { data: fabric, error } = await client
    .from("fabrics")
    .select(FABRIC_SELECT)
    .eq("id", fabricId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  if (!fabric) {
    return null;
  }

  const [fabricWithAssets] = await attachAssetsToFabrics(client, [fabric]);

  return fabricWithAssets ?? null;
}

async function attachAssetsToFabrics(
  client: SupabaseCatalogClient,
  fabrics: JsonObject[],
) {
  const assetIds = [
    ...new Set(
      fabrics
        .flatMap((fabric) => [
          fabric.swatch_asset_id,
          fabric.ai_reference_asset_id,
        ])
        .filter((id): id is string => typeof id === "string"),
    ),
  ];
  const assetMap = await fetchAssetsByIds(client, assetIds);

  return fabrics.map(
    (fabric) =>
      ({
        ...fabric,
        ai_reference_asset:
          typeof fabric.ai_reference_asset_id === "string"
            ? (assetMap.get(fabric.ai_reference_asset_id) ?? null)
            : null,
        swatch_asset:
          typeof fabric.swatch_asset_id === "string"
            ? (assetMap.get(fabric.swatch_asset_id) ?? null)
            : null,
      }) as AdminFabricRecord,
  );
}

async function fetchAssetsByIds(
  client: SupabaseCatalogClient,
  assetIds: string[],
) {
  const assetMap = new Map<string, AdminStorageAssetRecord>();

  if (assetIds.length === 0) {
    return assetMap;
  }

  const { data, error } = await client
    .from("storage_assets")
    .select(STORAGE_ASSET_SELECT)
    .in("id", assetIds);

  if (error) {
    throw mapSupabaseError(error);
  }

  for (const asset of data ?? []) {
    if (typeof asset.id === "string") {
      assetMap.set(asset.id, asset as AdminStorageAssetRecord);
    }
  }

  return assetMap;
}

async function fetchVisualMatrixColumns(
  client: SupabaseCatalogClient,
  sofaId: string,
  env?: NodeJS.ProcessEnv,
) {
  const { data, error } = await client
    .from("visual_matrix_columns")
    .select(VISUAL_MATRIX_COLUMN_SELECT)
    .eq("sofa_id", sofaId)
    .is("deleted_at", null)
    .order("sequence", {
      ascending: true,
    });

  if (error) {
    throw mapSupabaseError(error);
  }

  return attachSourcePhotosToColumns(client, data ?? []);
}

async function fetchVisualMatrixColumn(
  client: SupabaseCatalogClient,
  columnId: string,
  env?: NodeJS.ProcessEnv,
) {
  const { data, error } = await client
    .from("visual_matrix_columns")
    .select(VISUAL_MATRIX_COLUMN_SELECT)
    .eq("id", columnId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  if (!data) {
    return null;
  }

  const [column] = await attachSourcePhotosToColumns(client, [data]);

  return column ?? null;
}

async function attachSourcePhotosToColumns(
  client: SupabaseCatalogClient,
  columns: JsonObject[],
) {
  const sourcePhotoIds = columns
    .map((column) => column.current_source_photo_id)
    .filter((id: unknown): id is string => typeof id === "string");
  const sourcePhotoMap = await fetchSourcePhotosByIds(
    client,
    sourcePhotoIds,
  );

  return columns.map(
    (column) =>
      ({
        ...column,
        current_source_photo:
          typeof column.current_source_photo_id === "string"
            ? (sourcePhotoMap.get(column.current_source_photo_id) ?? null)
            : null,
      }) as AdminVisualMatrixColumnRecord,
  );
}

async function fetchSourcePhotosByIds(
  client: SupabaseCatalogClient,
  sourcePhotoIds: string[],
) {
  const sourcePhotoMap = new Map<string, AdminSofaSourcePhotoRecord>();

  if (sourcePhotoIds.length === 0) {
    return sourcePhotoMap;
  }

  const { data, error } = await client
    .from("sofa_source_photos")
    .select(SOFA_SOURCE_PHOTO_SELECT)
    .in("id", [...new Set(sourcePhotoIds)]);

  if (error) {
    throw mapSupabaseError(error);
  }

  const assetIds = (data ?? [])
    .map((sourcePhoto: JsonObject) => sourcePhoto.asset_id)
    .filter((id: unknown): id is string => typeof id === "string");
  const assetMap = await fetchAssetsByIds(client, assetIds);

  await Promise.all(
    (data ?? []).map(async (sourcePhoto: JsonObject) => {
      if (typeof sourcePhoto.id === "string") {
        const asset =
          typeof sourcePhoto.asset_id === "string"
            ? (assetMap.get(sourcePhoto.asset_id) ?? null)
            : null;
        sourcePhotoMap.set(sourcePhoto.id, {
          ...sourcePhoto,
          asset,
          preview_url: null,
        } as AdminSofaSourcePhotoRecord);
      }
    }),
  );

  return sourcePhotoMap;
}

async function verifyFabricAssets(
  client: SupabaseCatalogClient,
  input: FabricMutationInput,
) {
  const assetMap = await fetchAssetsByIds(client, [
    input.swatch_asset_id,
    input.ai_reference_asset_id,
  ]);
  const swatchAsset = assetMap.get(input.swatch_asset_id);
  const aiReferenceAsset = assetMap.get(input.ai_reference_asset_id);
  const invalidFields: string[] = [];

  if (
    !swatchAsset ||
    swatchAsset.lifecycle_state !== "active" ||
    swatchAsset.asset_kind !== "fabric_swatch_public" ||
    swatchAsset.visibility !== "public" ||
    swatchAsset.bucket_id !== "catalog-public-assets"
  ) {
    invalidFields.push("swatch_asset_id");
  }

  if (
    !aiReferenceAsset ||
    aiReferenceAsset.lifecycle_state !== "active" ||
    aiReferenceAsset.asset_kind !== "fabric_ai_reference" ||
    aiReferenceAsset.visibility !== "private" ||
    aiReferenceAsset.bucket_id !== "catalog-private-assets"
  ) {
    invalidFields.push("ai_reference_asset_id");
  }

  if (invalidFields.length > 0) {
    throw new AdminCatalogOperationError({
      code: "FABRIC_NOT_FOUND",
      details: {
        fields: invalidFields,
      },
      message: "One or more fabric assets were not found.",
      status: 422,
    });
  }
}

async function validateSourcePhotoUploadContext(
  client: SupabaseCatalogClient,
  descriptor: UploadDescriptor,
): Promise<AdminCatalogOperationErrorData | null> {
  if (
    !descriptor.sofa_id ||
    !descriptor.visual_matrix_column_id ||
    !descriptor.original_fabric_id
  ) {
    return {
      code: "UPLOAD_NOT_FOUND",
      message: "Upload was not found.",
      status: 404,
    };
  }

  const [sofa, column, assignment] = await Promise.all([
    fetchSofaLifecycle(client, descriptor.sofa_id),
    fetchVisualMatrixColumn(client, descriptor.visual_matrix_column_id),
    fetchSofaFabricAssignment(
      client,
      descriptor.sofa_id,
      descriptor.original_fabric_id,
    ),
  ]);

  if (!sofa) {
    return {
      code: "SOFA_NOT_FOUND",
      message: "Sofa was not found.",
      status: 404,
    };
  }

  if (sofa.lifecycle_state !== "draft") {
    return {
      code: "SOFA_CONFLICT",
      message: "Only draft sofas can accept source photos in this API slice.",
      status: 409,
    };
  }

  if (!column || column.deleted_at || column.sofa_id !== descriptor.sofa_id) {
    return {
      code: "VISUAL_MATRIX_COLUMN_NOT_FOUND",
      message: "Visual matrix column was not found.",
      status: 404,
    };
  }

  if (!assignment) {
    return {
      code: "SOFA_FABRIC_NOT_FOUND",
      message: "Sofa fabric assignment was not found.",
      status: 404,
    };
  }

  return null;
}

async function validateManualRenderUploadContext(
  client: SupabaseCatalogClient,
  descriptor: UploadDescriptor,
): Promise<AdminCatalogOperationErrorData | null> {
  if (!descriptor.render_cell_id) {
    return {
      code: "UPLOAD_NOT_FOUND",
      message: "Upload was not found.",
      status: 404,
    };
  }

  const renderCell = await fetchRenderCellById(
    client,
    descriptor.render_cell_id,
  );

  if (!renderCell) {
    return {
      code: "RENDER_CELL_NOT_FOUND",
      message: "Render cell was not found.",
      status: 404,
    };
  }

  const sofa = await fetchSofaLifecycle(client, renderCell.sofa_id);

  if (sofa?.lifecycle_state !== "draft") {
    return {
      code: "SOFA_CONFLICT",
      message: "Only draft sofa render cells can accept manual renders.",
      status: 409,
    };
  }

  return null;
}

async function attachSourcePhotoToColumn(
  client: SupabaseCatalogClient,
  descriptor: UploadDescriptor,
  assetId: string,
) {
  const { data: sourcePhoto, error: sourcePhotoError } = await client
    .from("sofa_source_photos")
    .upsert(
      {
        asset_id: assetId,
        original_fabric_id: descriptor.original_fabric_id,
        sofa_id: descriptor.sofa_id,
        visual_matrix_column_id: descriptor.visual_matrix_column_id,
      },
      {
        onConflict: "sofa_id,visual_matrix_column_id,original_fabric_id",
      },
    )
    .select(SOFA_SOURCE_PHOTO_SELECT)
    .single();

  if (sourcePhotoError) {
    throw mapSupabaseError(sourcePhotoError);
  }

  const { error: columnError } = await client
    .from("visual_matrix_columns")
    .update({
      current_source_photo_id: sourcePhoto.id,
    })
    .eq("id", descriptor.visual_matrix_column_id);

  if (columnError) {
    throw mapSupabaseError(columnError);
  }

  await syncSourcePhotoRenderCell(
    client,
    sourcePhoto as AdminSofaSourcePhotoRecord,
  );
}

async function fetchSofaLifecycle(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const { data, error } = await client
    .from("sofas")
    .select("id,lifecycle_state")
    .eq("id", sofaId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as { id: string; lifecycle_state: string } | null;
}

async function fetchFabricLifecycle(
  client: SupabaseCatalogClient,
  fabricId: string,
) {
  const { data, error } = await client
    .from("fabrics")
    .select("id,lifecycle_state")
    .eq("id", fabricId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as { id: string; lifecycle_state: string } | null;
}

async function validateSofaFabricRelation(
  client: SupabaseCatalogClient,
  input: {
    allowArchivedExistingAssignment: boolean;
    fabricId: string;
    sofaId: string;
  },
): Promise<AdminCatalogOperationErrorData | null> {
  const [sofa, fabric] = await Promise.all([
    fetchSofaLifecycle(client, input.sofaId),
    fetchFabricLifecycle(client, input.fabricId),
  ]);

  if (!sofa) {
    return {
      code: "SOFA_NOT_FOUND",
      message: "Sofa was not found.",
      status: 404,
    };
  }

  if (sofa.lifecycle_state !== "draft") {
    return {
      code: "SOFA_CONFLICT",
      message: "Only draft sofa fabric assignments can be edited.",
      status: 409,
    };
  }

  if (!fabric) {
    return {
      code: "FABRIC_NOT_FOUND",
      message: "Fabric was not found.",
      status: 404,
    };
  }

  if (
    fabric.lifecycle_state === "archived" &&
    !input.allowArchivedExistingAssignment
  ) {
    return {
      code: "FABRIC_ARCHIVED",
      message: "Archived fabrics cannot be assigned to sofas.",
      status: 409,
    };
  }

  return null;
}

async function validateSofaFabricPublicOrder(
  client: SupabaseCatalogClient,
  input: {
    fabricId: string;
    publicOrder: number;
    sofaId: string;
  },
): Promise<AdminCatalogOperationErrorData | null> {
  const { data, error } = await client
    .from("sofa_fabrics")
    .select("fabric_id")
    .eq("sofa_id", input.sofaId)
    .eq("public_order", input.publicOrder)
    .neq("fabric_id", input.fabricId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  if (data) {
    return {
      code: "SOFA_FABRIC_ORDER_CONFLICT",
      message: "Another fabric already uses this public order.",
      status: 409,
    };
  }

  return null;
}

async function fetchSofaFabricAssignments(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const { data, error } = await client
    .from("sofa_fabrics")
    .select(SOFA_FABRIC_SELECT)
    .eq("sofa_id", sofaId)
    .order("public_order", {
      ascending: true,
      nullsFirst: false,
    })
    .order("assigned_at", {
      ascending: true,
    });

  if (error) {
    throw mapSupabaseError(error);
  }

  return attachFabricsToAssignments(client, data ?? []);
}

async function fetchSofaFabricAssignment(
  client: SupabaseCatalogClient,
  sofaId: string,
  fabricId: string,
) {
  const { data, error } = await client
    .from("sofa_fabrics")
    .select(SOFA_FABRIC_SELECT)
    .eq("sofa_id", sofaId)
    .eq("fabric_id", fabricId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  if (!data) {
    return null;
  }

  const [assignment] = await attachFabricsToAssignments(client, [data]);

  return assignment ?? null;
}

async function attachFabricsToAssignments(
  client: SupabaseCatalogClient,
  assignments: JsonObject[],
) {
  const fabricIds = assignments
    .map((assignment) => assignment.fabric_id)
    .filter((id): id is string => typeof id === "string");
  const fabrics = await fetchFabricsByIds(client, fabricIds);

  return assignments.map(
    (assignment) =>
      ({
        ...assignment,
        fabric:
          typeof assignment.fabric_id === "string"
            ? (fabrics.get(assignment.fabric_id) ?? null)
            : null,
      }) as AdminSofaFabricRecord,
  );
}

async function fetchFabricsByIds(
  client: SupabaseCatalogClient,
  fabricIds: string[],
) {
  const fabricMap = new Map<string, AdminFabricRecord>();

  if (fabricIds.length === 0) {
    return fabricMap;
  }

  const { data, error } = await client
    .from("fabrics")
    .select(FABRIC_SELECT)
    .in("id", [...new Set(fabricIds)]);

  if (error) {
    throw mapSupabaseError(error);
  }

  const fabrics = await attachAssetsToFabrics(client, data ?? []);

  for (const fabric of fabrics) {
    fabricMap.set(fabric.id, fabric);
  }

  return fabricMap;
}

async function ensureRenderCellsForCoverage(
  client: SupabaseCatalogClient,
  input: {
    columns: AdminVisualMatrixColumnRecord[];
    sofaFabrics: AdminSofaFabricRecord[];
    sofaId: string;
  },
) {
  if (input.columns.length === 0 || input.sofaFabrics.length === 0) {
    return [];
  }

  const existingCells = await fetchRenderCellsForSofa(client, input.sofaId);
  const existingCellByKey = new Map(
    existingCells.map((cell) => [
      renderCellKey(cell.fabric_id, cell.visual_matrix_column_id),
      cell,
    ]),
  );
  const existingKeys = new Set(
    existingCells.map((cell) =>
      renderCellKey(cell.fabric_id, cell.visual_matrix_column_id),
    ),
  );
  const missingCells: JsonObject[] = [];
  const sourcePhotoCellsToSync: AdminSofaSourcePhotoRecord[] = [];

  for (const sofaFabric of input.sofaFabrics) {
    for (const column of input.columns) {
      const key = renderCellKey(sofaFabric.fabric_id, column.id);
      const sourcePhoto = sourcePhotoForColumn(column);
      const sourcePhotoMatchesFabric =
        sourcePhoto?.original_fabric_id === sofaFabric.fabric_id;

      if (existingKeys.has(key)) {
        const existingCell = existingCellByKey.get(key);

        if (
          sourcePhotoMatchesFabric &&
          existingCell &&
          !isSourcePhotoSatisfiedRenderCell(existingCell, column)
        ) {
          sourcePhotoCellsToSync.push(sourcePhoto);
        }

        continue;
      }

      missingCells.push({
        current_private_asset_id: sourcePhotoMatchesFabric
          ? sourcePhoto.asset_id
          : null,
        fabric_id: sofaFabric.fabric_id,
        sofa_id: input.sofaId,
        source_photo_id: sourcePhotoMatchesFabric ? sourcePhoto.id : null,
        source_type: sourcePhotoMatchesFabric ? "source_photo" : "ai_generated",
        visual_matrix_column_id: column.id,
      });
    }
  }

  if (missingCells.length > 0) {
    const { error } = await client
      .from("sofa_render_cells")
      .insert(missingCells);

    if (error && error.code !== "23505") {
      throw mapSupabaseError(error);
    }
  }

  for (const sourcePhoto of sourcePhotoCellsToSync) {
    await syncSourcePhotoRenderCell(client, sourcePhoto);
  }

  return fetchRenderCellsForSofa(client, input.sofaId);
}

async function fetchRenderCellsForSofa(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const { data, error } = await client
    .from("sofa_render_cells")
    .select(RENDER_CELL_SELECT)
    .eq("sofa_id", sofaId);

  if (error) {
    throw mapSupabaseError(error);
  }

  return (data ?? []) as AdminRenderCellRecord[];
}

async function fetchRenderCellById(
  client: SupabaseCatalogClient,
  renderCellId: string,
) {
  const { data, error } = await client
    .from("sofa_render_cells")
    .select(RENDER_CELL_SELECT)
    .eq("id", renderCellId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminRenderCellRecord | null;
}

async function fetchRenderCellForPair(
  client: SupabaseCatalogClient,
  input: {
    fabricId: string;
    sofaId: string;
    visualMatrixColumnId: string;
  },
) {
  const { data, error } = await client
    .from("sofa_render_cells")
    .select(RENDER_CELL_SELECT)
    .eq("sofa_id", input.sofaId)
    .eq("fabric_id", input.fabricId)
    .eq("visual_matrix_column_id", input.visualMatrixColumnId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminRenderCellRecord | null;
}

async function fetchLatestJobsByRenderCellIds(
  client: SupabaseCatalogClient,
  renderCellIds: string[],
) {
  const jobMap = new Map<string, AdminFabricRenderJobRecord>();

  if (renderCellIds.length === 0) {
    return jobMap;
  }

  let { data, error } = await client
    .from("fabric_render_jobs")
    .select(FABRIC_RENDER_JOB_SELECT)
    .in("render_cell_id", [...new Set(renderCellIds)])
    .order("created_at", {
      ascending: false,
    });

  if (isMissingFabricRenderJobRequestIdColumnError(error)) {
    const retry = await client
      .from("fabric_render_jobs")
      .select(FABRIC_RENDER_JOB_LEGACY_SELECT)
      .in("render_cell_id", [...new Set(renderCellIds)])
      .order("created_at", {
        ascending: false,
      });

    data = retry.data;
    error = retry.error;
  }

  if (error) {
    throw mapSupabaseError(error);
  }

  for (const job of data ?? []) {
    if (
      typeof job.render_cell_id === "string" &&
      !jobMap.has(job.render_cell_id)
    ) {
      jobMap.set(job.render_cell_id, job as AdminFabricRenderJobRecord);
    }
  }

  return jobMap;
}

export function isMissingFabricRenderJobRequestIdColumnError(
  error: {
    code?: string;
    message?: string;
  } | null,
) {
  return Boolean(
    error?.code === "42703" &&
    error.message?.includes("fabric_render_jobs.request_id"),
  );
}

async function fetchFabricRenderJob(
  client: SupabaseCatalogClient,
  jobId: string,
) {
  const { data, error } = await client
    .from("fabric_render_jobs")
    .select(FABRIC_RENDER_JOB_SELECT)
    .eq("id", jobId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminFabricRenderJobRecord | null;
}

async function fetchQueuedFabricRenderRequestIds(
  client: SupabaseCatalogClient,
  input: FabricRenderResumeInput,
): Promise<string[]> {
  let query = client
    .from("fabric_render_jobs")
    .select("request_id")
    .eq("status", "queued");

  if (input.request_id !== null && input.request_id !== undefined) {
    query = query.eq("request_id", input.request_id);
  } else if (input.sofa_id !== null && input.sofa_id !== undefined) {
    query = query.eq("sofa_id", input.sofa_id);
  } else {
    return [];
  }

  const { data, error } = await query;

  if (error) {
    throw mapSupabaseError(error);
  }

  return [
    ...new Set<string>(
      (data ?? [])
        .map((job: JsonObject) => job.request_id)
        .filter(
          (requestId: unknown): requestId is string =>
            typeof requestId === "string",
        ),
    ),
  ];
}

async function fetchQueuedFabricRenderJobForCell(
  client: SupabaseCatalogClient,
  renderCellId: string,
) {
  const { data, error } = await client
    .from("fabric_render_jobs")
    .select(FABRIC_RENDER_JOB_SELECT)
    .eq("render_cell_id", renderCellId)
    .eq("status", "queued")
    .order("queued_at", {
      ascending: true,
      nullsFirst: true,
    })
    .order("created_at", {
      ascending: true,
    })
    .order("id", {
      ascending: true,
    })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminFabricRenderJobRecord | null;
}

async function fetchProcessingFabricRenderJobForSofa(
  client: SupabaseCatalogClient,
  sofaId: string,
) {
  const { data, error } = await client
    .from("fabric_render_jobs")
    .select("id")
    .eq("sofa_id", sofaId)
    .eq("status", "processing")
    .order("last_attempt_started_at", {
      ascending: true,
    })
    .order("created_at", {
      ascending: true,
    })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as JsonObject | null;
}

async function fetchCandidateCountsByRenderCellIds(
  client: SupabaseCatalogClient,
  renderCellIds: string[],
) {
  const countMap = new Map<string, number>();

  if (renderCellIds.length === 0) {
    return countMap;
  }

  const { data, error } = await client
    .from("fabric_render_candidates")
    .select("render_cell_id")
    .in("render_cell_id", [...new Set(renderCellIds)]);

  if (error) {
    throw mapSupabaseError(error);
  }

  for (const candidate of data ?? []) {
    if (typeof candidate.render_cell_id === "string") {
      countMap.set(
        candidate.render_cell_id,
        (countMap.get(candidate.render_cell_id) ?? 0) + 1,
      );
    }
  }

  return countMap;
}

async function fetchRenderCandidatesForCell(
  client: SupabaseCatalogClient,
  renderCellId: string,
  env: NodeJS.ProcessEnv,
) {
  const renderCell = await fetchRenderCellById(client, renderCellId);

  if (!renderCell) {
    return null;
  }

  const { data, error } = await client
    .from("fabric_render_candidates")
    .select(FABRIC_RENDER_CANDIDATE_SELECT)
    .eq("render_cell_id", renderCellId)
    .order("created_at", {
      ascending: false,
    });

  if (error) {
    throw mapSupabaseError(error);
  }

  return attachAssetsAndPreviewUrlsToCandidates(
    client,
    (data ?? []) as AdminFabricRenderCandidateRecord[],
    renderCell,
    env,
  );
}

async function fetchRenderCandidateForAsset(
  client: SupabaseCatalogClient,
  input: {
    assetId: string;
    renderCellId: string;
  },
) {
  const { data, error } = await client
    .from("fabric_render_candidates")
    .select(FABRIC_RENDER_CANDIDATE_SELECT)
    .eq("render_cell_id", input.renderCellId)
    .eq("asset_id", input.assetId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminFabricRenderCandidateRecord | null;
}

async function fetchRenderCandidateById(
  client: SupabaseCatalogClient,
  candidateId: string,
  env: NodeJS.ProcessEnv,
) {
  const { data, error } = await client
    .from("fabric_render_candidates")
    .select(FABRIC_RENDER_CANDIDATE_SELECT)
    .eq("id", candidateId)
    .maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  if (!data) {
    return null;
  }

  const renderCell = await fetchRenderCellById(
    client,
    data.render_cell_id as string,
  );

  if (!renderCell) {
    return null;
  }

  const [candidate] = await attachAssetsAndPreviewUrlsToCandidates(
    client,
    [data as AdminFabricRenderCandidateRecord],
    renderCell,
    env,
  );

  return candidate ?? null;
}

async function attachAssetsAndPreviewUrlsToCandidates(
  client: SupabaseCatalogClient,
  candidates: AdminFabricRenderCandidateRecord[],
  renderCell: AdminRenderCellRecord,
  env: NodeJS.ProcessEnv,
) {
  void env;

  const assetIds = candidates
    .map((candidate) => candidate.asset_id)
    .filter((id): id is string => typeof id === "string");
  const assetMap = await fetchAssetsByIds(client, assetIds);

  return candidates.map((candidate) => {
    const asset = assetMap.get(candidate.asset_id) ?? null;

    return {
      ...candidate,
      asset,
      is_current:
        renderCell.accepted_fabric_render_candidate_id === candidate.id ||
        renderCell.current_private_asset_id === candidate.asset_id,
      preview_url: null,
    };
  });
}

async function createPrivateAssetSignedUrl(
  client: SupabaseCatalogClient,
  asset: AdminStorageAssetRecord,
  env: NodeJS.ProcessEnv,
) {
  if (
    asset.visibility !== "private" ||
    asset.lifecycle_state !== "active" ||
    !asset.bucket_id ||
    !asset.object_path
  ) {
    return null;
  }

  const { data, error } = await client.storage
    .from(asset.bucket_id)
    .createSignedUrl(asset.object_path, privateReviewUrlTtlSeconds(env));

  if (error || !data?.signedUrl) {
    throw mapSupabaseError(error ?? {});
  }

  return data.signedUrl as string;
}

function privateReviewUrlTtlSeconds(env: NodeJS.ProcessEnv) {
  const seconds = Number(env.ADMIN_PRIVATE_REVIEW_URL_TTL_SECONDS ?? 10 * 60);

  return Number.isFinite(seconds) && seconds > 0 ? seconds : 10 * 60;
}

type PublicationRenderAssetMapping = {
  byte_size: number;
  content_type: string;
  height_px: number;
  object_path: string;
  private_asset_id: string;
  public_asset_id: string;
  render_cell_id: string;
  variant_asset_ids: string[];
  variant_object_paths: string[];
  width_px: number;
};

type PublicRenderAssetCleanupTarget = {
  assetIds: string[];
  objectPaths: string[];
};

type ActivePublicCatalogAsset = (
  | AdminStorageAssetRecord
  | CatalogStorageAssetRecord
) & {
  bucket_id: "catalog-public-assets";
  object_path: string;
};

async function createPublicRenderAssetCopiesForPublication(
  client: SupabaseCatalogClient,
  coverage: AdminRenderCoverageRecord,
) {
  const requiredCells = publicationRenderCells(coverage);

  if (requiredCells.length === 0) {
    throw new AdminCatalogOperationError({
      code: "SOFA_CONFLICT",
      message: "Sofa has no private render coverage to publish.",
      status: 409,
    });
  }

  const privateAssetIds = requiredCells
    .map((cell) => cell.current_private_asset_id)
    .filter((assetId): assetId is string => typeof assetId === "string");
  const assetMap = await fetchAssetsByIds(client, privateAssetIds);
  const mappings: PublicationRenderAssetMapping[] = [];

  try {
    for (const cell of requiredCells) {
      const privateAssetId = cell.current_private_asset_id;
      const asset =
        typeof privateAssetId === "string"
          ? assetMap.get(privateAssetId)
          : null;

      if (
        typeof privateAssetId !== "string" ||
        !asset ||
        asset.visibility !== "private" ||
        asset.lifecycle_state !== "active" ||
        asset.bucket_id !== "catalog-private-assets" ||
        !asset.object_path ||
        !asset.width_px ||
        !asset.height_px
      ) {
        throw new AdminCatalogOperationError({
          code: "SOFA_CONFLICT",
          details: {
            render_cell_id: cell.id,
          },
          message: "Sofa has private render coverage that cannot be published.",
          status: 409,
        });
      }

      const { data: blob, error: downloadError } = await client.storage
        .from(asset.bucket_id)
        .download(asset.object_path);

      if (downloadError || !blob) {
        throw mapSupabaseError(downloadError ?? {});
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      const publicAssetId = randomUUID();
      const objectPath = buildPublicRenderAssetObjectPath({
        contentType: asset.content_type,
        publicAssetId,
        renderCellId: cell.id,
        sofaId: cell.sofa_id,
      });
      const { error: uploadError } = await client.storage
        .from("catalog-public-assets")
        .upload(objectPath, bytes, {
          cacheControl: PUBLIC_CATALOG_IMAGE_CACHE_CONTROL_SECONDS,
          contentType: asset.content_type,
          upsert: true,
        });

      if (uploadError) {
        throw mapSupabaseError(uploadError);
      }

      const publicAsset: AdminStorageAssetRecord = {
        asset_kind: "published_sofa_render",
        bucket_id: "catalog-public-assets",
        byte_size: bytes.byteLength,
        content_type: asset.content_type,
        height_px: asset.height_px,
        id: publicAssetId,
        lifecycle_state: "active",
        object_path: objectPath,
        visibility: "public",
        width_px: asset.width_px,
      };
      const mapping: PublicationRenderAssetMapping = {
        byte_size: bytes.byteLength,
        content_type: asset.content_type,
        height_px: asset.height_px,
        object_path: objectPath,
        private_asset_id: privateAssetId,
        public_asset_id: publicAssetId,
        render_cell_id: cell.id,
        variant_asset_ids: [],
        variant_object_paths: [],
        width_px: asset.width_px,
      };

      mappings.push(mapping);
      await insertPublicStorageAssetForPublication(client, publicAsset);

      const publicVariants = await ensurePublicRenderAssetVariantsForPublication(
        client,
        {
          bytes,
          originalAsset: publicAsset,
        },
      );

      mapping.variant_asset_ids = publicVariants.variant_asset_ids;
      mapping.variant_object_paths = publicVariants.variant_object_paths;
    }
  } catch (error) {
    await removeUploadedPublicRenderCopies(client, mappings);
    throw error;
  }

  return mappings;
}

async function insertPublicStorageAssetForPublication(
  client: SupabaseCatalogClient,
  publicAsset: AdminStorageAssetRecord,
) {
  const { error } = await client.from("storage_assets").upsert(publicAsset);

  if (error) {
    throw mapSupabaseError(error);
  }
}

async function ensurePublicRenderAssetVariantsForPublication(
  client: SupabaseCatalogClient,
  input: {
    bytes: Uint8Array;
    originalAsset: AdminStorageAssetRecord;
  },
) {
  const result = await ensureCatalogImageVariants({
    bytes: input.bytes,
    originalAsset: input.originalAsset as CatalogStorageAssetRecord,
    repository: createSupabaseCatalogImageVariantRepository(client),
    storage: createSupabaseCatalogImageVariantStorage(client),
  });
  const variants = Object.values(result.variants);

  return {
    variant_asset_ids: variants.map((variant) => variant.id),
    variant_object_paths: variants.map((variant) => variant.object_path),
  };
}

function publicationRenderCells(coverage: AdminRenderCoverageRecord) {
  const columns = coverage.visual_matrix_columns.filter(
    (column): column is AdminVisualMatrixColumnRecord =>
      isRecord(column) && typeof column.id === "string",
  );
  const cells = coverage.render_cells.filter(
    (cell): cell is AdminRenderCellRecord =>
      isRecord(cell) &&
      typeof cell.id === "string" &&
      typeof cell.current_private_asset_id === "string",
  );
  const cellMap = new Map(
    cells.map((cell) => [
      renderCellKey(cell.fabric_id, cell.visual_matrix_column_id),
      cell,
    ]),
  );
  const requiredCells: AdminRenderCellRecord[] = [];

  for (const assignment of coverage.sofa_fabrics) {
    if (!isRecord(assignment) || assignment.public_order === null) {
      continue;
    }

    const fabric = isRecord(assignment.fabric)
      ? (assignment.fabric as unknown as AdminFabricRecord)
      : null;

    if (fabric && fabric.lifecycle_state !== "active") {
      continue;
    }

    for (const column of columns) {
      const cell = cellMap.get(
        renderCellKey(String(assignment.fabric_id), column.id),
      );

      if (!cell) {
        throw new AdminCatalogOperationError({
          code: "SOFA_CONFLICT",
          message: "Sofa private render coverage is incomplete.",
          status: 409,
        });
      }

      requiredCells.push(cell);
    }
  }

  return requiredCells;
}

async function removeUploadedPublicRenderCopies(
  client: SupabaseCatalogClient,
  mappings: PublicationRenderAssetMapping[],
) {
  const objectPaths = mappings.flatMap((mapping) => [
    mapping.object_path,
    ...mapping.variant_object_paths,
  ]);

  if (objectPaths.length === 0) {
    return;
  }

  const assetIds = mappings.flatMap((mapping) => [
    mapping.public_asset_id,
    ...mapping.variant_asset_ids,
  ]);

  await deactivateAndRemovePublicRenderAssets(client, {
    assetIds,
    objectPaths,
  });
}

async function collectPublicRenderAssetsForSofa(
  client: SupabaseCatalogClient,
  sofaId: string,
): Promise<PublicRenderAssetCleanupTarget> {
  const { data, error } = await client
    .from("sofa_render_cells")
    .select("current_public_asset_id")
    .eq("sofa_id", sofaId);

  if (error) {
    throw mapSupabaseError(error);
  }

  const publicAssetIds = [
    ...new Set<string>(
      (data ?? []).flatMap((row: { current_public_asset_id?: unknown }) =>
        typeof row.current_public_asset_id === "string"
          ? [row.current_public_asset_id]
          : [],
      ),
    ),
  ];
  const assetMap = await fetchAssetsByIds(client, publicAssetIds);
  const repository = createSupabaseCatalogImageVariantRepository(client);
  const assetIds: string[] = [];
  const objectPaths: string[] = [];

  for (const assetId of publicAssetIds) {
    const asset = assetMap.get(assetId);

    if (!isActivePublicCatalogAsset(asset)) {
      continue;
    }

    assetIds.push(asset.id);
    objectPaths.push(asset.object_path);

    for (const variantKind of CATALOG_IMAGE_VARIANT_KINDS) {
      const variantAsset = await repository.findActiveVariantAsset(
        asset.id,
        variantKind,
      );

      if (isActivePublicCatalogAsset(variantAsset)) {
        assetIds.push(variantAsset.id);
        objectPaths.push(variantAsset.object_path);
      }
    }
  }

  return {
    assetIds: [...new Set(assetIds)],
    objectPaths: [...new Set(objectPaths)],
  };
}

async function deactivateAndRemovePublicRenderAssets(
  client: SupabaseCatalogClient,
  target: PublicRenderAssetCleanupTarget,
) {
  if (target.objectPaths.length > 0) {
    const { error } = await client.storage
      .from("catalog-public-assets")
      .remove(target.objectPaths);

    if (error) {
      throw mapSupabaseError(error);
    }
  }

  if (target.assetIds.length > 0) {
    const { error } = await client
      .from("storage_assets")
      .update({
        deleted_at: new Date().toISOString(),
        lifecycle_state: "deleted",
      })
      .in("id", target.assetIds);

    if (error) {
      throw mapSupabaseError(error);
    }
  }
}

function isActivePublicCatalogAsset(
  asset: AdminStorageAssetRecord | CatalogStorageAssetRecord | null | undefined,
) : asset is ActivePublicCatalogAsset {
  return Boolean(
    asset &&
      asset.visibility === "public" &&
      asset.bucket_id === "catalog-public-assets" &&
      asset.lifecycle_state === "active" &&
      typeof asset.object_path === "string" &&
      asset.object_path.length > 0,
  );
}

function renderCellKey(fabricId: string, visualMatrixColumnId: string) {
  return `${fabricId}:${visualMatrixColumnId}`;
}

function sourcePhotoForColumn(column?: AdminVisualMatrixColumnRecord | null) {
  return isRecord(column?.current_source_photo)
    ? (column?.current_source_photo as unknown as AdminSofaSourcePhotoRecord)
    : null;
}

function isSourcePhotoSatisfiedRenderCell(
  cell: AdminRenderCellRecord,
  column?: AdminVisualMatrixColumnRecord | null,
) {
  const sourcePhoto = sourcePhotoForColumn(column);

  return Boolean(
    sourcePhoto &&
    sourcePhoto.original_fabric_id === cell.fabric_id &&
    cell.current_private_asset_id === sourcePhoto.asset_id &&
    cell.source_photo_id === sourcePhoto.id &&
    cell.source_type === "source_photo",
  );
}

async function syncSourcePhotoRenderCell(
  client: SupabaseCatalogClient,
  sourcePhoto: AdminSofaSourcePhotoRecord,
) {
  const { error } = await client.from("sofa_render_cells").upsert(
    {
      accepted_fabric_render_candidate_id: null,
      current_private_asset_id: sourcePhoto.asset_id,
      fabric_id: sourcePhoto.original_fabric_id,
      sofa_id: sourcePhoto.sofa_id,
      source_photo_id: sourcePhoto.id,
      source_type: "source_photo",
      updated_at: new Date().toISOString(),
      visual_matrix_column_id: sourcePhoto.visual_matrix_column_id,
    },
    {
      onConflict: "sofa_id,fabric_id,visual_matrix_column_id",
    },
  );

  if (error) {
    throw mapSupabaseError(error);
  }
}

async function decorateRenderCells(input: {
  candidateCountsByCellId: Map<string, number>;
  cells: AdminRenderCellRecord[];
  client: SupabaseCatalogClient;
  columns: AdminVisualMatrixColumnRecord[];
  env: NodeJS.ProcessEnv;
  jobsByCellId: Map<string, AdminFabricRenderJobRecord>;
  sofaFabrics: AdminSofaFabricRecord[];
}) {
  const columnMap = new Map(input.columns.map((column) => [column.id, column]));
  const sofaFabricMap = new Map(
    input.sofaFabrics.map((sofaFabric) => [sofaFabric.fabric_id, sofaFabric]),
  );

  const decoratedCells = input.cells.map((cell) => {
    const column = columnMap.get(cell.visual_matrix_column_id);
    const sofaFabric = sofaFabricMap.get(cell.fabric_id);
    const fabric = isRecord(sofaFabric?.fabric)
      ? (sofaFabric?.fabric as unknown as AdminFabricRecord)
      : null;
    const latestJob = input.jobsByCellId.get(cell.id) ?? null;
    const blockers = renderCellBlockers({
      cell,
      column,
      fabric,
      latestJob,
    });

    return {
      ...cell,
      blockers,
      can_generate_initial: blockers.length === 0,
      candidate_count: input.candidateCountsByCellId.get(cell.id) ?? 0,
      has_private_render: Boolean(cell.current_private_asset_id),
      has_public_render: Boolean(cell.current_public_asset_id),
      latest_job: latestJob,
    };
  });

  return attachCurrentPrivatePreviewUrlsToRenderCells(
    input.client,
    decoratedCells,
    input.env,
  );
}

async function attachCurrentPrivatePreviewUrlsToRenderCells(
  client: SupabaseCatalogClient,
  cells: AdminRenderCellRecord[],
  env: NodeJS.ProcessEnv,
) {
  void client;
  void env;

  return cells.map((cell) => ({
    ...cell,
    current_private_preview_url: null,
  }));
}

function isAdminPreviewablePrivateImageAsset(
  asset: AdminStorageAssetRecord | undefined,
): asset is AdminStorageAssetRecord {
  return Boolean(
    asset &&
    asset.visibility === "private" &&
    asset.lifecycle_state === "active" &&
    asset.bucket_id === "catalog-private-assets" &&
    asset.object_path &&
    (IMAGE_CONTENT_TYPES as readonly string[]).includes(asset.content_type),
  );
}

function renderCellBlockers(input: {
  cell: AdminRenderCellRecord;
  column?: AdminVisualMatrixColumnRecord;
  fabric: AdminFabricRecord | null;
  latestJob: AdminFabricRenderJobRecord | null;
}) {
  const blockers: string[] = [];

  if (isSourcePhotoSatisfiedRenderCell(input.cell, input.column)) {
    blockers.push("SOURCE_PHOTO_RENDER_COMPLETE");

    return blockers;
  }

  if (!input.column?.current_source_photo_id) {
    blockers.push("MISSING_SOURCE_PHOTO");
  }

  if (!input.fabric?.ai_reference_asset_id) {
    blockers.push("MISSING_FABRIC_AI_REFERENCE");
  }

  if (
    input.latestJob &&
    (input.latestJob.status === "queued" ||
      input.latestJob.status === "processing")
  ) {
    blockers.push("ACTIVE_RENDER_JOB_EXISTS");
  }

  return blockers;
}

async function validateInitialRenderJobInput(
  client: SupabaseCatalogClient,
  input: Extract<FabricRenderJobCreateInput, { generation_mode: "initial" }>,
): Promise<AdminCatalogOperationErrorData | null> {
  const [sofa, fabric, column, assignment] = await Promise.all([
    fetchSofaLifecycle(client, input.sofa_id),
    fetchFabricWithAssets(client, input.fabric_id),
    fetchVisualMatrixColumn(client, input.visual_matrix_column_id),
    fetchSofaFabricAssignment(client, input.sofa_id, input.fabric_id),
  ]);

  if (!sofa) {
    return {
      code: "SOFA_NOT_FOUND",
      message: "Sofa was not found.",
      status: 404,
    };
  }

  if (!canEditPrivateRenderState(sofa.lifecycle_state)) {
    return {
      code: "SOFA_CONFLICT",
      message: "Only draft or published sofas can queue fabric render jobs.",
      status: 409,
    };
  }

  if (!fabric || fabric.lifecycle_state !== "active") {
    return {
      code: "FABRIC_NOT_FOUND",
      message: "Fabric was not found.",
      status: 404,
    };
  }

  if (!assignment) {
    return {
      code: "SOFA_FABRIC_NOT_FOUND",
      message: "Sofa fabric assignment was not found.",
      status: 404,
    };
  }

  if (!column || column.deleted_at || column.sofa_id !== input.sofa_id) {
    return {
      code: "VISUAL_MATRIX_COLUMN_NOT_FOUND",
      message: "Visual matrix column was not found.",
      status: 404,
    };
  }

  if (!column.current_source_photo_id) {
    return {
      code: "FABRIC_RENDER_JOB_CONFLICT",
      details: {
        fields: ["visual_matrix_column_id"],
      },
      message: "A current source photo is required before generation.",
      status: 422,
    };
  }

  const sourcePhoto = sourcePhotoForColumn(column);
  const renderCell = await fetchRenderCellForPair(client, {
    fabricId: input.fabric_id,
    sofaId: input.sofa_id,
    visualMatrixColumnId: input.visual_matrix_column_id,
  });

  if (
    sourcePhoto?.original_fabric_id === input.fabric_id &&
    (!renderCell || isSourcePhotoSatisfiedRenderCell(renderCell, column))
  ) {
    return {
      code: "FABRIC_RENDER_JOB_CONFLICT",
      details: {
        fields: ["fabric_id", "visual_matrix_column_id"],
      },
      message:
        "The source photo already satisfies the original fabric render cell.",
      status: 422,
    };
  }

  const aiReferenceAsset = isRecord(fabric.ai_reference_asset)
    ? (fabric.ai_reference_asset as unknown as AdminStorageAssetRecord)
    : null;

  if (
    !aiReferenceAsset ||
    aiReferenceAsset.lifecycle_state !== "active" ||
    aiReferenceAsset.visibility !== "private" ||
    aiReferenceAsset.asset_kind !== "fabric_ai_reference"
  ) {
    return {
      code: "FABRIC_RENDER_JOB_CONFLICT",
      details: {
        fields: ["fabric_id"],
      },
      message: "A private fabric AI reference is required before generation.",
      status: 422,
    };
  }

  return null;
}

async function validateRefineRenderJobInput(
  client: SupabaseCatalogClient,
  input: Extract<FabricRenderJobCreateInput, { generation_mode: "refine" }>,
): Promise<AdminCatalogOperationErrorData | null> {
  const initialContextError = await validateInitialRenderJobInput(client, {
    fabric_id: input.fabric_id,
    generation_mode: "initial",
    prompt_note: null,
    sofa_id: input.sofa_id,
    visual_matrix_column_id: input.visual_matrix_column_id,
  });

  if (initialContextError) {
    return initialContextError;
  }

  const renderCell = await fetchRenderCellForPair(client, {
    fabricId: input.fabric_id,
    sofaId: input.sofa_id,
    visualMatrixColumnId: input.visual_matrix_column_id,
  });

  if (!renderCell) {
    return {
      code: "RENDER_CELL_NOT_FOUND",
      message: "Render cell was not found.",
      status: 404,
    };
  }

  const candidate = await fetchRenderCandidateForAsset(client, {
    assetId: input.refinement_source_asset_id,
    renderCellId: renderCell.id,
  });

  if (!candidate) {
    return {
      code: "FABRIC_RENDER_CANDIDATE_NOT_FOUND",
      details: {
        fields: ["refinement_source_asset_id"],
      },
      message:
        "Refinement source candidate was not found for this render cell.",
      status: 422,
    };
  }

  return null;
}

async function createRenderCellForJob(
  client: SupabaseCatalogClient,
  input: {
    column: AdminVisualMatrixColumnRecord;
    fabricId: string;
    sofaId: string;
  },
) {
  const sourcePhoto = sourcePhotoForColumn(input.column);
  const sourcePhotoMatchesFabric =
    sourcePhoto?.original_fabric_id === input.fabricId;
  const { data, error } = await client
    .from("sofa_render_cells")
    .insert({
      current_private_asset_id: sourcePhotoMatchesFabric
        ? sourcePhoto.asset_id
        : null,
      fabric_id: input.fabricId,
      sofa_id: input.sofaId,
      source_photo_id: sourcePhotoMatchesFabric ? sourcePhoto.id : null,
      source_type: sourcePhotoMatchesFabric ? "source_photo" : "ai_generated",
      visual_matrix_column_id: input.column.id,
    })
    .select(RENDER_CELL_SELECT)
    .single();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminRenderCellRecord;
}

const FABRIC_RENDER_AI_PROMPT_KEYS = {
  initial: "fabric_render.initial",
  refine: "fabric_render.refine_wrapper",
} as const;

export function getFabricRenderPromptKeyForGenerationMode(
  generationMode: "initial" | "refine",
) {
  return FABRIC_RENDER_AI_PROMPT_KEYS[generationMode];
}

export function formatAdminAiPromptVersionLabel(input: {
  promptKey: string;
  versionNumber: number;
}) {
  return `${input.promptKey}@${input.versionNumber}`;
}

async function fetchActiveFabricRenderPromptVersion(
  client: SupabaseCatalogClient,
  generationMode: "initial" | "refine",
) {
  const promptKey = getFabricRenderPromptKeyForGenerationMode(generationMode);
  const { data: definition, error: definitionError } = await client
    .from("ai_prompt_definitions")
    .select("id,prompt_key,active_version_id")
    .eq("prompt_key", promptKey)
    .maybeSingle();

  if (definitionError) {
    throw mapSupabaseError(definitionError);
  }

  if (
    !isRecord(definition) ||
    typeof definition.id !== "string" ||
    typeof definition.active_version_id !== "string"
  ) {
    throw new AdminCatalogOperationError({
      code: "CATALOG_UNAVAILABLE",
      message: "Active AI prompt version is unavailable.",
      status: 500,
    });
  }

  const { data: version, error: versionError } = await client
    .from("ai_prompt_versions")
    .select("id,version_number")
    .eq("id", definition.active_version_id)
    .maybeSingle();

  if (versionError) {
    throw mapSupabaseError(versionError);
  }

  if (
    !isRecord(version) ||
    typeof version.id !== "string" ||
    typeof version.version_number !== "number"
  ) {
    throw new AdminCatalogOperationError({
      code: "CATALOG_UNAVAILABLE",
      message: "Active AI prompt version is unavailable.",
      status: 500,
    });
  }

  return {
    prompt_definition_id: definition.id,
    prompt_version: formatAdminAiPromptVersionLabel({
      promptKey,
      versionNumber: version.version_number,
    }),
    prompt_version_id: version.id,
  };
}

async function findActiveFabricRenderJob(
  client: SupabaseCatalogClient,
  input: {
    fabricAiReferenceAssetId: string;
    fabricId: string;
    generationMode: string;
    promptNote: string | null;
    promptVersion: string;
    refinementSourceAssetId: string | null;
    refinePrompt: string | null;
    sofaId: string;
    targetSofaAssetId: string;
    visualMatrixColumnId: string;
  },
) {
  let query = client
    .from("fabric_render_jobs")
    .select(FABRIC_RENDER_JOB_SELECT)
    .eq("sofa_id", input.sofaId)
    .eq("fabric_id", input.fabricId)
    .eq("visual_matrix_column_id", input.visualMatrixColumnId)
    .eq("target_sofa_asset_id", input.targetSofaAssetId)
    .eq("fabric_ai_reference_asset_id", input.fabricAiReferenceAssetId)
    .eq("prompt_version", input.promptVersion)
    .eq("generation_mode", input.generationMode)
    .in("status", ["queued", "processing"]);

  query =
    input.promptNote === null
      ? query.is("prompt_note", null)
      : query.eq("prompt_note", input.promptNote);

  query =
    input.refinementSourceAssetId === null
      ? query.is("refinement_source_asset_id", null)
      : query.eq("refinement_source_asset_id", input.refinementSourceAssetId);

  query =
    input.refinePrompt === null
      ? query.is("refine_prompt", null)
      : query.eq("refine_prompt", input.refinePrompt);

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw mapSupabaseError(error);
  }

  return data as AdminFabricRenderJobRecord | null;
}

async function attachTagsToSofas(
  client: SupabaseCatalogClient,
  sofas: JsonObject[],
) {
  const sofaIds = sofas
    .map((sofa) => sofa.id)
    .filter((id): id is string => typeof id === "string");
  const tagMap = await fetchTagsBySofaIds(client, sofaIds);

  return sofas.map(
    (sofa) =>
      ({
        ...sofa,
        tags: typeof sofa.id === "string" ? (tagMap.get(sofa.id) ?? []) : [],
      }) as AdminSofaRecord,
  );
}

async function attachSofaListDataToSofas(
  client: SupabaseCatalogClient,
  sofas: JsonObject[],
  env: NodeJS.ProcessEnv,
) {
  const sofaIds = sofas
    .map((sofa) => sofa.id)
    .filter((id): id is string => typeof id === "string");
  const [tagMap, sourcePhotoSummaryMap] = await Promise.all([
    fetchTagsBySofaIds(client, sofaIds),
    fetchSofaListSourcePhotoSummaries(client, sofaIds, env),
  ]);

  return sofas.map((sofa) => {
    const sofaId = typeof sofa.id === "string" ? sofa.id : null;
    const sourcePhotoSummary = sofaId
      ? sourcePhotoSummaryMap.get(sofaId)
      : null;

    return {
      ...sofa,
      source_photo_count: sourcePhotoSummary?.count ?? 0,
      source_photo_preview_asset_id:
        sourcePhotoSummary?.previewAssetId ?? null,
      source_photo_preview_url: sourcePhotoSummary?.previewUrl ?? null,
      tags: sofaId ? (tagMap.get(sofaId) ?? []) : [],
    } as AdminSofaRecord;
  });
}

async function fetchSofaListSourcePhotoSummaries(
  client: SupabaseCatalogClient,
  sofaIds: string[],
  env: NodeJS.ProcessEnv,
) {
  const summaryMap = new Map<
    string,
    {
      count: number;
      previewAssetId: string | null;
      previewUrl: string | null;
    }
  >();
  const uniqueSofaIds = [...new Set(sofaIds)];

  if (uniqueSofaIds.length === 0) {
    return summaryMap;
  }

  const { data, error } = await client
    .from("visual_matrix_columns")
    .select("sofa_id,sequence,current_source_photo_id")
    .in("sofa_id", uniqueSofaIds)
    .is("deleted_at", null)
    .order("sequence", {
      ascending: true,
    });

  if (error) {
    throw mapSupabaseError(error);
  }

  const sourcePhotoIdsBySofa = new Map<string, string[]>();

  for (const row of data ?? []) {
    if (
      typeof row.sofa_id !== "string" ||
      typeof row.current_source_photo_id !== "string"
    ) {
      continue;
    }

    const sourcePhotoIds = sourcePhotoIdsBySofa.get(row.sofa_id) ?? [];

    if (!sourcePhotoIds.includes(row.current_source_photo_id)) {
      sourcePhotoIds.push(row.current_source_photo_id);
    }

    sourcePhotoIdsBySofa.set(row.sofa_id, sourcePhotoIds);
  }

  const sourcePhotoAssetIdMap = await fetchSourcePhotoAssetIdsByIds(
    client,
    [...sourcePhotoIdsBySofa.values()].flat(),
  );

  for (const [sofaId, sourcePhotoIds] of sourcePhotoIdsBySofa) {
    const previewAssetId =
      sourcePhotoIds
        .map((sourcePhotoId) => sourcePhotoAssetIdMap.get(sourcePhotoId) ?? null)
        .find((assetId) => Boolean(assetId)) ?? null;

    summaryMap.set(sofaId, {
      count: sourcePhotoIds.length,
      previewAssetId,
      previewUrl: null,
    });
  }

  return summaryMap;
}

async function fetchSourcePhotoAssetIdsByIds(
  client: SupabaseCatalogClient,
  sourcePhotoIds: string[],
) {
  const assetIdMap = new Map<string, string>();
  const uniqueSourcePhotoIds = [...new Set(sourcePhotoIds)];

  if (uniqueSourcePhotoIds.length === 0) {
    return assetIdMap;
  }

  const { data, error } = await client
    .from("sofa_source_photos")
    .select("id,asset_id")
    .in("id", uniqueSourcePhotoIds);

  if (error) {
    throw mapSupabaseError(error);
  }

  for (const row of data ?? []) {
    if (typeof row.id === "string" && typeof row.asset_id === "string") {
      assetIdMap.set(row.id, row.asset_id);
    }
  }

  return assetIdMap;
}

async function fetchTagsBySofaIds(
  client: SupabaseCatalogClient,
  sofaIds: string[],
) {
  const tagMap = new Map<string, AdminTagRecord[]>();

  if (sofaIds.length === 0) {
    return tagMap;
  }

  const { data, error } = await client
    .from("sofa_tags")
    .select("sofa_id,public_tags(id,public_label,slug)")
    .in("sofa_id", sofaIds);

  if (error) {
    throw mapSupabaseError(error);
  }

  for (const row of data ?? []) {
    const sofaId = row.sofa_id as string;
    const publicTag = normalizeJoinedTag(row.public_tags);

    if (!publicTag) {
      continue;
    }

    const currentTags = tagMap.get(sofaId) ?? [];
    currentTags.push(publicTag);
    tagMap.set(sofaId, currentTags);
  }

  return tagMap;
}

function normalizeJoinedTag(value: unknown): AdminTagRecord | null {
  const tag = Array.isArray(value) ? value[0] : value;

  if (!isRecord(tag)) {
    return null;
  }

  if (
    typeof tag.id !== "string" ||
    typeof tag.public_label !== "string" ||
    typeof tag.slug !== "string"
  ) {
    return null;
  }

  return {
    id: tag.id,
    public_label: tag.public_label,
    slug: tag.slug,
  };
}

async function verifyTagsExist(
  client: SupabaseCatalogClient,
  tagIds: string[],
) {
  if (tagIds.length === 0) {
    return;
  }

  const { data, error } = await client
    .from("public_tags")
    .select("id")
    .in("id", tagIds);

  if (error) {
    throw mapSupabaseError(error);
  }

  const foundIds = new Set(
    (data ?? []).map((tag: JsonObject) => tag.id as string),
  );
  const missingTagIds = tagIds.filter((tagId) => !foundIds.has(tagId));

  if (missingTagIds.length > 0) {
    throw new AdminCatalogOperationError({
      code: "TAG_NOT_FOUND",
      details: {
        tag_ids: missingTagIds,
      },
      message: "One or more tags were not found.",
      status: 422,
    });
  }
}

async function replaceSofaTags(
  client: SupabaseCatalogClient,
  sofaId: string,
  tagIds: string[],
) {
  const { error: deleteError } = await client
    .from("sofa_tags")
    .delete()
    .eq("sofa_id", sofaId);

  if (deleteError) {
    throw mapSupabaseError(deleteError);
  }

  if (tagIds.length === 0) {
    return;
  }

  const { error: insertError } = await client.from("sofa_tags").insert(
    tagIds.map((tagId) => ({
      sofa_id: sofaId,
      tag_id: tagId,
    })),
  );

  if (insertError) {
    throw mapSupabaseError(insertError);
  }
}

function removeUndefinedValues(value: JsonObject) {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => entryValue !== undefined),
  );
}

function mapReadinessError(code: string) {
  const mappedCode = code.toUpperCase();
  const messages: Record<string, string> = {
    INCOMPLETE_PUBLIC_RENDER_COVERAGE: "Public render coverage is incomplete.",
    MISSING_ACTIVE_VISUAL_POSITION:
      "At least one active visual position is required.",
    MISSING_FROZEN_PUBLIC_SLUG:
      "A previously published sofa needs its public slug.",
    MISSING_OR_INVALID_SHOPIFY_ORDER_URL:
      "A valid Shopify order URL is required.",
    MISSING_PUBLIC_FABRIC: "At least one active public fabric is required.",
    MISSING_PUBLIC_NAME: "A public sofa name is required.",
    MISSING_PUBLIC_SWATCH_ASSET: "Public fabric swatch assets are required.",
  };

  return {
    code: mappedCode,
    message: messages[mappedCode] ?? "Publication readiness failed.",
  };
}

function mapSofaFabricMutationError(error: {
  code?: string;
  message?: string;
}): AdminCatalogOperationErrorData {
  if (error.code === "23505") {
    return {
      code: "SOFA_FABRIC_ORDER_CONFLICT",
      message: "Another fabric already uses this public order.",
      status: 409,
    };
  }

  if (error.code === "23503") {
    return {
      code: "FABRIC_NOT_FOUND",
      message: "Referenced sofa or fabric was not found.",
      status: 404,
    };
  }

  return {
    code: "CATALOG_UNAVAILABLE",
    message: "Catalog service is unavailable.",
    status: 500,
  };
}

function mapSofaPublicationRpcError(
  error: {
    code?: string;
    message?: string;
  },
  options: {
    conflictMessage: string;
  },
) {
  if (error.code === "P0002") {
    return new AdminCatalogOperationError({
      code: "SOFA_NOT_FOUND",
      message: "Sofa was not found.",
      status: 404,
    });
  }

  if (error.code === "23514") {
    return new AdminCatalogOperationError({
      code: "SOFA_CONFLICT",
      message: options.conflictMessage,
      status: 409,
    });
  }

  return mapSupabaseError(error);
}

function mapVisualMatrixColumnMutationError(error: {
  code?: string;
  message?: string;
}): AdminCatalogOperationErrorData {
  if (error.code === "23505") {
    return {
      code: "VISUAL_MATRIX_COLUMN_CONFLICT",
      message:
        "Another active visual matrix column already uses this sequence.",
      status: 409,
    };
  }

  if (error.code === "23503") {
    return {
      code: "SOFA_NOT_FOUND",
      message: "Referenced sofa was not found.",
      status: 404,
    };
  }

  if (error.code === "23514") {
    return {
      code: "VISUAL_MATRIX_COLUMN_CONFLICT",
      message: "Visual matrix column is invalid.",
      status: 422,
    };
  }

  return {
    code: "CATALOG_UNAVAILABLE",
    message: "Catalog service is unavailable.",
    status: 500,
  };
}

function mapVisualMatrixColumnSourceFabricMutationError(error: {
  code?: string;
  message?: string;
}): AdminCatalogOperationErrorData {
  if (error.code === "23505") {
    return {
      code: "VISUAL_MATRIX_COLUMN_CONFLICT",
      message:
        "Another visual matrix record already uses this source fabric or sequence.",
      status: 409,
    };
  }

  if (error.code === "P0002") {
    return {
      code: "VISUAL_MATRIX_COLUMN_NOT_FOUND",
      message: "Visual matrix column source photo was not found.",
      status: 404,
    };
  }

  if (error.code === "23503" || error.code === "23514") {
    return {
      code: "VISUAL_MATRIX_COLUMN_CONFLICT",
      message: "Source fabric is invalid for this visual matrix column.",
      status: 422,
    };
  }

  return {
    code: "CATALOG_UNAVAILABLE",
    message: "Catalog service is unavailable.",
    status: 500,
  };
}

async function invokeFabricRenderPump(input: {
  env: NodeJS.ProcessEnv;
  preferredJobId?: string;
  requestId: string;
  supabaseUrl: string;
}) {
  let response: Response;
  const body: Record<string, string> = {
    mode: "pump",
    request_id: input.requestId,
  };

  if (input.preferredJobId) {
    body.preferred_job_id = input.preferredJobId;
  }

  try {
    response = await fetch(
      fabricRenderWorkerFunctionUrl(input.env, input.supabaseUrl),
      {
        body: JSON.stringify(body),
        headers: fabricRenderWorkerInvocationHeaders(input.env),
        method: "POST",
      },
    );
  } catch {
    throw new AdminCatalogOperationError({
      code: "FABRIC_RENDER_WORKER_INVOKE_FAILED",
      message: "Fabric render worker could not be started.",
      status: 500,
    });
  }

  if (!response.ok) {
    throw new AdminCatalogOperationError({
      code: "FABRIC_RENDER_WORKER_INVOKE_FAILED",
      details: {
        http_status: response.status,
      },
      message: "Fabric render worker could not be started.",
      status: 500,
    });
  }
}

function fabricRenderWorkerFunctionUrl(
  env: NodeJS.ProcessEnv,
  supabaseUrl: string,
) {
  return (
    env.FABRIC_RENDER_WORKER_FUNCTION_URL ??
    `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/fabric-render-worker`
  );
}

function fabricRenderWorkerInvocationHeaders(
  env: NodeJS.ProcessEnv,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const invocationSecret = env.FABRIC_RENDER_WORKER_INVOKE_SECRET;

  if (invocationSecret) {
    headers["x-fabric-render-worker-secret"] = invocationSecret;
  }

  return headers;
}

async function markFabricRenderRequestStartFailed(
  client: SupabaseCatalogClient,
  requestId: string,
) {
  const now = new Date().toISOString();
  const { error } = await client
    .from("fabric_render_jobs")
    .update({
      completed_at: now,
      last_error_message: "Fabric render worker could not be started.",
      status: "failed",
      updated_at: now,
    })
    .eq("request_id", requestId)
    .eq("status", "queued");

  if (error) {
    throw mapSupabaseError(error);
  }
}

function mapFabricRenderJobMutationError(error: {
  code?: string;
  message?: string;
}): AdminCatalogOperationErrorData {
  if (error.code === "23505") {
    return {
      code: "FABRIC_RENDER_JOB_CONFLICT",
      message: "An equivalent active fabric render job already exists.",
      status: 409,
    };
  }

  if (error.code === "23503") {
    return {
      code: "FABRIC_RENDER_JOB_CONFLICT",
      message: "One or more fabric render job references were not found.",
      status: 422,
    };
  }

  if (error.code === "23514") {
    return {
      code: "FABRIC_RENDER_JOB_CONFLICT",
      message: "Fabric render job is invalid.",
      status: 422,
    };
  }

  return {
    code: "CATALOG_UNAVAILABLE",
    message: "Catalog service is unavailable.",
    status: 500,
  };
}

function mapSupabaseError(
  error: {
    code?: string;
    message?: string;
  },
  options: {
    duplicateCode?: AdminCatalogErrorCode;
    duplicateMessage?: string;
    foreignKeyCode?: AdminCatalogErrorCode;
    foreignKeyMessage?: string;
  } = {},
) {
  if (error.code === "23505") {
    return new AdminCatalogOperationError({
      code: options.duplicateCode ?? "SOFA_CONFLICT",
      message: options.duplicateMessage ?? "Catalog record already exists.",
      status: 409,
    });
  }

  if (error.code === "23503") {
    return new AdminCatalogOperationError({
      code: options.foreignKeyCode ?? "TAG_NOT_FOUND",
      message:
        options.foreignKeyMessage ?? "Referenced catalog record was not found.",
      status: options.foreignKeyCode === "TAG_IN_USE" ? 409 : 422,
    });
  }

  return new AdminCatalogOperationError({
    code: "CATALOG_UNAVAILABLE",
    message: "Catalog service is unavailable.",
    status: 500,
  });
}

function requiredEnv(
  env: NodeJS.ProcessEnv,
  primaryName: string,
  fallbackName?: string,
) {
  const value = env[primaryName] ?? (fallbackName ? env[fallbackName] : "");

  if (!value) {
    throw new Error(`${primaryName} is required.`);
  }

  return value;
}
