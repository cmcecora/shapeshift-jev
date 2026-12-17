import { parseFindLab } from "./findlab";

export type QuestionnaireData = { test: string | null; company: string | null; where: string | null };

/** Fallback when the card is reached by typing rather than handed off: "health questions for a cbc near 10016". */
export function parseQuestionnaire(text: string): QuestionnaireData {
  const f = parseFindLab(text);
  return { test: f.test, company: f.company, where: f.zip ?? f.place };
}

export function completeQuestionnaire(d: QuestionnaireData) {
  return d.test ? 0.8 : 0.5;
}
