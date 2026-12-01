import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.SUPABASE_URL = "http://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  process.env.GEMINI_API_KEY = "test-gemini-key";
  process.env.INTERNAL_SERVICE_KEY = "test-internal-key";
});

import { reconcileAnalysisJobs, runAnalysis } from "./analyze.js";

// El cliente de Supabase y el SDK de Gemini son los reales: el único doble es fetch.

const gemini = { apiKey: "test-key", models: ["gemini-a", "gemini-b"] };
const HOUR = 3_600_000;
const past = () => new Date(Date.now() - HOUR).toISOString();
const future = () => new Date(Date.now() + HOUR).toISOString();

type Row = Record<string, unknown> & { id: string };

let sequence = 0;
function analysis(overrides: Record<string, unknown> = {}): Row {
  sequence += 1;
  const suffix = String(sequence).padStart(12, "0");
  return {
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${suffix}`,
    document_id: `bbbbbbbb-bbbb-4bbb-8bbb-${suffix}`,
    organization_id: "11111111-1111-4111-8111-111111111111",
    documents: { storage_path: `org/property/${suffix}.pdf` },
    status: "pending",
    attempt_count: 0,
    lease_until: null,
    next_retry_at: null,
    error_message: null,
    completed_at: null,
    created_at: new Date(Date.UTC(2026, 0, 1) + sequence * 1000).toISOString(),
    ...overrides,
  };
}

// Subconjunto de los filtros de PostgREST que usa mcp-ai.
function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of list) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  return [...parts, current];
}

function matches(row: Row, column: string, expression: string): boolean {
  if (column === "or" || column === "and") {
    const results = splitTopLevel(expression.slice(1, -1)).map((item) => {
      const group = /^(or|and)(\(.*\))$/.exec(item);
      if (group) return matches(row, group[1]!, group[2]!);
      const dot = item.indexOf(".");
      return matches(row, item.slice(0, dot), item.slice(dot + 1));
    });
    return column === "or" ? results.some(Boolean) : results.every(Boolean);
  }

  const dot = expression.indexOf(".");
  const operator = expression.slice(0, dot);
  const value = expression.slice(dot + 1);
  const actual = row[column];

  if (operator === "is" && value === "null") return actual === null;
  if (actual === null) return false;
  if (operator === "eq") return String(actual) === value;
  if (operator === "in") return value.slice(1, -1).split(",").includes(String(actual));

  const difference =
    typeof actual === "number"
      ? actual - Number(value)
      : Date.parse(String(actual)) - Date.parse(value);
  if (operator === "lt") return difference < 0;
  if (operator === "lte") return difference <= 0;
  if (operator === "gte") return difference >= 0;
  throw new Error(`Filtro no soportado por el doble: ${operator}`);
}

function fakeBackend(rows: Row[], { grantClaims = false } = {}) {
  const claimRequests: string[] = [];
  const writes: string[] = [];
  const geminiModelsCalled: string[] = [];

  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      headers: { "content-type": "application/json" },
    });

  vi.stubGlobal("fetch", async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));

    if (url.host === "generativelanguage.googleapis.com") {
      geminiModelsCalled.push(/models\/([^:]+):/.exec(url.pathname)![1]!);
      // No responde nunca: solo termina si alguien aborta la petición.
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    }

    if (url.pathname.startsWith("/storage/v1/object/")) {
      return new Response("%PDF-1.4");
    }

    if (url.pathname.endsWith("/rpc/claim_analysis_job")) {
      const { p_analysis_id } = JSON.parse(String(init.body)) as { p_analysis_id: string };
      claimRequests.push(p_analysis_id);
      const row = rows.find((candidate) => candidate.id === p_analysis_id);
      // Qué se reclama lo decide la función SQL; el reconciliador solo necesita que se le pida.
      if (!grantClaims || !row) return json([]);
      row.status = "processing";
      row.attempt_count = Number(row.attempt_count) + 1;
      row.lease_until = future();
      return json([
        {
          analysis_id: row.id,
          document_id: row.document_id,
          organization_id: row.organization_id,
          storage_path: (row.documents as { storage_path: string }).storage_path,
          attempt_count: row.attempt_count,
        },
      ]);
    }

    if (url.pathname === "/rest/v1/rpc/renew_analysis_job") return json(true);

    if (url.pathname === "/rest/v1/document_analyses") {
      const filters = [...url.searchParams].filter(
        ([key]) => !["select", "order", "limit"].includes(key),
      );
      const selected = rows.filter((row) =>
        filters.every(([column, expression]) => matches(row, column, expression)),
      );

      if (init.method === "PATCH") {
        const patch = JSON.parse(String(init.body)) as Record<string, unknown>;
        for (const row of selected) {
          Object.assign(row, patch);
          writes.push(row.id);
        }
        return new Response(null, { status: 204 });
      }

      const ordered = [...selected].sort((a, b) =>
        String(a.created_at).localeCompare(String(b.created_at)),
      );
      return json(ordered.slice(0, Number(url.searchParams.get("limit") ?? Infinity)));
    }

    throw new Error(`Petición no prevista: ${url.pathname}`);
  });

  return { claimRequests, writes, geminiModelsCalled };
}

// El reconciliador lanza los análisis sin esperarlos.
async function reconcileAndSettle(): Promise<void> {
  await reconcileAnalysisJobs(gemini);
  await new Promise((resolve) => setTimeout(resolve, 50));
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("reconcileAnalysisJobs — candidatos", () => {
  it("20 failed agotados no ocultan un pendiente nuevo", async () => {
    const exhausted = Array.from({ length: 20 }, () =>
      analysis({ status: "failed", attempt_count: 3 }),
    );
    const pending = analysis();
    const backend = fakeBackend([...exhausted, pending]);

    await reconcileAndSettle();

    expect(backend.claimRequests).toEqual([pending.id]);
  });

  it("reintenta lo vencido y deja en paz el backoff futuro y el lease vivo", async () => {
    const pending = analysis();
    const retryDue = analysis({ status: "failed", attempt_count: 1, next_retry_at: past() });
    const notEnqueued = analysis({ status: "failed" });
    const abandoned = analysis({ status: "processing", attempt_count: 1, lease_until: past() });
    const backoff = analysis({ status: "failed", attempt_count: 1, next_retry_at: future() });
    const running = analysis({ status: "processing", attempt_count: 1, lease_until: future() });
    const completed = analysis({ status: "completed", attempt_count: 1 });
    const backend = fakeBackend([
      pending,
      retryDue,
      notEnqueued,
      abandoned,
      backoff,
      running,
      completed,
    ]);

    await reconcileAndSettle();

    expect([...backend.claimRequests].sort()).toEqual(
      [pending.id, retryDue.id, notEnqueued.id, abandoned.id].sort(),
    );
  });
});

describe("reconcileAnalysisJobs — dentro de la petición", () => {
  it("no termina hasta que acaban los análisis que lanza", async () => {
    vi.useFakeTimers();
    const pending = analysis();
    const backend = fakeBackend([pending], { grantClaims: true });

    let finished = false;
    const reconcile = reconcileAnalysisJobs(gemini).then(() => {
      finished = true;
    });
    await vi.waitFor(() => expect(backend.geminiModelsCalled).toEqual(["gemini-a"]));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(finished).toBe(false);

    await vi.advanceTimersByTimeAsync(61_000);
    await reconcile;
    expect(pending.status).toBe("failed");
  });
});

describe("reconcileAnalysisJobs — trabajos agotados", () => {
  it("un processing agotado con lease vencido acaba failed con mensaje, y solo una vez", async () => {
    const stuck = analysis({ status: "processing", attempt_count: 3, lease_until: past() });
    const lastAttempt = analysis({
      status: "processing",
      attempt_count: 3,
      lease_until: future(),
    });
    const backend = fakeBackend([stuck, lastAttempt]);

    await reconcileAndSettle();
    await reconcileAndSettle();

    expect(stuck).toMatchObject({
      status: "failed",
      error_message: "El análisis se interrumpió y agotó sus 3 intentos",
      lease_until: null,
      next_retry_at: null,
      completed_at: expect.any(String),
    });
    expect(lastAttempt.status).toBe("processing");
    expect(backend.writes).toEqual([stuck.id]);
    expect(backend.claimRequests).toEqual([]);
  });
});

describe("runAnalysis — Gemini sin respuesta", () => {
  it("a los 120 s el análisis acaba failed y reintentable, sin probar otro modelo", async () => {
    vi.useFakeTimers();
    const row = analysis();
    const backend = fakeBackend([row], { grantClaims: true });
    let outcome: string | undefined;

    void runAnalysis(
      {
        analysisId: row.id,
        documentId: String(row.document_id),
        organizationId: String(row.organization_id),
        storagePath: "org/property/file.pdf",
      },
      "req-timeout",
      gemini,
    ).then((result) => {
      outcome = result;
    });
    await vi.waitFor(() => expect(backend.geminiModelsCalled).toEqual(["gemini-a"]));

    await vi.advanceTimersByTimeAsync(119_000);
    expect(outcome).toBeUndefined();

    await vi.advanceTimersByTimeAsync(2_000);
    expect(outcome).toBe("failed");
    expect(row).toMatchObject({
      status: "failed",
      error_message: "La IA tardó demasiado en responder",
      next_retry_at: expect.any(String),
    });
    expect(backend.geminiModelsCalled).toEqual(["gemini-a"]);
  });
});
