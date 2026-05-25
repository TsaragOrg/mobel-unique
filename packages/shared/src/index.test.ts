import { describe, expect, it } from "vitest";
import {
  parseAppEnvironment,
  renderPromptTemplate,
  renderPromptTemplatePreview,
  validatePromptTemplate,
  type PromptVariableDefinition,
} from "./index";

describe("parseAppEnvironment", () => {
  it("accepts supported deployed environments", () => {
    expect(parseAppEnvironment("dev")).toBe("dev");
    expect(parseAppEnvironment("prod")).toBe("prod");
  });

  it("falls back to local for unknown values", () => {
    expect(parseAppEnvironment(undefined)).toBe("local");
    expect(parseAppEnvironment("staging")).toBe("local");
  });
});

const placementVariables: PromptVariableDefinition[] = [
  {
    description: "Room width in metres.",
    example: "4.2",
    label: "Room width",
    name: "room_width",
    required: true,
  },
  {
    description: "Sofa width in metres.",
    example: "2.8",
    label: "Sofa width",
    name: "sofa_width",
    required: true,
  },
  {
    description: "Optional corrective feedback.",
    example: "Keep the sofa centered.",
    fallback: "",
    label: "Feedback",
    name: "feedback_block",
    required: false,
  },
];

describe("validatePromptTemplate", () => {
  it("accepts known variables and returns variables in first-use order", () => {
    const result = validatePromptTemplate({
      body:
        "Room {{room_width}}. Sofa {{sofa_width}}. Again {{room_width}}.",
      variables: placementVariables,
    });

    expect(result).toEqual({
      errors: [],
      ok: true,
      variablesUsed: ["room_width", "sofa_width"],
    });
  });

  it("rejects unknown variables", () => {
    const result = validatePromptTemplate({
      body: "Room {{room_width}} with {{unknown_value}}.",
      variables: placementVariables,
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual({
      code: "unknown_variable",
      message: "Unknown prompt variable: unknown_value",
      variableName: "unknown_value",
    });
  });

  it("rejects missing required variables", () => {
    const result = validatePromptTemplate({
      body: "Room {{room_width}}.",
      variables: placementVariables,
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual({
      code: "missing_required_variable",
      message: "Required prompt variable is missing: sofa_width",
      variableName: "sofa_width",
    });
  });

  it("rejects malformed placeholders", () => {
    const result = validatePromptTemplate({
      body: "Room {{ room_width }}.",
      variables: placementVariables,
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual({
      code: "malformed_placeholder",
      message: "Malformed prompt variable placeholder: {{ room_width }}",
    });
  });

  it("rejects blank and over-limit prompt bodies", () => {
    expect(
      validatePromptTemplate({
        body: "   ",
        variables: placementVariables,
      }).errors,
    ).toContainEqual({
      code: "blank_body",
      message: "Prompt body is required.",
    });

    expect(
      validatePromptTemplate({
        body: "abcdef",
        maxBodyLength: 5,
        variables: placementVariables,
      }).errors,
    ).toContainEqual({
      code: "body_too_long",
      message: "Prompt body must be 5 characters or fewer.",
    });
  });
});

describe("renderPromptTemplate", () => {
  it("renders values and optional fallbacks", () => {
    const result = renderPromptTemplate({
      body:
        "{{feedback_block}} Room {{room_width}}m. Sofa {{sofa_width}}m.",
      values: {
        room_width: "4.2",
        sofa_width: "2.8",
      },
      variables: placementVariables,
    });

    expect(result).toEqual({
      errors: [],
      ok: true,
      rendered: " Room 4.2m. Sofa 2.8m.",
      variablesUsed: ["feedback_block", "room_width", "sofa_width"],
    });
  });

  it("rejects missing runtime values without a fallback", () => {
    const result = renderPromptTemplate({
      body: "Room {{room_width}}. Sofa {{sofa_width}}.",
      values: {
        room_width: "4.2",
      },
      variables: placementVariables,
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual({
      code: "missing_runtime_value",
      message: "Runtime value is missing for prompt variable: sofa_width",
      variableName: "sofa_width",
    });
  });
});

describe("renderPromptTemplatePreview", () => {
  it("renders with example values", () => {
    const result = renderPromptTemplatePreview({
      body: "{{feedback_block}} Room {{room_width}}m. Sofa {{sofa_width}}m.",
      variables: placementVariables,
    });

    expect(result).toMatchObject({
      errors: [],
      ok: true,
      rendered: "Keep the sofa centered. Room 4.2m. Sofa 2.8m.",
      variablesUsed: ["feedback_block", "room_width", "sofa_width"],
    });
  });
});
