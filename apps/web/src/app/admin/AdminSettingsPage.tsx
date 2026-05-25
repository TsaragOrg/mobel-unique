"use client";

import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { getBrowserSupabaseClient } from "../../lib/supabase-browser";
import {
  formatAdminApiErrorMessage,
  formatAdminErrorMessage,
} from "./admin-error-messages";
import { ADMIN_COPY, ADMIN_LOCALE } from "./admin-copy";
import { AdminPageHeader, AdminShell } from "./AdminShell";

type SettingsPageState = "checking" | "forbidden" | "ready";
type AdminPromptWorkflow = "fabric_render" | "in_home_simulation" | string;

export interface AdminPromptVariable {
  description: string;
  example: string;
  fallback?: string | null;
  label: string;
  name: string;
  required: boolean;
}

export interface AdminPromptVersionSummary {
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

export interface AdminPromptActiveVersion extends AdminPromptVersionSummary {
  body: string;
}

export type AdminPromptVersionDetail = AdminPromptActiveVersion;

export interface AdminPromptListItem {
  active_version: AdminPromptVersionSummary | null;
  admin_description: string;
  admin_label: string;
  is_advanced: boolean;
  output_contract: string | null;
  prompt_key: string;
  provider_role: string;
  workflow: AdminPromptWorkflow;
}

export interface AdminPromptDetail extends AdminPromptListItem {
  active_version: AdminPromptActiveVersion | null;
  active_version_id: string | null;
  created_at: string;
  default_version_id: string | null;
  id: string;
  updated_at: string;
  variables: AdminPromptVariable[];
  versions: AdminPromptVersionDetail[];
}

export interface AdminPromptValidationError {
  code: keyof typeof ADMIN_COPY.settings.validationErrors | string;
  message: string;
  variableName?: string;
}

export interface AdminPromptValidationResult {
  errors: AdminPromptValidationError[];
  ok: boolean;
  variables_used: string[];
}

export interface AdminPromptPreviewResult extends AdminPromptValidationResult {
  rendered?: string;
}

export interface AdminSettingsPageDependencies {
  activateAiPromptVersion(
    accessToken: string,
    promptKey: string,
    versionId: string,
  ): Promise<AdminPromptDetail>;
  clearTrustedDevice(): Promise<void>;
  getAccessToken(): Promise<string | null>;
  getAiPrompt(
    accessToken: string,
    promptKey: string,
  ): Promise<AdminPromptDetail>;
  listAiPrompts(accessToken: string): Promise<AdminPromptListItem[]>;
  previewAiPrompt(
    accessToken: string,
    promptKey: string,
    body: string,
  ): Promise<AdminPromptPreviewResult>;
  redirect(path: string): void;
  refreshAccessToken(): Promise<string | null>;
  resetAiPrompt(
    accessToken: string,
    promptKey: string,
  ): Promise<AdminPromptDetail>;
  saveAiPrompt(
    accessToken: string,
    promptKey: string,
    input: {
      body: string;
      change_note: string | null;
    },
  ): Promise<AdminPromptDetail>;
  signOut(): Promise<void>;
  validateAiPrompt(
    accessToken: string,
    promptKey: string,
    body: string,
  ): Promise<AdminPromptValidationResult>;
  verifyAdminSession(accessToken: string): Promise<{
    ok: boolean;
    status: number;
  }>;
}

export default function AdminSettingsPage({
  dependencies,
}: {
  dependencies?: AdminSettingsPageDependencies;
}) {
  const router = useRouter();
  const defaultDependencies = useMemo(
    () => createDefaultDependencies((path) => router.replace(path)),
    [router],
  );
  const activeDependencies = dependencies ?? defaultDependencies;
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [changeNote, setChangeNote] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [pageState, setPageState] = useState<SettingsPageState>("checking");
  const [preview, setPreview] = useState<AdminPromptPreviewResult | null>(null);
  const [prompt, setPrompt] = useState<AdminPromptDetail | null>(null);
  const [promptReloadNonce, setPromptReloadNonce] = useState(0);
  const [prompts, setPrompts] = useState<AdminPromptListItem[]>([]);
  const [selectedPromptKey, setSelectedPromptKey] = useState<string | null>(
    null,
  );
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(
    null,
  );
  const [validation, setValidation] =
    useState<AdminPromptValidationResult | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let isCurrent = true;

    async function validateAdminSession() {
      let currentAccessToken: string | null;

      try {
        currentAccessToken = await activeDependencies.getAccessToken();
      } catch {
        activeDependencies.redirect("/admin/login");
        return;
      }

      if (!currentAccessToken) {
        await activeDependencies.clearTrustedDevice();
        activeDependencies.redirect("/admin/login");
        return;
      }

      let response =
        await activeDependencies.verifyAdminSession(currentAccessToken);

      if (response.status === 401) {
        const refreshedAccessToken =
          await activeDependencies.refreshAccessToken();

        if (refreshedAccessToken) {
          currentAccessToken = refreshedAccessToken;
          response =
            await activeDependencies.verifyAdminSession(refreshedAccessToken);
        }
      }

      if (!isCurrent) {
        return;
      }

      if (response.ok) {
        setAccessToken(currentAccessToken);
        setPageState("ready");
        return;
      }

      await activeDependencies.signOut();
      await activeDependencies.clearTrustedDevice();

      if (response.status === 403) {
        setPageState("forbidden");
        return;
      }

      activeDependencies.redirect("/admin/login");
    }

    void validateAdminSession();

    return () => {
      isCurrent = false;
    };
  }, [activeDependencies]);

  useEffect(() => {
    if (pageState !== "ready" || !accessToken) {
      return;
    }

    const currentAccessToken = accessToken;
    let isCurrent = true;

    async function loadPromptList() {
      setIsBusy(true);
      setErrorMessage(null);

      try {
        const nextPrompts =
          await activeDependencies.listAiPrompts(currentAccessToken);

        if (!isCurrent) {
          return;
        }

        setPrompts(nextPrompts);
        setSelectedPromptKey(
          (currentKey) => currentKey ?? nextPrompts[0]?.prompt_key ?? null,
        );
      } catch (error) {
        if (isCurrent) {
          setErrorMessage(formatAdminErrorMessage(error));
        }
      } finally {
        if (isCurrent) {
          setIsBusy(false);
        }
      }
    }

    void loadPromptList();

    return () => {
      isCurrent = false;
    };
  }, [accessToken, activeDependencies, pageState]);

  useEffect(() => {
    if (pageState !== "ready" || !accessToken || !selectedPromptKey) {
      return;
    }

    const currentAccessToken = accessToken;
    const currentPromptKey = selectedPromptKey;
    let isCurrent = true;

    async function loadPrompt() {
      setIsBusy(true);
      setErrorMessage(null);
      setFeedbackMessage(null);

      try {
        const nextPrompt = await activeDependencies.getAiPrompt(
          currentAccessToken,
          currentPromptKey,
        );

        if (!isCurrent) {
          return;
        }

        setPrompt(nextPrompt);
        setDraftBody(nextPrompt.active_version?.body ?? "");
        setChangeNote("");
        setPreview(null);
        setSelectedVersionId(
          nextPrompt.active_version_id ?? nextPrompt.versions[0]?.id ?? null,
        );
        setValidation(null);
      } catch (error) {
        if (isCurrent) {
          setErrorMessage(formatAdminErrorMessage(error));
        }
      } finally {
        if (isCurrent) {
          setIsBusy(false);
        }
      }
    }

    void loadPrompt();

    return () => {
      isCurrent = false;
    };
  }, [
    accessToken,
    activeDependencies,
    pageState,
    promptReloadNonce,
    selectedPromptKey,
  ]);

  async function handleValidate() {
    if (!accessToken || !prompt) {
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const result = await activeDependencies.validateAiPrompt(
        accessToken,
        prompt.prompt_key,
        draftBody,
      );
      setValidation(result);
      setFeedbackMessage(
        result.ok
          ? ADMIN_COPY.settings.feedback.validationPassed
          : ADMIN_COPY.settings.feedback.validationFailed,
      );
    } catch (error) {
      setErrorMessage(formatAdminErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function handlePreview() {
    if (!accessToken || !prompt) {
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const result = await activeDependencies.previewAiPrompt(
        accessToken,
        prompt.prompt_key,
        draftBody,
      );
      setPreview(result);
      setValidation(result);
      setFeedbackMessage(
        result.ok
          ? ADMIN_COPY.settings.feedback.validationPassed
          : ADMIN_COPY.settings.feedback.previewFailed,
      );
    } catch (error) {
      setErrorMessage(formatAdminErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleSave() {
    if (!accessToken || !prompt || draftBody.trim().length === 0) {
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const updatedPrompt = await activeDependencies.saveAiPrompt(
        accessToken,
        prompt.prompt_key,
        {
          body: draftBody,
          change_note: changeNote.trim() || null,
        },
      );
      updateActivePrompt(updatedPrompt);
      setFeedbackMessage(ADMIN_COPY.settings.feedback.saved);
    } catch (error) {
      setErrorMessage(formatAdminErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleReset() {
    if (!accessToken || !prompt) {
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const updatedPrompt = await activeDependencies.resetAiPrompt(
        accessToken,
        prompt.prompt_key,
      );
      updateActivePrompt(updatedPrompt);
      setFeedbackMessage(ADMIN_COPY.settings.feedback.resetSaved);
    } catch (error) {
      setErrorMessage(formatAdminErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  async function handleActivateVersion(versionId: string) {
    if (!accessToken || !prompt) {
      return;
    }

    setIsBusy(true);
    setErrorMessage(null);
    setFeedbackMessage(null);

    try {
      const updatedPrompt = await activeDependencies.activateAiPromptVersion(
        accessToken,
        prompt.prompt_key,
        versionId,
      );
      updateActivePrompt(updatedPrompt);
      setFeedbackMessage(ADMIN_COPY.settings.feedback.versionActivated);
    } catch (error) {
      setErrorMessage(formatAdminErrorMessage(error));
    } finally {
      setIsBusy(false);
    }
  }

  function updateActivePrompt(updatedPrompt: AdminPromptDetail) {
    setPrompt(updatedPrompt);
    setDraftBody(updatedPrompt.active_version?.body ?? "");
    setChangeNote("");
    setPreview(null);
    setSelectedVersionId(
      updatedPrompt.active_version_id ?? updatedPrompt.versions[0]?.id ?? null,
    );
    setValidation(null);
    setPrompts((currentPrompts) =>
      currentPrompts.map((item) =>
        item.prompt_key === updatedPrompt.prompt_key
          ? {
              ...item,
              active_version: updatedPrompt.active_version,
            }
          : item,
      ),
    );
  }

  function handlePromptBodyChange(event: ChangeEvent<HTMLTextAreaElement>) {
    setDraftBody(event.target.value);
    setPreview(null);
    setValidation(null);
    setFeedbackMessage(null);
  }

  function handleSelectPrompt(promptKey: string) {
    if (promptKey === selectedPromptKey) {
      setPromptReloadNonce((currentValue) => currentValue + 1);
      return;
    }

    setSelectedPromptKey(promptKey);
  }

  function insertVariable(variableName: string) {
    const token = `{{${variableName}}}`;
    const element = textAreaRef.current;

    if (!element) {
      setDraftBody((currentBody) =>
        currentBody ? `${currentBody}\n${token}` : token,
      );
      return;
    }

    const start = element.selectionStart ?? draftBody.length;
    const end = element.selectionEnd ?? start;
    const nextBody = `${draftBody.slice(0, start)}${token}${draftBody.slice(end)}`;
    setDraftBody(nextBody);
    setPreview(null);
    setValidation(null);
    setFeedbackMessage(null);
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(start + token.length, start + token.length);
    });
  }

  if (pageState === "checking") {
    return (
      <AdminShell showNavigation={false} variant="auth">
        <section className="admin-auth-card" aria-live="polite">
          <p className="admin-status-text" role="status">
            {ADMIN_COPY.auth.checkingSession}
          </p>
        </section>
      </AdminShell>
    );
  }

  if (pageState === "forbidden") {
    return (
      <AdminShell showNavigation={false} variant="auth">
        <section
          className="admin-auth-card"
          aria-labelledby="admin-denied-title"
        >
          <AdminPageHeader
            description={ADMIN_COPY.auth.deniedDescription}
            eyebrow={ADMIN_COPY.auth.deniedEyebrow}
            title={ADMIN_COPY.auth.deniedTitle}
            titleId="admin-denied-title"
          />
        </section>
      </AdminShell>
    );
  }

  return (
    <AdminShell>
      <section className="admin-settings-page" aria-labelledby="admin-title">
        <AdminPageHeader
          description={ADMIN_COPY.settings.description}
          eyebrow={ADMIN_COPY.dashboard.eyebrow}
          title={ADMIN_COPY.settings.title}
          titleId="admin-title"
        />
        {errorMessage ? (
          <p className="admin-list-feedback" role="alert">
            {errorMessage}
          </p>
        ) : null}
        {feedbackMessage ? (
          <p className="admin-list-feedback" role="status">
            {feedbackMessage}
          </p>
        ) : null}
        {prompts.length === 0 && !isBusy ? (
          <p className="admin-list-feedback">{ADMIN_COPY.settings.empty}</p>
        ) : (
          <div className="admin-settings-layout">
            <PromptList
              prompts={prompts}
              selectedPromptKey={selectedPromptKey}
              onSelect={handleSelectPrompt}
            />
            <PromptEditor
              changeNote={changeNote}
              draftBody={draftBody}
              isBusy={isBusy}
              onChangeNote={setChangeNote}
              onPromptBodyChange={handlePromptBodyChange}
              onPreview={handlePreview}
              onReset={handleReset}
              onSave={handleSave}
              onValidate={handleValidate}
              preview={preview}
              prompt={prompt}
              textAreaRef={textAreaRef}
              validation={validation}
            />
            <PromptSidebar
              isBusy={isBusy}
              onActivateVersion={handleActivateVersion}
              onInsertVariable={insertVariable}
              onSelectVersion={setSelectedVersionId}
              prompt={prompt}
              selectedVersionId={selectedVersionId}
            />
          </div>
        )}
        {isBusy ? (
          <p className="admin-analytics-loading" role="status">
            {ADMIN_COPY.settings.loading}
          </p>
        ) : null}
      </section>
    </AdminShell>
  );
}

function PromptList({
  onSelect,
  prompts,
  selectedPromptKey,
}: {
  onSelect(promptKey: string): void;
  prompts: AdminPromptListItem[];
  selectedPromptKey: string | null;
}) {
  const groupedPrompts = groupPromptsByWorkflow(prompts);

  return (
    <aside
      className="admin-ai-prompt-list"
      aria-label={ADMIN_COPY.settings.labels.promptList}
    >
      <h2>{ADMIN_COPY.settings.labels.promptList}</h2>
      <div className="admin-ai-prompt-list-buttons">
        {groupedPrompts.map((group) => (
          <section className="admin-ai-prompt-list-group" key={group.workflow}>
            <h3>{formatWorkflow(group.workflow)}</h3>
            {group.prompts.map((prompt) => (
              <button
                aria-pressed={prompt.prompt_key === selectedPromptKey}
                className={
                  prompt.prompt_key === selectedPromptKey
                    ? "admin-ai-prompt-list-button admin-ai-prompt-list-button-active"
                    : "admin-ai-prompt-list-button"
                }
                key={prompt.prompt_key}
                onClick={() => onSelect(prompt.prompt_key)}
                type="button"
              >
                <span>{prompt.admin_label}</span>
                <small>{prompt.prompt_key}</small>
              </button>
            ))}
          </section>
        ))}
      </div>
    </aside>
  );
}

function PromptEditor({
  changeNote,
  draftBody,
  isBusy,
  onChangeNote,
  onPreview,
  onPromptBodyChange,
  onReset,
  onSave,
  onValidate,
  preview,
  prompt,
  textAreaRef,
  validation,
}: {
  changeNote: string;
  draftBody: string;
  isBusy: boolean;
  onChangeNote(value: string): void;
  onPreview(): void;
  onPromptBodyChange(event: ChangeEvent<HTMLTextAreaElement>): void;
  onReset(): void;
  onSave(): void;
  onValidate(): void;
  preview: AdminPromptPreviewResult | null;
  prompt: AdminPromptDetail | null;
  textAreaRef: RefObject<HTMLTextAreaElement | null>;
  validation: AdminPromptValidationResult | null;
}) {
  if (!prompt) {
    return (
      <section className="admin-ai-prompt-editor">
        <p className="admin-list-feedback">{ADMIN_COPY.settings.loading}</p>
      </section>
    );
  }

  return (
    <section
      className="admin-ai-prompt-editor"
      aria-labelledby="admin-ai-prompt-editor-title"
    >
      <div className="admin-ai-prompt-editor-heading">
        <div>
          <p className="admin-eyebrow">{prompt.prompt_key}</p>
          <h2 id="admin-ai-prompt-editor-title">{prompt.admin_label}</h2>
          <p>{prompt.admin_description}</p>
        </div>
        <div className="admin-ai-prompt-meta">
          <span>{formatWorkflow(prompt.workflow)}</span>
          {prompt.is_advanced ? (
            <span>{ADMIN_COPY.settings.advanced}</span>
          ) : null}
          <span>
            {ADMIN_COPY.settings.labels.activeVersion}{" "}
            {prompt.active_version?.version_number ?? "-"}
          </span>
        </div>
      </div>
      <label className="field admin-ai-prompt-body-field">
        <span>{ADMIN_COPY.settings.editor.promptBody}</span>
        <textarea
          aria-describedby="admin-ai-prompt-body-help"
          onChange={onPromptBodyChange}
          ref={textAreaRef}
          rows={16}
          value={draftBody}
        />
      </label>
      <p id="admin-ai-prompt-body-help" className="admin-settings-help">
        {ADMIN_COPY.settings.editor.promptBodyHelp}
      </p>
      <label className="field">
        <span>{ADMIN_COPY.settings.editor.changeNote}</span>
        <input
          onChange={(event) => onChangeNote(event.target.value)}
          value={changeNote}
        />
      </label>
      <div className="admin-settings-actions">
        <button
          className="admin-secondary-button"
          disabled={isBusy}
          onClick={onValidate}
          type="button"
        >
          {ADMIN_COPY.settings.actions.validate}
        </button>
        <button
          className="admin-secondary-button"
          disabled={isBusy}
          onClick={onPreview}
          type="button"
        >
          {ADMIN_COPY.settings.actions.preview}
        </button>
        <button
          className="admin-primary-button"
          disabled={isBusy || draftBody.trim().length === 0}
          onClick={onSave}
          type="button"
        >
          {ADMIN_COPY.settings.actions.save}
        </button>
        <button
          className="admin-secondary-button"
          disabled={isBusy}
          onClick={onReset}
          type="button"
        >
          {ADMIN_COPY.settings.actions.reset}
        </button>
      </div>
      {validation ? <PromptValidationResult result={validation} /> : null}
      {preview?.rendered ? (
        <section className="admin-ai-prompt-preview">
          <h3>{ADMIN_COPY.settings.labels.preview}</h3>
          <pre>{preview.rendered}</pre>
        </section>
      ) : null}
    </section>
  );
}

function PromptValidationResult({
  result,
}: {
  result: AdminPromptValidationResult;
}) {
  if (result.ok) {
    return (
      <p className="admin-settings-validation admin-settings-validation-ok">
        {ADMIN_COPY.settings.feedback.validationPassed}
      </p>
    );
  }

  return (
    <div className="admin-settings-validation" role="alert">
      <strong>{ADMIN_COPY.settings.feedback.validationFailed}</strong>
      <ul>
        {result.errors.map((error, index) => (
          <li key={`${error.code}-${error.variableName ?? index}`}>
            {formatValidationError(error)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PromptSidebar({
  isBusy,
  onActivateVersion,
  onInsertVariable,
  onSelectVersion,
  prompt,
  selectedVersionId,
}: {
  isBusy: boolean;
  onActivateVersion(versionId: string): void;
  onInsertVariable(variableName: string): void;
  onSelectVersion(versionId: string): void;
  prompt: AdminPromptDetail | null;
  selectedVersionId: string | null;
}) {
  if (!prompt) {
    return <aside className="admin-ai-prompt-sidebar" />;
  }

  const selectedVersion =
    prompt.versions.find((version) => version.id === selectedVersionId) ??
    prompt.active_version ??
    prompt.versions[0] ??
    null;

  return (
    <aside className="admin-ai-prompt-sidebar">
      <section aria-labelledby="admin-ai-prompt-variables-title">
        <h2 id="admin-ai-prompt-variables-title">
          {ADMIN_COPY.settings.labels.allowedVariables}
        </h2>
        <div className="admin-ai-variable-list">
          {prompt.variables.map((variable) => (
            <article className="admin-ai-variable" key={variable.name}>
              <div>
                <strong>{`{{${variable.name}}}`}</strong>
                <span>{variable.label}</span>
              </div>
              <p>{variable.description}</p>
              <small>
                {variable.required
                  ? ADMIN_COPY.settings.labels.required
                  : `Fallback: ${variable.fallback ?? ""}`}
              </small>
              <button
                className="admin-secondary-button"
                onClick={() => onInsertVariable(variable.name)}
                type="button"
              >
                {ADMIN_COPY.settings.actions.insertVariable}
              </button>
            </article>
          ))}
        </div>
      </section>
      <section aria-labelledby="admin-ai-prompt-history-title">
        <h2 id="admin-ai-prompt-history-title">
          {ADMIN_COPY.settings.labels.history}
        </h2>
        <div className="admin-ai-version-list">
          {prompt.versions.map((version) => (
            <article className="admin-ai-version" key={version.id}>
              <button
                aria-pressed={version.id === selectedVersion?.id}
                className={
                  version.id === selectedVersion?.id
                    ? "admin-ai-version-button admin-ai-version-button-active"
                    : "admin-ai-version-button"
                }
                onClick={() => onSelectVersion(version.id)}
                type="button"
              >
                <strong>{`Version ${version.version_number}`}</strong>
              </button>
              <div className="admin-ai-version-badges">
                {version.id === prompt.active_version_id ? (
                  <span>{ADMIN_COPY.settings.labels.active}</span>
                ) : null}
                {version.id === prompt.default_version_id ? (
                  <span>{ADMIN_COPY.settings.labels.seededDefault}</span>
                ) : null}
              </div>
              <span>{formatDate(version.created_at)}</span>
              {version.change_note ? <p>{version.change_note}</p> : null}
            </article>
          ))}
        </div>
        {selectedVersion ? (
          <section
            className="admin-ai-version-body"
            aria-labelledby="admin-ai-version-body-title"
          >
            <h3 id="admin-ai-version-body-title">
              {ADMIN_COPY.settings.labels.versionBody}{" "}
              {selectedVersion.version_number}
            </h3>
            <pre>{selectedVersion.body}</pre>
            {selectedVersion.id !== prompt.active_version_id ? (
              <button
                className="admin-primary-button"
                disabled={isBusy}
                onClick={() => onActivateVersion(selectedVersion.id)}
                type="button"
              >
                {ADMIN_COPY.settings.actions.activateVersion}
              </button>
            ) : null}
          </section>
        ) : null}
      </section>
    </aside>
  );
}

function formatValidationError(error: AdminPromptValidationError) {
  const baseMessage =
    ADMIN_COPY.settings.validationErrors[
      error.code as keyof typeof ADMIN_COPY.settings.validationErrors
    ] ?? error.message;

  return error.variableName
    ? `${baseMessage} (${error.variableName})`
    : baseMessage;
}

function formatWorkflow(workflow: AdminPromptWorkflow) {
  if (workflow === "fabric_render") {
    return "Canapés";
  }

  if (workflow === "in_home_simulation") {
    return "In-home";
  }

  return workflow;
}

function groupPromptsByWorkflow(prompts: AdminPromptListItem[]) {
  const groups: Array<{
    prompts: AdminPromptListItem[];
    workflow: AdminPromptWorkflow;
  }> = [];

  for (const prompt of prompts) {
    const group = groups.find((item) => item.workflow === prompt.workflow);

    if (group) {
      group.prompts.push(prompt);
    } else {
      groups.push({
        prompts: [prompt],
        workflow: prompt.workflow,
      });
    }
  }

  return groups;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(ADMIN_LOCALE, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function createDefaultDependencies(
  redirect: (path: string) => void,
): AdminSettingsPageDependencies {
  return {
    async activateAiPromptVersion(accessToken, promptKey, versionId) {
      const data = await requestAdminJson(
        accessToken,
        `/api/admin/ai-prompts/${encodeURIComponent(promptKey)}/versions/${encodeURIComponent(versionId)}/activate`,
        {
          method: "POST",
        },
      );

      return data.prompt as AdminPromptDetail;
    },
    async clearTrustedDevice() {
      await fetch("/api/admin/logout", {
        method: "POST",
      });
    },
    async getAccessToken() {
      const supabase = getBrowserSupabaseClient();
      const { data } = await supabase.auth.getSession();

      return data.session?.access_token ?? null;
    },
    async getAiPrompt(accessToken, promptKey) {
      const data = await requestAdminJson(
        accessToken,
        `/api/admin/ai-prompts/${encodeURIComponent(promptKey)}`,
      );

      return data.prompt as AdminPromptDetail;
    },
    async listAiPrompts(accessToken) {
      const data = await requestAdminJson(accessToken, "/api/admin/ai-prompts");

      return (data.prompts ?? []) as AdminPromptListItem[];
    },
    async previewAiPrompt(accessToken, promptKey, body) {
      const data = await requestAdminJson(
        accessToken,
        `/api/admin/ai-prompts/${encodeURIComponent(promptKey)}/preview`,
        {
          body: JSON.stringify({ body }),
          method: "POST",
        },
      );

      return data.preview as AdminPromptPreviewResult;
    },
    redirect,
    async refreshAccessToken() {
      const supabase = getBrowserSupabaseClient();
      const { data, error } = await supabase.auth.refreshSession();

      if (error) {
        return null;
      }

      return data.session?.access_token ?? null;
    },
    async resetAiPrompt(accessToken, promptKey) {
      const data = await requestAdminJson(
        accessToken,
        `/api/admin/ai-prompts/${encodeURIComponent(promptKey)}/reset`,
        {
          method: "POST",
        },
      );

      return data.prompt as AdminPromptDetail;
    },
    async saveAiPrompt(accessToken, promptKey, input) {
      const data = await requestAdminJson(
        accessToken,
        `/api/admin/ai-prompts/${encodeURIComponent(promptKey)}/versions`,
        {
          body: JSON.stringify(input),
          method: "POST",
        },
      );

      return data.prompt as AdminPromptDetail;
    },
    async signOut() {
      const supabase = getBrowserSupabaseClient();
      await supabase.auth.signOut();
    },
    async validateAiPrompt(accessToken, promptKey, body) {
      const data = await requestAdminJson(
        accessToken,
        `/api/admin/ai-prompts/${encodeURIComponent(promptKey)}/validate`,
        {
          body: JSON.stringify({ body }),
          method: "POST",
        },
      );

      return data.validation as AdminPromptValidationResult;
    },
    async verifyAdminSession(accessToken) {
      return fetch("/api/admin/session", {
        cache: "no-store",
        credentials: "same-origin",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
    },
  };
}

async function requestAdminJson(
  accessToken: string,
  path: string,
  init: RequestInit = {},
) {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(formatAdminApiErrorMessage(body));
  }

  return body.data ?? {};
}
