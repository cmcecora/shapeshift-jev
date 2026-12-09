import {
  pgTable,
  serial,
  text,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

/**
 * Pre-account session for the AI ID Capture onboarding flow (v1.1).
 * sessionToken is nullable — signCaptureToken(id) can only run once the row
 * has an id, so createSession() inserts null then UPDATEs it once signed.
 * status flow: awaiting_otp -> awaiting_upload -> processing -> review -> confirmed
 *              (or -> abandoned_for_manual | expired at any point)
 * handoffToken/handoffExpiresAt/handoffConsumedAt are a separate, single-use
 * QR handoff credential — not a reuse of sessionToken (D-01).
 */
export const idCaptureSessions = pgTable(
  "id_capture_sessions",
  {
    id: serial("id").primaryKey(),
    sessionToken: text("session_token").unique(), // signed HMAC string from token.ts — set via UPDATE after insert
    phone: text("phone"), // E.164, set once normalized
    otpVerifiedAt: timestamp("otp_verified_at", { withTimezone: true }),
    status: text("status").notNull().default("awaiting_otp"),
    // "awaiting_otp" | "awaiting_upload" | "processing" | "review" |
    // "confirmed" | "abandoned_for_manual" | "expired"
    confirmedFields: jsonb("confirmed_fields"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    handoffToken: text("handoff_token").unique(), // 43-char base64url from randomBytes(32); NULL until first issue
    handoffExpiresAt: timestamp("handoff_expires_at", { withTimezone: true }),
    handoffConsumedAt: timestamp("handoff_consumed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("id_capture_sessions_status_idx").on(table.status),
    index("id_capture_sessions_phone_idx").on(table.phone),
    index("id_capture_sessions_expires_at_idx").on(table.expiresAt),
    index("id_capture_sessions_created_at_idx").on(table.createdAt),
  ],
);
