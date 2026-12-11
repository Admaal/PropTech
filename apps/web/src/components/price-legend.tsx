import { priceTierLabels, type PriceTier } from "@/lib/price-tier";

const tiers: PriceTier[] = ["budget", "mid", "premium"];

/** Muestra de tono de cada tramo; el precio exacto va en el marcador. */
export function PriceLegend() {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
      {tiers.map((tier) => (
        <li key={tier} className="inline-flex items-center gap-2">
          <span
            className="price-plate price-plate--key"
            data-tier={tier}
            aria-hidden="true"
          />
          {priceTierLabels[tier]}
        </li>
      ))}
    </ul>
  );
}
