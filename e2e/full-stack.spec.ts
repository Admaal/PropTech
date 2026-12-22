import { test, expect } from "@playwright/test";
import path from "node:path";
import {
  expectDashboardWithProperties,
  loginManual,
  openFirstProperty,
  scrollToDocumentsSection,
} from "./helpers/demo-login";

const samplePdf = path.join(process.cwd(), "e2e", "fixtures", "sample.pdf");

// `||` y no `??`: GitHub Actions pasa un secreto que no existe como texto vacío.
const adminEmail =
  process.env.E2E_ADMIN_EMAIL || process.env.PLATFORM_ADMIN_EMAIL || "admin@test.com";
const adminPassword =
  process.env.PLATFORM_ADMIN_PASSWORD || process.env.DEMO_USER_PASSWORD || "";

test.beforeEach(({}, testInfo) => {
  // En CI, saltarse el test daría un verde que no ha comprobado nada.
  if (process.env.CI && !adminPassword) {
    throw new Error("Falta el secreto PLATFORM_ADMIN_PASSWORD para el E2E full-stack");
  }
  test.skip(
    !adminPassword,
    "Define PLATFORM_ADMIN_PASSWORD para E2E full-stack",
  );
  test.skip(testInfo.project.name !== "chromium", "Full-stack solo en Chromium");
});

let uploaded: { url: string; authorization: string } | null = null;

// El inmueble es de la demo pública: sin esto, sus visitantes verían el riesgo del PDF de prueba.
test.afterEach(async ({ request }) => {
  if (!uploaded) return;
  const { url, authorization } = uploaded;
  uploaded = null;
  const response = await request.delete(url, { headers: { authorization } });
  expect(response.status(), "No se borró el análisis de prueba").toBe(204);
});

test(
  "admin → subir PDF real → IA completada",
  { tag: "@full-stack" },
  async ({ page }) => {
    await loginManual(page, adminEmail, adminPassword);
    await expectDashboardWithProperties(page);
    await openFirstProperty(page);
    await scrollToDocumentsSection(page);

    const uploadResponse = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/documents") &&
        res.request().method() === "POST",
      { timeout: 60_000 },
    );

    const [fileChooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByText("Seleccionar archivo").click(),
    ]);
    await fileChooser.setFiles(samplePdf);

    const response = await uploadResponse;
    expect(response.ok(), `Upload falló (${response.status()})`).toBe(true);
    const { analysis_id: analysisId } = (await response.json()) as {
      analysis_id: string;
    };
    const { authorization = "" } = await response.request().allHeaders();
    uploaded = {
      url: new URL(`/api/v1/admin/analyses/${analysisId}`, response.url()).href,
      authorization,
    };

    await expect(
      page.getByText(/Documento recibido|Analizando con IA/i),
    ).toBeVisible({ timeout: 30_000 });

    const historyToggle = page
      .locator("section")
      .filter({ hasText: "Historial de análisis" })
      .getByRole("button")
      .first();

    try {
      await expect(
        page.getByText(/Análisis completado/i).first(),
      ).toBeVisible({ timeout: 180_000 });
    } catch {
      if (await historyToggle.isVisible()) {
        await historyToggle.click();
      }
      await expect(
        page.getByText(/Completado|Resultado del análisis/i).first(),
      ).toBeVisible({ timeout: 15_000 });
    }
  },
);
