import type { PropertyListItem } from "@proptech/shared";
import { PropertyCard } from "./property-card";

interface PropertyListProps {
  properties: PropertyListItem[];
  emptyMessage?: string;
}

export function PropertyList({
  properties,
  emptyMessage = "No hay propiedades que coincidan con los filtros.",
}: PropertyListProps) {
  if (properties.length === 0) {
    return <p className="notice">{emptyMessage}</p>;
  }

  return (
    <ul className="board divide-y divide-board-rule">
      {properties.map((property) => (
        <li key={property.id}>
          <PropertyCard property={property} />
        </li>
      ))}
    </ul>
  );
}
