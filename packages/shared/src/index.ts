export type AppEnvironment = "dev" | "prod" | "local";

export function parseAppEnvironment(value: string | undefined): AppEnvironment {
  if (value === "dev" || value === "prod") {
    return value;
  }

  return "local";
}

export type PromptVariableDefinition = {
  name: string;
  label: string;
  description: string;
  required: boolean;
  example: string;
  fallback?: string | null;
};

export type PromptTemplateErrorCode =
  | "blank_body"
  | "body_too_long"
  | "duplicate_variable_definition"
  | "invalid_variable_definition"
  | "malformed_placeholder"
  | "missing_required_variable"
  | "missing_runtime_value"
  | "unknown_variable";

export type PromptTemplateError = {
  code: PromptTemplateErrorCode;
  message: string;
  variableName?: string;
};

export type PromptTemplateValidationResult = {
  ok: boolean;
  variablesUsed: string[];
  errors: PromptTemplateError[];
};

export type PromptTemplateRenderResult = PromptTemplateValidationResult & {
  rendered?: string;
};

export type ValidatePromptTemplateInput = {
  body: string;
  variables: PromptVariableDefinition[];
  maxBodyLength?: number;
};

export type RenderPromptTemplateInput = ValidatePromptTemplateInput & {
  values: Record<string, string | number | boolean | null | undefined>;
};

const VARIABLE_NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const PLACEHOLDER_PATTERN = /\{\{([^{}]*)\}\}/g;

export function validatePromptTemplate(
  input: ValidatePromptTemplateInput,
): PromptTemplateValidationResult {
  const body = input.body;
  const errors: PromptTemplateError[] = [];
  const variableMap = buildVariableMap(input.variables, errors);

  if (body.trim().length === 0) {
    errors.push({
      code: "blank_body",
      message: "Prompt body is required.",
    });
  }

  if (
    typeof input.maxBodyLength === "number" &&
    Number.isFinite(input.maxBodyLength) &&
    input.maxBodyLength >= 0 &&
    body.length > input.maxBodyLength
  ) {
    errors.push({
      code: "body_too_long",
      message: `Prompt body must be ${input.maxBodyLength} characters or fewer.`,
    });
  }

  const { malformedPlaceholders, variablesUsed } = parsePromptVariables(body);

  for (const placeholder of malformedPlaceholders) {
    errors.push({
      code: "malformed_placeholder",
      message: `Malformed prompt variable placeholder: ${placeholder}`,
    });
  }

  for (const variableName of variablesUsed) {
    if (!variableMap.has(variableName)) {
      errors.push({
        code: "unknown_variable",
        message: `Unknown prompt variable: ${variableName}`,
        variableName,
      });
    }
  }

  for (const variable of input.variables) {
    if (variable.required && !variablesUsed.includes(variable.name)) {
      errors.push({
        code: "missing_required_variable",
        message: `Required prompt variable is missing: ${variable.name}`,
        variableName: variable.name,
      });
    }
  }

  return {
    errors,
    ok: errors.length === 0,
    variablesUsed,
  };
}

export function renderPromptTemplate(
  input: RenderPromptTemplateInput,
): PromptTemplateRenderResult {
  const validation = validatePromptTemplate(input);
  const errors = [...validation.errors];
  const variableMap = buildVariableMap(input.variables, errors);

  if (validation.ok) {
    for (const variableName of validation.variablesUsed) {
      const definition = variableMap.get(variableName);
      if (!definition) {
        continue;
      }
      const value = input.values[variableName];
      const hasValue = value !== undefined && value !== null;
      const hasFallback =
        definition.fallback !== undefined && definition.fallback !== null;

      if (!hasValue && !hasFallback) {
        errors.push({
          code: "missing_runtime_value",
          message: `Runtime value is missing for prompt variable: ${variableName}`,
          variableName,
        });
      }
    }
  }

  if (errors.length > 0) {
    return {
      errors,
      ok: false,
      variablesUsed: validation.variablesUsed,
    };
  }

  return {
    errors: [],
    ok: true,
    rendered: input.body.replace(
      PLACEHOLDER_PATTERN,
      (_placeholder, rawName: string) => {
        const definition = variableMap.get(rawName);
        const value = input.values[rawName];
        if (value === undefined || value === null) {
          return definition?.fallback ?? "";
        }
        return String(value);
      },
    ),
    variablesUsed: validation.variablesUsed,
  };
}

export function renderPromptTemplatePreview(
  input: ValidatePromptTemplateInput,
): PromptTemplateRenderResult {
  const values: Record<string, string> = {};
  for (const variable of input.variables) {
    values[variable.name] = variable.example;
  }

  return renderPromptTemplate({
    ...input,
    values,
  });
}

function buildVariableMap(
  variables: PromptVariableDefinition[],
  errors: PromptTemplateError[],
): Map<string, PromptVariableDefinition> {
  const variableMap = new Map<string, PromptVariableDefinition>();

  for (const variable of variables) {
    if (!VARIABLE_NAME_PATTERN.test(variable.name)) {
      errors.push({
        code: "invalid_variable_definition",
        message: `Invalid prompt variable definition: ${variable.name}`,
        variableName: variable.name,
      });
      continue;
    }

    if (variableMap.has(variable.name)) {
      errors.push({
        code: "duplicate_variable_definition",
        message: `Duplicate prompt variable definition: ${variable.name}`,
        variableName: variable.name,
      });
      continue;
    }

    variableMap.set(variable.name, variable);
  }

  return variableMap;
}

function parsePromptVariables(body: string): {
  malformedPlaceholders: string[];
  variablesUsed: string[];
} {
  const malformedPlaceholders: string[] = [];
  const variablesUsed: string[] = [];
  const seenVariables = new Set<string>();
  const matchedRanges: Array<{ end: number; start: number }> = [];

  for (const match of body.matchAll(PLACEHOLDER_PATTERN)) {
    const placeholder = match[0];
    const rawName = match[1] ?? "";
    const start = match.index ?? 0;
    matchedRanges.push({ end: start + placeholder.length, start });

    if (!VARIABLE_NAME_PATTERN.test(rawName)) {
      malformedPlaceholders.push(placeholder);
      continue;
    }

    if (!seenVariables.has(rawName)) {
      seenVariables.add(rawName);
      variablesUsed.push(rawName);
    }
  }

  const openIndexes = allIndexesOf(body, "{{");
  for (const index of openIndexes) {
    if (!matchedRanges.some((range) => range.start === index)) {
      malformedPlaceholders.push(readMalformedPlaceholder(body, index));
    }
  }

  const closeIndexes = allIndexesOf(body, "}}");
  for (const index of closeIndexes) {
    if (!matchedRanges.some((range) => range.end === index + 2)) {
      malformedPlaceholders.push("}}");
    }
  }

  return {
    malformedPlaceholders: uniqueStrings(malformedPlaceholders),
    variablesUsed,
  };
}

function allIndexesOf(value: string, search: string): number[] {
  const indexes: number[] = [];
  let index = value.indexOf(search);
  while (index !== -1) {
    indexes.push(index);
    index = value.indexOf(search, index + search.length);
  }
  return indexes;
}

function readMalformedPlaceholder(body: string, start: number): string {
  const end = body.indexOf("}}", start + 2);
  if (end === -1) {
    return "{{";
  }
  return body.slice(start, end + 2);
}

function uniqueStrings(values: string[]): string[] {
  return Array.from(new Set(values));
}
