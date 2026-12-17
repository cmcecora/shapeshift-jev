import { describe, expect, test } from "bun:test";
import { AnthropicBedrockMantle } from "@anthropic-ai/bedrock-sdk";
import { createVisionClient, visionModel, visionProvider } from "../id-capture/vision-client";

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv;

describe("vision client", () => {
  test("defaults to Claude in Amazon Bedrock", () => {
    expect(visionProvider(env({}))).toBe("bedrock");
    expect(visionModel(env({}))).toBe("anthropic.claude-sonnet-5-5");
  });

  test("model can be overridden for Bedrock only", () => {
    expect(visionModel(env({ BEDROCK_EXTRACTION_MODEL: "anthropic.claude-haiku-5-5" }))).toBe("anthropic.claude-haiku-5-5");
    expect(visionModel(env({ EXTRACTION_PROVIDER: "anthropic", BEDROCK_EXTRACTION_MODEL: "x" }))).toBe("claude-sonnet-5-5");
  });

  test("rejects an unknown provider instead of guessing", () => {
    expect(() => visionProvider(env({ EXTRACTION_PROVIDER: "openai" }))).toThrow("EXTRACTION_PROVIDER");
  });

  test("Bedrock needs a region and names only the variable", () => {
    expect(() => createVisionClient(env({}))).toThrow("AWS_REGION not configured");
  });

  test("Bedrock signs with SigV4 and ignores bearer tokens", () => {
    const client = createVisionClient(env({ AWS_REGION: "us-east-1", AWS_BEARER_TOKEN_BEDROCK: "should-be-ignored" }));
    expect(client).toBeInstanceOf(AnthropicBedrockMantle);
    expect((client as AnthropicBedrockMantle).apiKey ?? null).toBeNull();
    expect((client as AnthropicBedrockMantle).baseURL).toBe("https://bedrock-mantle.us-east-1.api.aws/anthropic");
  });

  test("the Anthropic API path is explicit and needs its key", () => {
    expect(() => createVisionClient(env({ EXTRACTION_PROVIDER: "anthropic" }))).toThrow("ANTHROPIC_API_KEY not configured");
  });
});

describe("extraction failure log line", () => {
  test("names a missing setting without any values", async () => {
    const { describeExtractionFailure } = await import("../id-capture/extraction-log");
    expect(describeExtractionFailure("INTERNAL", new Error("AWS_REGION not configured"))).toBe(
      '[extraction] failed code=INTERNAL error=Error config="AWS_REGION not configured"',
    );
  });

  test("never includes an upstream error's message", async () => {
    const { describeExtractionFailure } = await import("../id-capture/extraction-log");
    const err = Object.assign(new Error("member W123 Jane Doe"), { name: "PermissionDeniedError", status: 403 });
    const line = describeExtractionFailure("SDK_ERROR", err);
    expect(line).toBe("[extraction] failed code=SDK_ERROR error=PermissionDeniedError status=403");
    expect(line).not.toContain("Jane");
  });
});
