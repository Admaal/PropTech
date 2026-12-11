import { getPriceTier } from "./price-tier";

/** HTML del marcador del mapa: una placa con el alquiler. Estilos en globals.css (.price-plate). */
export function priceMarkerHtml(priceMonthly: number): string {
  const price = priceMonthly.toLocaleString("es-ES");
  return `<span class="price-plate" data-tier="${getPriceTier(priceMonthly)}">${price}&nbsp;€</span>`;
}
