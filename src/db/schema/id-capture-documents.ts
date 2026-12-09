import {
  pgTable,
  serial,
  text,
  integer,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { idCaptureSessions } from "./id-capture-sessions";

/**
 * Uploaded ID/insurance document blobs for an id-capture session.
 * Schema only this phase — Phase 17 (Mobile Upload & Storage) writes rows.
 */
export const idCaptureDocuments = pgTable(
  "id_capture_documents",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => idCaptureSessions.id, { onDelete: "cascade" }),
    docType: text("doc_type").notNull(), // "dl_front" | "dl_back" | "insurance_front" | "insurance_back"
    blobUrl: text("blob_url").notNull(),
    blobPathname: text("blob_pathname"),
    mimeType: text("mime_type"),
    fileSizeBytes: integer("file_size_bytes"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("id_capture_documents_session_doc_type_unique_idx").on(
      table.sessionId,
      table.docType,
    ),
    index("id_capture_documents_session_id_idx").on(table.sessionId),
  ],
);
