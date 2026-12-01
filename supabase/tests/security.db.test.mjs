// Seguridad de la base de datos contra un Postgres desechable con todas las migraciones.
// Requiere Docker. Ejecutar: pnpm test:db
//
// Cada caso habla con las tablas como lo haría un cliente con su JWT (sin pasar por la API).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";

// La misma imagen está en public.ecr.aws, pero su límite anónimo corta las descargas del CI.
const IMAGE = "ghcr.io/supabase/postgres:17.6.1.147";
const CONTAINER = `proptech-db-test-${process.pid}`;
const SUPABASE_DIR = new URL("../", import.meta.url);
const SEED_ORG_A = "11111111-1111-1111-1111-111111111111";
const SEED_ORG_B = "22222222-2222-2222-2222-222222222222";

const sqlFile = (path) => readFile(new URL(path, SUPABASE_DIR), "utf8");

function docker(args, input = "") {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() }),
    );
    child.stdin.end(input);
  });
}

/** Ejecuta un script en una sesión propia y devuelve el resultado sin juzgarlo. */
function run(sql, user = "postgres") {
  return docker(
    ["exec", "-i", CONTAINER, "psql", "-h", "127.0.0.1", "-U", user, "-d", "postgres",
      "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"],
    sql,
  );
}

async function ok(sql, user) {
  const result = await run(sql, user);
  assert.equal(result.code, 0, result.stderr);
  return result.stdout;
}

async function fails(sql, pattern) {
  const result = await run(sql);
  assert.notEqual(result.code, 0, `se esperaba un rechazo y se aceptó: ${sql}`);
  assert.match(result.stderr, pattern);
}

const asUser = (userId, sql) => `SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '${userId}', false),
  set_config('request.jwt.claims', '{"sub":"${userId}","role":"authenticated"}', false) \\g /dev/null
${sql}`;

const asWorker = (sql) => `SET ROLE service_role;\n${sql}`;

const newUser = (id, email = `${id}@test.local`) =>
  `INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('${id}', '${email}', '{}');`;

/** Organización propia por caso: así los casos no comparten cuota ni datos. */
async function tenant() {
  const t = {
    org: randomUUID(),
    admin: randomUUID(),
    member: randomUUID(),
    property: randomUUID(),
  };
  await ok(`
    ${newUser(t.admin)}
    ${newUser(t.member)}
    INSERT INTO organizations (id, name) VALUES ('${t.org}', 'org');
    INSERT INTO organization_members (organization_id, user_id, role) VALUES
      ('${t.org}', '${t.admin}', 'admin'),
      ('${t.org}', '${t.member}', 'member');
    INSERT INTO properties (id, organization_id, title, address, price_monthly, sqm, bedrooms)
      VALUES ('${t.property}', '${t.org}', 'p', 'a', 1, 1, 1);
  `);
  return t;
}

const pathFor = (t, documentId) => `${t.org}/${t.property}/${documentId}.pdf`;

const insertDocument = (t, documentId, path = pathFor(t, documentId)) => `
  INSERT INTO documents (id, organization_id, property_id, storage_path, filename)
  VALUES ('${documentId}', '${t.org}', '${t.property}', '${path}', 'x.pdf');`;

const insertAnalysis = (t, documentId) => `
  INSERT INTO document_analyses (document_id, organization_id)
  VALUES ('${documentId}', '${t.org}');`;

/** Alta saltándose la API: dos INSERT directos, como por PostgREST. */
function directUpload(t) {
  const documentId = randomUUID();
  return insertDocument(t, documentId) + insertAnalysis(t, documentId);
}

/** Alta por la RPC que usa el server. Devuelve `document_id|analysis_id|created`. */
function upload(t, { documentId = randomUUID(), key = randomUUID(), path } = {}) {
  return `SELECT document_id, analysis_id, created FROM create_pending_document(
    '${documentId}', '${t.org}', '${t.property}', '${path ?? pathFor(t, documentId)}',
    'x.pdf', 'application/pdf', '${key}', 3);`;
}

/** Sube un PDF al bucket como lo haría storage-api con el JWT del usuario. */
const putPdf = (t, documentId = randomUUID()) => `
  INSERT INTO storage.objects (bucket_id, name, owner_id)
  VALUES ('documents', '${pathFor(t, documentId)}', current_setting('request.jwt.claim.sub'));`;

const countAnalyses = (t) =>
  ok(`SELECT count(*) FROM document_analyses WHERE organization_id = '${t.org}';`);

before(async () => {
  const started = await docker([
    "run", "-d", "--rm", "--name", CONTAINER,
    "-e", `POSTGRES_PASSWORD=${randomUUID()}`, IMAGE,
  ]);
  assert.equal(started.code, 0, started.stderr);

  const deadline = Date.now() + 120_000;
  for (;;) {
    const logs = await docker(["logs", CONTAINER]);
    const initialized = `${logs.stdout}${logs.stderr}`.includes("PostgreSQL init process complete");
    if (initialized && (await run("SELECT 1;")).code === 0) break;
    assert.ok(Date.now() < deadline, "Postgres no arrancó en 120 s");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  await ok(await sqlFile("tests/storage-stub.sql"), "supabase_admin");
  const migrations = (await readdir(new URL("migrations/", SUPABASE_DIR)))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrations) {
    await ok(await sqlFile(`migrations/${name}`));
  }
});

after(async () => {
  await docker(["stop", CONTAINER]);
});

// ── Guardas: lo que ya funcionaba y no debe romperse ─────────────────────────

test("guarda: un member no lee datos de otra organización", async () => {
  const mine = await tenant();
  const other = await tenant();
  await ok(asUser(other.admin, upload(other)));

  const counts = await ok(asUser(mine.member, `
    SELECT count(*) FROM properties WHERE organization_id = '${other.org}';
    SELECT count(*) FROM documents WHERE organization_id = '${other.org}';
    SELECT count(*) FROM document_analyses WHERE organization_id = '${other.org}';`));

  assert.deepEqual(counts.split("\n"), ["0", "0", "0"]);
});

test("guarda: subida por RPC y marcado failed al encolar", async () => {
  const t = await tenant();
  const [, analysisId, created] = (await ok(asUser(t.member, upload(t)))).split("|");
  assert.equal(created, "t");

  const status = await ok(asUser(t.member, `
    UPDATE document_analyses
    SET status = 'failed', error_message = 'cola', completed_at = now()
    WHERE id = '${analysisId}' AND status IN ('pending', 'processing')
    RETURNING status;`));

  assert.equal(status, "failed");
});

test("guarda: nadie escribe resultados de IA desde el cliente", async () => {
  const t = await tenant();
  const [documentId, analysisId] = (await ok(asUser(t.admin, upload(t)))).split("|");
  const denied = /row-level security|permission denied/;

  await fails(asUser(t.admin, `
    UPDATE document_analyses SET status = 'completed', risk_level = 'low', solvency_score = 99
    WHERE id = '${analysisId}';`), denied);
  await fails(asUser(t.admin, `
    INSERT INTO document_analyses (document_id, organization_id, status, solvency_score)
    VALUES ('${documentId}', '${t.org}', 'completed', 100);`), denied);
});

test("guarda: la misma clave crea un solo análisis y consume un solo cupo", async () => {
  const t = await tenant();
  const key = randomUUID();

  const [first, second] = await Promise.all([
    ok(asUser(t.member, upload(t, { key }))),
    ok(asUser(t.member, upload(t, { key }))),
  ]);
  assert.equal(first.split("|")[1], second.split("|")[1]);
  assert.equal(await countAnalyses(t), "1");

  await ok(asUser(t.member, upload(t)));
  await ok(asUser(t.member, upload(t)));
  await fails(asUser(t.member, upload(t)), /QUOTA_EXCEEDED/);
});

test("guarda: dos claves distintas no consumen el último cupo a la vez", async () => {
  const t = await tenant();
  await ok(asUser(t.member, upload(t)));
  await ok(asUser(t.member, upload(t)));

  const results = await Promise.all([
    run(asUser(t.member, upload(t))),
    run(asUser(t.member, upload(t))),
  ]);

  assert.equal(results.filter((r) => r.code === 0).length, 1);
  assert.match(results.find((r) => r.code !== 0).stderr, /QUOTA_EXCEEDED/);
});

test("guarda: el platform admin no tiene cuota", async () => {
  const t = await tenant();
  await ok(`INSERT INTO platform_admins (user_id) VALUES ('${t.admin}');`);

  for (let i = 0; i < 5; i++) await ok(asUser(t.admin, upload(t)));

  assert.equal(await countAnalyses(t), "5");
});

test("guarda: el worker reclama y completa el análisis", async () => {
  const t = await tenant();
  const [documentId, analysisId] = (await ok(asUser(t.member, upload(t)))).split("|");

  const claimed = await ok(asWorker(
    `SELECT storage_path, attempt_count FROM claim_analysis_job('${analysisId}', 300);`));
  assert.equal(claimed, `${pathFor(t, documentId)}|1`);

  const status = await ok(asWorker(`
    UPDATE document_analyses
    SET status = 'completed', risk_level = 'low', solvency_score = 80,
      report_markdown = 'ok', completed_at = now()
    WHERE id = '${analysisId}' RETURNING status;`));
  assert.equal(status, "completed");
});

test("guarda: con una organización ajena responde RLS, sin revelar su cupo", async () => {
  const mine = await tenant();
  const other = await tenant();
  const documentId = randomUUID();
  await ok(asUser(other.admin, insertDocument(other, documentId)));
  for (let i = 0; i < 3; i++) await ok(asUser(other.admin, upload(other)));

  await fails(asUser(mine.member, insertAnalysis(other, documentId)), /row-level security/);
});

// ── Comportamiento nuevo ─────────────────────────────────────────────────────

test("rechaza rutas de otra org y con ../ (REST y RPC)", async () => {
  const t = await tenant();
  const victim = await tenant();
  const documentId = randomUUID();
  const badPaths = [
    pathFor(victim, randomUUID()),
    pathFor(victim, documentId),
    "../../../rest/v1/platform_admins",
    `${t.org}/../${victim.org}/${documentId}.pdf`,
    pathFor(t, randomUUID()),
  ];

  for (const path of badPaths) {
    await fails(asUser(t.member, insertDocument(t, documentId, path)), /documents_storage_path_check/);
    await fails(asUser(t.member, upload(t, { documentId, path })), /documents_storage_path_check/);
  }
  await ok(asUser(t.member, insertDocument(t, documentId)));
});

test("un member no pasa de 3 insertando directo", async () => {
  const t = await tenant();
  for (let i = 0; i < 3; i++) await ok(asUser(t.member, directUpload(t)));

  await fails(asUser(t.member, directUpload(t)), /QUOTA_EXCEEDED/);

  assert.equal(await countAnalyses(t), "3");
});

test("borrar análisis no devuelve cupo y el contador es inaccesible", async () => {
  const t = await tenant();
  for (let i = 0; i < 3; i++) await ok(asUser(t.admin, upload(t)));
  await ok(asUser(t.admin, `DELETE FROM documents WHERE organization_id = '${t.org}';`));
  assert.equal(await countAnalyses(t), "0");

  await fails(asUser(t.admin, upload(t)), /QUOTA_EXCEEDED/);

  for (const sql of [
    "SELECT * FROM private.analysis_quota_usage;",
    "UPDATE private.analysis_quota_usage SET used = 0;",
    "DELETE FROM private.analysis_quota_usage;",
  ]) {
    await fails(asUser(t.admin, sql), /permission denied/);
  }
});

test("6 altas en paralelo dejan 3", async () => {
  const t = await tenant();
  const documentIds = Array.from({ length: 6 }, () => randomUUID());
  await ok(asUser(t.member, documentIds.map((id) => insertDocument(t, id)).join("\n")));

  const results = await Promise.all(
    documentIds.map((id) =>
      run(asUser(t.member, `BEGIN; ${insertAnalysis(t, id)} SELECT pg_sleep(0.3); COMMIT;`)),
    ),
  );

  assert.equal(results.filter((r) => r.code === 0).length, 3);
  for (const rejected of results.filter((r) => r.code !== 0)) {
    assert.match(rejected.stderr, /QUOTA_EXCEEDED/);
  }
  assert.equal(await countAnalyses(t), "3");
});

test("no se reescriben created_at, attempt_count ni lease", async () => {
  const t = await tenant();
  const documentId = randomUUID();
  await ok(asUser(t.member, insertDocument(t, documentId)));

  const stored = await ok(asUser(t.member, `
    INSERT INTO document_analyses
      (document_id, organization_id, created_at, attempt_count, lease_until, next_retry_at, last_attempt_at)
    VALUES ('${documentId}', '${t.org}', '2000-01-01', -100, '2999-01-01', '2999-01-01', '2999-01-01')
    RETURNING created_at > now() - interval '1 minute', attempt_count,
      lease_until IS NULL, next_retry_at IS NULL, last_attempt_at IS NULL;`));
  assert.equal(stored, "t|0|t|t|t");

  for (const assignment of [
    "created_at = '2000-01-01'",
    "attempt_count = 0",
    "lease_until = now()",
    "next_retry_at = now()",
    "last_attempt_at = now()",
    `document_id = '${documentId}'`,
  ]) {
    await fails(asUser(t.member, `
      UPDATE document_analyses SET status = 'failed', ${assignment}
      WHERE document_id = '${documentId}';`), /permission denied/);
  }
});

test("un member no crea inmuebles ni candidatos; un admin sí", async () => {
  const t = await tenant();
  const property = `INSERT INTO properties (organization_id, title, address, price_monthly, sqm, bedrooms)
    VALUES ('${t.org}', 'x', 'x', 1, 1, 1);`;
  const candidate = `INSERT INTO candidates (organization_id, full_name) VALUES ('${t.org}', 'x');`;

  await fails(asUser(t.member, property), /row-level security/);
  await fails(asUser(t.member, candidate), /row-level security/);
  await ok(asUser(t.admin, property + candidate));
});

test("gestionar miembros desde el cliente se rechaza sin recursión", async () => {
  const t = await tenant();
  const outsider = randomUUID();
  await ok(newUser(outsider));

  await fails(asUser(t.admin, `
    INSERT INTO organization_members (organization_id, user_id, role)
    VALUES ('${t.org}', '${outsider}', 'member');`), /row-level security/);
  const updated = await ok(asUser(t.admin,
    `UPDATE organization_members SET role = 'admin' WHERE user_id = '${t.member}' RETURNING 1;`));
  const deleted = await ok(asUser(t.admin,
    `DELETE FROM organization_members WHERE user_id = '${t.member}' RETURNING 1;`));

  assert.equal(updated, "");
  assert.equal(deleted, "");
});

test("member borra su PDF huérfano, no uno referenciado ni ajeno", async () => {
  const t = await tenant();
  const [orphan, referenced, foreign] = [randomUUID(), randomUUID(), randomUUID()];
  const put = (documentId, ownerId) => `
    INSERT INTO storage.objects (bucket_id, name, owner_id)
    VALUES ('documents', '${pathFor(t, documentId)}', '${ownerId}');`;
  const remove = (documentId) => asUser(t.member,
    `DELETE FROM storage.objects WHERE name = '${pathFor(t, documentId)}' RETURNING 1;`);
  await ok(asUser(t.member, put(orphan, t.member) + put(referenced, t.member)));
  await ok(asUser(t.admin, put(foreign, t.admin)));
  await ok(asUser(t.member, insertDocument(t, referenced)));

  assert.equal(await ok(remove(referenced)), "");
  assert.equal(await ok(remove(foreign)), "");
  assert.equal(await ok(remove(orphan)), "1");

  // Quien ya no pertenece a la organización no borra nada, aunque lo subiera.
  await ok(`DELETE FROM organization_members WHERE organization_id = '${t.org}' AND user_id = '${t.member}';`);
  assert.equal(await ok(remove(referenced)), "");
});

test("guarda: subir el PDF y darlo de alta por la RPC sigue funcionando", async () => {
  const t = await tenant();
  const documentId = randomUUID();
  await ok(asUser(t.member, putPdf(t, documentId) + upload(t, { documentId })));
});

test("un member no sube más de 5 PDFs al día a su organización", async () => {
  const [t, other] = [await tenant(), await tenant()];
  for (let i = 0; i < 5; i++) await ok(asUser(t.member, putPdf(t)));
  await fails(asUser(t.member, putPdf(t)), /row-level security/);
  await fails(asUser(t.admin, putPdf(t)), /row-level security/);
  // El tope es de cada organización.
  await ok(asUser(other.member, putPdf(other)));
});

test("los PDFs de ayer no cuentan para hoy", async () => {
  const t = await tenant();
  await ok(Array.from({ length: 5 }, () => `
    INSERT INTO storage.objects (bucket_id, name, owner_id, created_at)
    VALUES ('documents', '${pathFor(t, randomUUID())}', '${t.member}', now() - interval '1 day');`).join(""));
  await ok(asUser(t.member, putPdf(t)));
});

test("platform admin sube sin límite", async () => {
  const t = await tenant();
  await ok(`INSERT INTO platform_admins (user_id) VALUES ('${t.admin}');`);
  for (let i = 0; i < 6; i++) await ok(asUser(t.admin, putPdf(t)));
});

test("borrar un huérfano libera el hueco", async () => {
  const t = await tenant();
  const orphan = randomUUID();
  await ok(asUser(t.member, putPdf(t, orphan)));
  for (let i = 0; i < 4; i++) await ok(asUser(t.member, putPdf(t)));
  await ok(asUser(t.member, `DELETE FROM storage.objects WHERE name = '${pathFor(t, orphan)}';`));
  await ok(asUser(t.member, putPdf(t)));
});

test("el script deja la demo como member y solo en su org", async () => {
  const [demoA, demoB] = [randomUUID(), randomUUID()];
  // El alta de cada usuario le crea además una organización personal como admin.
  await ok(`
    INSERT INTO organizations (id, name) VALUES
      ('${SEED_ORG_A}', 'Inmobiliaria Centro'), ('${SEED_ORG_B}', 'Gestión Norte')
      ON CONFLICT (id) DO NOTHING;
    ${newUser(demoA, "demo-a@test.com")}
    ${newUser(demoB, "demo-b@test.com")}
    INSERT INTO organization_members (organization_id, user_id, role) VALUES
      ('${SEED_ORG_A}', '${demoA}', 'admin'), ('${SEED_ORG_B}', '${demoB}', 'admin');`);

  const verify = await sqlFile("scripts/verify-00017.sql");
  const demoCheck = async () =>
    (await ok(verify)).split("\n").find((line) => line.startsWith("demo:"));
  assert.match(await demoCheck(), /\|f$/);

  const script = await sqlFile("scripts/harden-demo-users.sql");
  await ok(script);
  await ok(script);
  assert.match(await demoCheck(), /\|t$/);

  const memberships = await ok(`
    SELECT u.email, m.organization_id, m.role
    FROM organization_members m JOIN auth.users u ON u.id = m.user_id
    WHERE u.id IN ('${demoA}', '${demoB}') ORDER BY u.email;`);
  assert.deepEqual(memberships.split("\n"), [
    `demo-a@test.com|${SEED_ORG_A}|member`,
    `demo-b@test.com|${SEED_ORG_B}|member`,
  ]);
});

// Los rollbacks van al final: modifican el esquema que usan los demás casos.
test("migración 00019: rollback y reaplicación", async () => {
  const t = await tenant();
  for (let i = 0; i < 5; i++) await ok(asUser(t.member, putPdf(t)));
  await fails(asUser(t.member, putPdf(t)), /row-level security/);

  await ok(await sqlFile("rollback/00019-rollback.sql"));
  await ok(asUser(t.member, putPdf(t)));

  await ok(await sqlFile("migrations/00019_storage_upload_cap.sql"));
  await fails(asUser(t.member, putPdf(t)), /row-level security/);
});

test("migración 00017: rollback y reaplicación", async () => {
  const rollback = await sqlFile("rollback/00017-rollback.sql");
  const migration = await sqlFile("migrations/00017_upload_hardening.sql");
  const verify = await sqlFile("scripts/verify-00017.sql");
  const failedChecks = async () =>
    (await ok(verify)).split("\n").filter((line) => line.endsWith("|f"));
  assert.deepEqual(await failedChecks(), []);

  const before00017 = await tenant();
  await ok(rollback);
  assert.notDeepEqual(await failedChecks(), []);
  for (let i = 0; i < 4; i++) await ok(asUser(before00017.member, directUpload(before00017)));

  await ok(migration);
  assert.deepEqual(await failedChecks(), []);
  // El contador se rellena con lo ya creado hoy.
  await fails(asUser(before00017.member, directUpload(before00017)), /QUOTA_EXCEEDED/);
});
