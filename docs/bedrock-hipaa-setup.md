# Card reader on Claude in Amazon Bedrock: AWS setup for HIPAA

The card and ID reader (`src/lib/id-capture/vision-client.ts`) calls Claude through
**Claude in Amazon Bedrock** (the `bedrock-mantle` endpoint,
`https://bedrock-mantle.{region}.api.aws/anthropic/v1/messages`). Photos go from our server
to AWS over TLS, signed with SigV4. They never go to Anthropic's own API.

The code is ready. These steps happen in the AWS account and only an account owner/admin
can do them. Do them in order, before any real patient photo is read.

## 1. Accept the AWS Business Associate Addendum (BAA)

- AWS console → **AWS Artifact** → Agreements → accept the **AWS Business Associate Addendum**
  for the account (or for the whole AWS Organization).
- Amazon Bedrock is on AWS's HIPAA eligible services list:
  https://aws.amazon.com/compliance/services-in-scope/HIPAA_BAA/
- Ask your AWS account team to confirm in writing that the `bedrock-mantle` endpoint is
  covered. AWS's public pages list "Amazon Bedrock" without naming endpoints.

## 2. Pick one region and enable the model

- Use **`us-east-1`** with **Claude Sonnet 5** (model id `anthropic.claude-sonnet-5`). As of
  December 2026 it's the only commercial US region that serves Sonnet 5 on `bedrock-mantle`.
- **Don't use Claude Sonnet 5.5 here.** On `bedrock-mantle` AWS offers it only in GovCloud West,
  so in `us-east-1` the endpoint answers that the model "does not exist". The Bedrock model
  catalog still shows it, because the catalog covers the separate `bedrock-runtime` endpoint.
  Check the model cards before changing model or region:
  [Sonnet 5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5.html),
  [Sonnet 5.5](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-sonnet-5-5.html).
- There's no model to switch on: AWS retired the **Model access** page, and models enable on
  first use. Anthropic models need a one-time use-case form per account (or once in the
  organization's management account). If it's missing, open the model from the Bedrock console's
  **Model catalog** and submit it.

## 3. Turn data retention off (`none`) on `bedrock-mantle`

Bedrock keeps a separate retention setting per endpoint, and new accounts start at `inherit`
(the model's default, which can let AWS keep inputs for abuse review). Set `none` on
`bedrock-mantle` for the region you picked. As of this writing there's no console screen for
it. An admin runs this with their own credentials:

```bash
curl -X PUT https://bedrock-mantle.us-east-1.api.aws/v1/data_retention \
  --aws-sigv4 "aws:amz:us-east-1:bedrock-mantle" \
  -u "$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY" \
  -H "x-amz-security-token: $AWS_SESSION_TOKEN" \
  -H "content-type: application/json" \
  -d '{ "mode": "none" }'
```

Run the same command without `-X PUT`, the `content-type` header and `-d` to check it. It should
return `"mode":"none"`. The setting covers everyone who uses `bedrock-mantle` in that account and
region, and models that require retention (such as Claude Fable 5) are unavailable under `none`.
Sonnet 5 works with it.

Source: https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html

## 4. Create a least-privilege identity for the app

Create an IAM identity used **only** by this app:

- **Allow** only `bedrock-mantle:CreateInference`, on the account's default project in
  `us-east-1`, and only for Claude Sonnet 5. This action has no model ARN, so the model is
  limited with the `bedrock-mantle:Model` condition key.
- **Deny** `bedrock-mantle:CallWithBearerToken` (the app signs with SigV4 and never uses
  Bedrock API keys; the code also ignores `AWS_BEARER_TOKEN_BEDROCK`).
- No other Bedrock, S3 or IAM permissions.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "CardReaderInference",
      "Effect": "Allow",
      "Action": "bedrock-mantle:CreateInference",
      "Resource": "arn:aws:bedrock-mantle:us-east-1:<ACCOUNT_ID>:project/default",
      "Condition": { "StringEquals": { "bedrock-mantle:Model": "anthropic.claude-sonnet-5" } }
    },
    { "Sid": "NoBearerTokens", "Effect": "Deny", "Action": "bedrock-mantle:CallWithBearerToken", "Resource": "*" }
  ]
}
```

Replace `<ACCOUNT_ID>` with the 12-digit AWS account ID. If you change the model or region later,
change this policy too, or the calls are denied.

Credentials:
- **Local dev (your Mac):** an IAM user with this policy and an access key. Put the key in
  `.env.local` only (gitignored). Rotate it every 90 days. Without keys in `.env.local`, the
  AWS SDK falls back to `~/.aws` (default profile or `AWS_PROFILE`), so make sure whatever it
  finds there belongs to the account covered by the BAA.
- **Production (Vercel):** prefer Vercel's OIDC federation to an IAM role with this policy,
  so no long-lived key is stored. This needs a small follow-up in the code (pass Vercel's
  AWS credentials provider to the client).

## 5. Logging

- **CloudTrail:** make sure a trail is on for the account, with its log bucket encrypted
  (SSE-KMS) and access limited to admins. Claude in Amazon Bedrock emits CloudTrail and
  CloudWatch logs; keep at least 30 days.
- **Bedrock model invocation logging:** leave it **off**. It would store full prompts
  (the card images) and outputs. If you ever turn it on, send it only to a KMS-encrypted S3
  bucket with restricted access and a retention rule, and treat that bucket as PHI.
- **App logs:** the SDK logger is off. A failed read prints one line with only the error
  type, HTTP status and, for a setup problem, the missing setting's name
  (e.g. `[extraction] failed code=INTERNAL error=Error config="AWS_REGION not configured"`). The extracted fields are stored in Neon (see below).

## 6. App environment variables

```
EXTRACTION_PROVIDER=bedrock          # the default; "anthropic" is for demo data only
AWS_REGION=us-east-1                 # the region from step 2
AWS_ACCESS_KEY_ID=...                # from step 4 (dev only)
AWS_SECRET_ACCESS_KEY=...
# BEDROCK_EXTRACTION_MODEL=anthropic.claude-sonnet-5   # optional override; this is the default
```

Leave `BEDROCK_EXTRACTION_MODEL` unset to use Sonnet 5. If you override it, pick a model that
`bedrock-mantle` serves in your region (step 2) and allow it in the IAM policy (step 4).

`ANTHROPIC_API_KEY` is no longer used by the card reader unless `EXTRACTION_PROVIDER=anthropic`.

## Still needed outside AWS

The photos and extracted details also touch these vendors. Each needs its own BAA (often
only on certain plans) before real patient data is used:

- **Vercel** (hosting, and Blob storage for the phone-captured photos)
- **Neon** (Postgres; stores the extracted fields on each extraction job)
- **Twilio** (Verify texts to the patient's phone number)
