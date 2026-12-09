// id-capture schema surface (shared Neon DB — tables already exist upstream).
// Only the id-capture tables are re-exported: this repo has no other schema.
export * from "./id-capture-sessions";
export * from "./id-capture-documents";
export * from "./id-capture-extraction-jobs";
