export function renderPromptTemplate(
  body: string,
  values: Record<string, string>
): string {
  const allowedVariables = new Set(Object.keys(values));
  const rendered = body.replace(
    /\{\{([^{}]*)\}\}/g,
    (placeholder, rawName: string) => {
      if (!/^[a-z][a-z0-9_]*$/.test(rawName)) {
        throw new Error(`Malformed prompt variable placeholder: ${placeholder}`);
      }

      if (!allowedVariables.has(rawName)) {
        throw new Error(`Unknown prompt variable: ${rawName}`);
      }

      return values[rawName] ?? "";
    }
  );

  if (/\{\{|\}\}/.test(rendered)) {
    throw new Error("Malformed prompt variable placeholder");
  }

  return rendered;
}
