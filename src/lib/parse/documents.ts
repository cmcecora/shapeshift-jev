export type DocumentsData = { id: boolean; script: boolean };

export const ID_RE = /\b(id|identification|driver'?s licen[cs]e|licen[cs]e|passport|government id|photo id)\b/;
export const SCRIPT_RE = /\b(doctor'?s?|dr\.?)\s+(order|script|note|referral)\b|\b(script|prescription|rx|requisition|lab order)\b/;
export const UPLOAD_RE = /\b(upload|attach|add|send|scan|photo of|picture of)\b/;

/** Which upload boxes to show. Neither named ("upload documents") shows both. */
export function parseDocuments(text: string): DocumentsData {
  const t = text.toLowerCase().replace(/\bmember id\b/g, "");
  const id = ID_RE.test(t);
  const script = SCRIPT_RE.test(t);
  return id || script ? { id, script } : { id: true, script: true };
}

export function completeDocuments(d: DocumentsData) {
  return d.id && d.script ? 0.6 : 0.9;
}
