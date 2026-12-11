"use client";

import { btnPrimaryClasses, btnSecondaryClasses } from "@/lib/ui-styles";

export interface PropertyFilterValues {
  priceMin: string;
  priceMax: string;
  sqmMin: string;
}

interface PropertyFiltersProps {
  values: PropertyFilterValues;
  onChange: (values: PropertyFilterValues) => void;
  onApply: () => void;
  onReset: () => void;
  loading?: boolean;
}

export function PropertyFilters({
  values,
  onChange,
  onApply,
  onReset,
  loading,
}: PropertyFiltersProps) {
  return (
    <section aria-label="Filtros">
      <div className="grid grid-cols-2 items-end gap-4 lg:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
        <div>
          <label htmlFor="filtro-precio-min" className="field-label">
            Precio mínimo (€/mes)
          </label>
          <input
            id="filtro-precio-min"
            type="number"
            inputMode="numeric"
            min={0}
            value={values.priceMin}
            onChange={(e) => onChange({ ...values, priceMin: e.target.value })}
            className="field"
            placeholder="0"
          />
        </div>
        <div>
          <label htmlFor="filtro-precio-max" className="field-label">
            Precio máximo (€/mes)
          </label>
          <input
            id="filtro-precio-max"
            type="number"
            inputMode="numeric"
            min={0}
            value={values.priceMax}
            onChange={(e) => onChange({ ...values, priceMax: e.target.value })}
            className="field"
            placeholder="Sin límite"
          />
        </div>
        <div className="col-span-2 lg:col-span-1">
          <label htmlFor="filtro-sqm-min" className="field-label">
            Superficie mínima (m²)
          </label>
          <input
            id="filtro-sqm-min"
            type="number"
            inputMode="numeric"
            min={0}
            value={values.sqmMin}
            onChange={(e) => onChange({ ...values, sqmMin: e.target.value })}
            className="field"
            placeholder="0"
          />
        </div>
        <div className="col-span-2 flex gap-2 lg:col-span-1">
          <button
            type="button"
            onClick={onApply}
            disabled={loading}
            aria-busy={loading}
            className={`flex-1 lg:min-w-28 ${btnPrimaryClasses}`}
          >
            {loading ? "Buscando…" : "Aplicar"}
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={loading}
            className={btnSecondaryClasses}
          >
            Limpiar
          </button>
        </div>
      </div>
      <p className="mt-3 text-sm text-muted">
        El riesgo del inquilino aparece tras subir y analizar un PDF en la ficha
        del inmueble.
      </p>
    </section>
  );
}

export const emptyFilters: PropertyFilterValues = {
  priceMin: "",
  priceMax: "",
  sqmMin: "",
};
