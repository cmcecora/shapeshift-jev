import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  jsonb,
  index,
} from "drizzle-orm/pg-core";
import { idCaptureSessions } from "./id-capture-sessions";

/**
 * AI extraction job tracking for an id-capture session's uploaded documents.
 * Schema only this phase — Phase 18 (AI Extraction Service) writes rows.
 * status flow: pending -> processing -> complete | failed
 */
export const idCaptureExtractionJobs = pgTable(
  "id_capture_extraction_jobs",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => idCaptureSessions.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // "pending" | "processing" | "complete" | "failed"
    model: text("model"), // pinned model ID actually used — mirrors contentGenerationJobs.model
    extractedFields: jsonb("extracted_fields"),
    confidence: jsonb("confidence"),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // 19-03 (D-07): set once the wizard has consumed the extraction result —
    // server-side bookkeeping for the consumption-ack endpoint. Nullable, no
    // default: most jobs are never explicitly acknowledged.
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("id_capture_extraction_jobs_session_id_idx").on(table.sessionId),
    index("id_capture_extraction_jobs_status_idx").on(table.status),
    index("id_capture_extraction_jobs_created_at_idx").on(table.createdAt),
  ],
);
