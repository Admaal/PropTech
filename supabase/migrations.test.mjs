import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";

// Cada migración tiene un número propio: con dos iguales, el orden de aplicación depende del
// nombre y la CLI de Supabase las trata como la misma versión.
const names = (await readdir(new URL("./migrations/", import.meta.url))).filter((name) =>
  name.endsWith(".sql"),
);

for (const name of names) {
  assert.match(name, /^\d{5}_[a-z0-9_]+\.sql$/, `nombre de migración no válido: ${name}`);
}

const byNumber = Map.groupBy(names, (name) => name.slice(0, 5));
const duplicated = [...byNumber].filter(([, files]) => files.length > 1);
assert.deepEqual(duplicated, [], "cada migración debe tener un número único");
