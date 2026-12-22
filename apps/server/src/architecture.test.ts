import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const serverRoot = fileURLToPath(new URL("..", import.meta.url));

async function restrictedImports(filePath: string, code: string) {
  const eslint = new ESLint({ cwd: serverRoot });
  const results = await eslint.lintText(code, { filePath });
  return results
    .flatMap((result) => result.messages)
    .filter((message) => message.ruleId === "no-restricted-imports")
    .map((message) => message.severity);
}

const importRepository =
  'export { PropertyRepository } from "../repositories/property.repository.js";\n';

describe("capas del servidor (ADR-007)", () => {
  it("una ruta no puede importar un repositorio", async () => {
    expect(
      await restrictedImports("src/routes/ejemplo.ts", importRepository),
    ).toEqual([2]);
  });

  it("un servicio sí puede importar un repositorio", async () => {
    expect(
      await restrictedImports("src/services/ejemplo.ts", importRepository),
    ).toEqual([]);
  });
});
