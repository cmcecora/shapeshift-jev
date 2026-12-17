import { describe, expect, test } from "bun:test";
import type Anthropic from "@anthropic-ai/sdk";
import { extractFromImages, extractionThinking, firstText } from "../id-capture/extraction";

const blocks = (list: unknown[]) => list as Anthropic.ContentBlock[];

describe("extraction thinking setting", () => {
  test("Sonnet 5 runs with thinking disabled", () => {
    expect(extractionThinking("anthropic.claude-sonnet-5")).toEqual({ type: "disabled" });
  });

  test("Sonnet 5.5 rejects disabled, so it gets between_tools", () => {
    expect(extractionThinking("anthropic.claude-sonnet-5-5")).toEqual({ type: "between_tools" });
    expect(extractionThinking("claude-sonnet-5-5")).toEqual({ type: "between_tools" });
  });

  test("other overrides keep the model's own default", () => {
    expect(extractionThinking("anthropic.claude-haiku-4-5")).toBeUndefined();
  });

  test("the request sent to Bedrock carries the model and its thinking setting", async () => {
    const vars = {
      EXTRACTION_PROVIDER: "bedrock",
      AWS_REGION: "us-east-1",
      AWS_ACCESS_KEY_ID: "test",
      AWS_SECRET_ACCESS_KEY: "test",
      BEDROCK_EXTRACTION_MODEL: "anthropic.claude-sonnet-5",
    };
    const savedEnv = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
    const savedFetch = globalThis.fetch;
    let url = "";
    let body: Record<string, unknown> = {};
    Object.assign(process.env, vars);
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input instanceof Request ? input.url : input);
      body = JSON.parse(String(init?.body));
      return Response.json({ type: "message", content: [{ type: "text", text: "{}" }] });
    }) as typeof fetch;
    try {
      await extractFromImages([{ buffer: Buffer.from("x"), mediaType: "image/jpeg", docKind: "insurance_card" }]);
    } finally {
      globalThis.fetch = savedFetch;
      for (const [key, value] of Object.entries(savedEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    expect(url).toBe("https://bedrock-mantle.us-east-1.api.aws/anthropic/v1/messages");
    expect(body.model).toBe("anthropic.claude-sonnet-5");
    expect(body.thinking).toEqual({ type: "disabled" });
  });
});

describe("reading the reply", () => {
  test("finds the text after a thinking block", () => {
    const content = blocks([
      { type: "thinking", thinking: "", signature: "s" },
      { type: "text", text: '{"documentType":"insurance_card"}' },
    ]);
    expect(firstText(content)).toBe('{"documentType":"insurance_card"}');
  });

  test("returns null when there is no text", () => {
    expect(firstText(blocks([{ type: "thinking", thinking: "", signature: "s" }]))).toBeNull();
    expect(firstText([])).toBeNull();
  });
});
