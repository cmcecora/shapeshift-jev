import { neon } from "@neondatabase/serverless";
import { LRU, normalizeKey } from "@/lib/lru";

export const runtime = "nodejs";

export type TestMatch = {
  name: string;
  checks: string | null;
  type: string | null;
  fasting: boolean;
};

export type TestLookup = {
  entity: { kind: "symptom" | "disease"; id: number; name: string } | null;
  tests: TestMatch[];
};

type TestRow = {
  name: string;
  description: string | null;
  type: string | null;
  preparation_info: string | null;
};

const cache = new LRU<string, TestLookup>(500);

const toMatches = (rows: TestRow[]): TestMatch[] =>
  rows.map((t) => ({
    name: t.name,
    checks: t.description,
    type: t.type,
    fasting: !!t.preparation_info?.toLowerCase().includes("fast"),
  }));

// ponytail: name/alias ILIKE over the clinical names for now; swap match
// columns to common_name + aliases once the lay-name layer lands.
export async function GET(request: Request) {
  if (!process.env.DATABASE_URL) {
    return Response.json({ error: "DATABASE_URL not configured" }, { status: 503 });
  }
  // Lazy init: the dev server was started before DATABASE_URL existed, so a
  // module-scope neon() would hold an empty connection string forever.
  const sql = neon(process.env.DATABASE_URL);

  const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase();
  if (!q || q.length < 2) return Response.json({ error: "Expected ?q=" }, { status: 400 });

  const key = normalizeKey(q);
  const hit = cache.get(key);
  if (hit) return Response.json({ ...hit, cached: true });

  try {
    const pattern = `%${q}%`;
    // Exact-name match first, then rows that actually have lab test edges, then
    // alphabetical. Lab = blood/imaging: the 'other' type is LOINC survey and
    // assessment codes (e.g. "CMS - Skin Conditions") that are not orderable tests.
    const symptomRows = (await sql`
      SELECT s.id, COALESCE(s.common_name, s.name) AS name FROM symptoms s
      WHERE lower(s.name) LIKE ${pattern}
         OR lower(COALESCE(s.common_name, '')) LIKE ${pattern}
         OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(s.aliases) a WHERE lower(a) LIKE ${pattern})
      ORDER BY (lower(s.name) = ${q} OR lower(COALESCE(s.common_name, '')) = ${q}) DESC,
               EXISTS (SELECT 1 FROM symptoms_tests st JOIN tests lt ON lt.id = st.test_id
                       WHERE st.symptom_id = s.id AND lt.type IN ('blood', 'imaging')) DESC,
               s.name
      LIMIT 1`) as { id: number; name: string }[];

    let entity: { kind: "symptom" | "disease"; id: number; name: string } | null = null;
    let tests: TestRow[] = [];
    const symptom = symptomRows[0];

    if (symptom) {
      const t = (await sql`
        SELECT COALESCE(t.common_name, t.name) AS name, t.description, t.type, t.preparation_info
        FROM symptoms_tests st JOIN tests t ON t.id = st.test_id
        WHERE st.symptom_id = ${symptom.id} AND t.type IN ('blood', 'imaging') ORDER BY t.name`) as TestRow[];
      if (t.length) {
        entity = { kind: "symptom", id: symptom.id, name: symptom.name };
        tests = t;
      }
    }

    if (!entity) {
      const diseaseRows = (await sql`
        SELECT d.id, COALESCE(d.common_name, d.name) AS name FROM diseases d
        WHERE lower(d.name) LIKE ${pattern}
           OR lower(COALESCE(d.common_name, '')) LIKE ${pattern}
        ORDER BY (lower(d.name) = ${q} OR lower(COALESCE(d.common_name, '')) = ${q}) DESC,
                 -- EXISTS, not IN (SELECT ...): IN scanned all ~1M edges (24s for "diabetes").
                 EXISTS (SELECT 1 FROM diseases_tests dt JOIN tests lt ON lt.id = dt.test_id
                         WHERE dt.disease_id = d.id AND lt.type IN ('blood', 'imaging')) DESC,
                 d.name
        LIMIT 1`) as { id: number; name: string }[];
      const disease = diseaseRows[0];
      if (disease) {
        const t = (await sql`
          SELECT COALESCE(t.common_name, t.name) AS name, t.description, t.type, t.preparation_info
          FROM diseases_tests dt JOIN tests t ON t.id = dt.test_id
          WHERE dt.disease_id = ${disease.id} AND t.type IN ('blood', 'imaging') ORDER BY t.name`) as TestRow[];
        entity = { kind: "disease", id: disease.id, name: disease.name };
        tests = t;
      }
    }

    // Nothing with edges matched: return the best name match (or nothing) so
    // the UI can still show "no tests mapped" for a recognized term.
    if (!entity && symptom) entity = { kind: "symptom", id: symptom.id, name: symptom.name };

    const result: TestLookup = { entity, tests: toMatches(tests) };
    cache.set(key, result);
    return Response.json(result);
  } catch (err) {
    console.warn(`[db] lookup failed: ${err instanceof Error ? err.message : String(err)}`);
    return Response.json({ error: `lookup failed: ${err instanceof Error ? err.message : String(err)}` }, { status: 500 });
  }
}
