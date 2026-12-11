import { describe, expect, it } from "vitest";
import { priceMarkerHtml } from "./price-marker";

describe("priceMarkerHtml", () => {
  it("muestra el alquiler mensual en el propio marcador", () => {
    expect(priceMarkerHtml(1200)).toContain(">1200&nbsp;€<");
    expect(priceMarkerHtml(12000)).toContain(">12.000&nbsp;€<");
  });

  it("distingue los tramos de precio sin usar los colores de riesgo", () => {
    expect(priceMarkerHtml(950)).toContain('data-tier="budget"');
    expect(priceMarkerHtml(1200)).toContain('data-tier="mid"');
    expect(priceMarkerHtml(1800)).toContain('data-tier="premium"');
    expect(priceMarkerHtml(1800)).not.toMatch(/style=|#[0-9a-f]{3,6}/i);
  });
});
