/*
RU: Этот файл нужен для страницы Reglages в админке.
RU: Пользователь видит список prompt IA, поле для текста и разрешенные переменные.
RU: Пользователь может выбрать prompt, изменить текст, проверить его, посмотреть пример, сохранить или вернуть текст по умолчанию.
FR: Ce fichier sert a la page Reglages dans l'administration.
FR: L'utilisateur voit la liste des prompts IA, le champ de texte et les variables autorisees.
FR: L'utilisateur peut choisir un prompt, modifier le texte, le verifier, voir un exemple, enregistrer ou revenir au texte par defaut.
*/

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
import { ADMIN_COPY } from "./admin-copy";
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
  // RU: Эти значения подключают переходы страницы и набор действий для запросов.
  // FR: Ces valeurs relient les changements de page et les actions pour les demandes.
  const router = useRouter();
  const defaultDependencies = useMemo(
    () => createDefaultDependencies((path) => router.replace(path)),
    [router],
  );
  const activeDependencies = dependencies ?? defaultDependencies;

  // RU: Эти значения хранят сообщения, выбранный prompt и текст в поле.
  // FR: Ces valeurs gardent les informations visibles et le prompt choisi.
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
  const [validation, setValidation] =
    useState<AdminPromptValidationResult | null>(null);

  // RU: Эта ссылка помогает вернуть курсор в поле prompt после вставки переменной.
  // FR: Ce lien aide a remettre le curseur dans le champ prompt apres l'insertion d'une variable.
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  // RU: Этот автоматический блок проверяет, можно ли открыть админку.
  // FR: Ce bloc automatique verifie si l'administration peut etre ouverte.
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

  // RU: Этот автоматический блок загружает список prompt после входа администратора.
  // FR: Ce bloc automatique charge la liste des prompts apres l'entree de l'administrateur.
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

  // RU: Этот автоматический блок загружает выбранный prompt и кладет его текст в поле.
  // FR: Ce bloc automatique charge le prompt choisi et place son texte dans le champ.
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

  // RU: Эта функция запускается кнопкой Valider и проверяет текст prompt.
  // FR: Cette fonction est lancee par le bouton Valider et verifie le texte du prompt.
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

  // RU: Эта функция запускается кнопкой Previsualiser и показывает пример prompt.
  // FR: Cette fonction est lancee par le bouton Previsualiser et montre un exemple du prompt.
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

  // RU: Эта функция запускается кнопкой Enregistrer и сохраняет новый текст prompt.
  // FR: Cette fonction est lancee par le bouton Enregistrer et sauvegarde le nouveau texte du prompt.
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

  // RU: Эта функция запускается кнопкой Reinitialiser и возвращает текст по умолчанию.
  // FR: Cette fonction est lancee par le bouton Reinitialiser et remet le texte par defaut.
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

  // RU: Эта функция обновляет экран после сохранения или возврата prompt.
  // FR: Cette fonction met a jour l'ecran apres l'enregistrement ou le retour du prompt.
  function updateActivePrompt(updatedPrompt: AdminPromptDetail) {
    setPrompt(updatedPrompt);
    setDraftBody(updatedPrompt.active_version?.body ?? "");
    setChangeNote("");
    setPreview(null);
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

  // RU: Эта функция запускается при вводе текста в поле prompt.
  // FR: Cette fonction est lancee quand le texte change dans le champ prompt.
  function handlePromptBodyChange(event: ChangeEvent<HTMLTextAreaElement>) {
    setDraftBody(event.target.value);
    setPreview(null);
    setValidation(null);
    setFeedbackMessage(null);
  }

  // RU: Эта функция запускается при выборе prompt в левом списке.
  // FR: Cette fonction est lancee quand un prompt est choisi dans la liste de gauche.
  function handleSelectPrompt(promptKey: string) {
    if (promptKey === selectedPromptKey) {
      setPromptReloadNonce((currentValue) => currentValue + 1);
      return;
    }

    setSelectedPromptKey(promptKey);
  }

  // RU: Эта функция запускается кнопкой Inserer и добавляет переменную в текст.
  // FR: Cette fonction est lancee par le bouton Inserer et ajoute une variable au texte.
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
        {/* RU: Эта область сообщает, что проверка доступа еще идет. */}
        {/* FR: Cette zone indique que la verification de l'acces est en cours. */}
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
        {/* RU: Эта область сообщает, что доступ к админке закрыт. */}
        {/* FR: Cette zone indique que l'acces a l'administration est ferme. */}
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
      {/* RU: Эта область показывает Reglages с выбором prompt, редактором и переменными. */}
      {/* FR: Cette zone montre Reglages avec le choix du prompt, l'editeur et les variables. */}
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
              onInsertVariable={insertVariable}
              prompt={prompt}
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
      {/* RU: Эта область показывает prompt, которые можно выбрать. */}
      {/* FR: Cette zone montre les prompts que l'on peut choisir. */}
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
      {/* RU: Эта область показывает описание prompt и поле для текста. */}
      {/* FR: Cette zone montre la description du prompt et le champ de texte. */}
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
          {/* RU: Эта область показывает пример prompt с подставленными значениями. */}
          {/* FR: Cette zone montre un exemple du prompt avec les valeurs ajoutees. */}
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
  onInsertVariable,
  prompt,
}: {
  onInsertVariable(variableName: string): void;
  prompt: AdminPromptDetail | null;
}) {
  if (!prompt) {
    return <aside className="admin-ai-prompt-sidebar" />;
  }

  return (
    <aside className="admin-ai-prompt-sidebar">
      {/* RU: Эта область показывает только разрешенные переменные, без версий prompt. */}
      {/* FR: Cette zone montre seulement les variables autorisees, sans versions du prompt. */}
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

function createDefaultDependencies(
  redirect: (path: string) => void,
): AdminSettingsPageDependencies {
  return {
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
