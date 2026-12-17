/**
 * The Claude client for card/ID extraction.
 *
 * Default: Claude in Amazon Bedrock (the `bedrock-mantle` endpoint), so card and license
 * photos stay inside AWS under the AWS BAA. Setup the AWS account needs (BAA, model access,
 * zero data retention, a least-privilege IAM identity, CloudTrail) is in
 * docs/bedrock-hipaa-setup.md.
 *
 * - Auth is SigV4 only, from the standard AWS credential chain (AWS_ACCESS_KEY_ID /
 *   AWS_SECRET_ACCESS_KEY / AWS_SESSION_TOKEN, AWS_PROFILE, or a role). Bedrock bearer
 *   tokens (AWS_BEARER_TOKEN_BEDROCK) are ignored on purpose.
 * - The region is required (AWS_REGION): the endpoint resolves to that one region.
 * - The SDK's own logging is off, so no request or response detail reaches app logs.
 * - There is no silent fallback to the Anthropic API. EXTRACTION_PROVIDER=anthropic switches
 *   to it explicitly, for demo data only: that path has no BAA unless one is signed with Anthropic.
 *
 * Missing configuration throws an error that names the variable only, never a value.
 */
import Anthropic from "@anthropic-ai/sdk";
import { AnthropicBedrockMantle } from "@anthropic-ai/bedrock-sdk";

export type VisionProvider = "bedrock" | "anthropic";

/** Sonnet 5, not 5.5: bedrock-mantle serves 5.5 only in GovCloud West. The IAM policy allows this model only. */
const BEDROCK_DEFAULT_MODEL = "anthropic.claude-sonnet-5";
const ANTHROPIC_MODEL = "claude-sonnet-5-5";

/** One extraction call: photos in, a short JSON answer out. */
const TIMEOUT_MS = 60_000;
const MAX_RETRIES = 2;

export function visionProvider(env: NodeJS.ProcessEnv = process.env): VisionProvider {
  const raw = (env.EXTRACTION_PROVIDER ?? "bedrock").trim().toLowerCase();
  if (raw === "bedrock" || raw === "anthropic") return raw;
  throw new Error("EXTRACTION_PROVIDER must be bedrock or anthropic");
}

/** The model id sent with each request (and stored on the extraction job row). */
export function visionModel(env: NodeJS.ProcessEnv = process.env): string {
  return visionProvider(env) === "bedrock"
    ? env.BEDROCK_EXTRACTION_MODEL?.trim() || BEDROCK_DEFAULT_MODEL
    : ANTHROPIC_MODEL;
}

/** The messages surface both clients share. */
export type VisionClient = Pick<Anthropic, "messages">;

let cached: { provider: VisionProvider; client: VisionClient } | null = null;

export function createVisionClient(env: NodeJS.ProcessEnv = process.env): VisionClient {
  const provider = visionProvider(env);
  const common = { timeout: TIMEOUT_MS, maxRetries: MAX_RETRIES, logLevel: "off" as const };

  if (provider === "bedrock") {
    const awsRegion = env.AWS_REGION?.trim();
    if (!awsRegion) throw new Error("AWS_REGION not configured");
    // apiKey: null skips AWS_BEARER_TOKEN_BEDROCK, so only SigV4 credentials are used.
    return new AnthropicBedrockMantle({ ...common, awsRegion, apiKey: null });
  }

  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not configured");
  return new Anthropic({ ...common, apiKey });
}

/**
 * Lazy singleton (otp.ts convention): a missing env var must never crash module load or
 * unrelated routes.
 */
export function getVisionClient(): VisionClient {
  const provider = visionProvider();
  if (cached?.provider === provider) return cached.client;
  cached = { provider, client: createVisionClient() };
  return cached.client;
}
