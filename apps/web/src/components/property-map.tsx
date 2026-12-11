"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import type { PropertyListItem } from "@proptech/shared";
import { formatMonthlyPrice } from "@/lib/format";
import { PriceLegend } from "@/components/price-legend";
import { priceMarkerHtml } from "@/lib/price-marker";
import { isUnsplashImageUrl, optimizeImageUrl } from "@/lib/optimize-image-url";
import "leaflet/dist/leaflet.css";

const MADRID_CENTER: [number, number] = [40.4168, -3.7038];
const DEFAULT_ZOOM = 12;
const OSM_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

function priceIcon(priceMonthly: number): L.DivIcon {
  return L.divIcon({
    className: "",
    html: priceMarkerHtml(priceMonthly),
    iconSize: [0, 0],
  });
}

// La rueda solo hace zoom tras activar el mapa (clic); si no, hace scroll de la página.
function WheelZoomOnFocus() {
  const map = useMap();

  useMapEvents({
    click: () => map.scrollWheelZoom.enable(),
    mouseout: () => map.scrollWheelZoom.disable(),
  });

  return null;
}

function MapBoundsListener({
  onBoundsChange,
  enabled,
}: {
  onBoundsChange: (bbox: string) => void;
  enabled: boolean;
}) {
  const map = useMap();
  const ready = useRef(false);

  useMapEvents({
    moveend: () => {
      if (!enabled) return;
      const b = map.getBounds();
      onBoundsChange(
        `${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}`,
      );
    },
  });

  useEffect(() => {
    if (!enabled || ready.current) return;
    ready.current = true;
    const b = map.getBounds();
    onBoundsChange(
      `${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}`,
    );
  }, [enabled, map, onBoundsChange]);

  return null;
}

interface PropertyMapProps {
  properties: PropertyListItem[];
  onBoundsChange: (bbox: string) => void;
  filterByMap: boolean;
  onFilterByMapChange: (value: boolean) => void;
}

export function PropertyMap({
  properties,
  onBoundsChange,
  filterByMap,
  onFilterByMapChange,
}: PropertyMapProps) {
  const markers = useMemo(
    () => properties.filter((p) => p.latitude != null && p.longitude != null),
    [properties],
  );

  // Encuadre inicial: todos los inmuebles a la vista. Leaflet solo lo lee al montar.
  const initialView =
    markers.length > 0
      ? {
          bounds: L.latLngBounds(
            markers.map((p) => [p.latitude!, p.longitude!]),
          ),
          boundsOptions: { padding: [48, 32] as [number, number], maxZoom: 15 },
        }
      : { center: MADRID_CENTER, zoom: DEFAULT_ZOOM };

  return (
    <section aria-label="Mapa">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="text-md leading-normal tracking-normal">Mapa</h2>
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filterByMap}
            onChange={(e) => onFilterByMapChange(e.target.checked)}
            className="h-4 w-4 accent-accent"
          />
          Filtrar por zona visible
        </label>
      </div>
      <div className="property-map-surface border-2 border-edge">
        <MapContainer
          {...initialView}
          className="z-0 h-[26rem] w-full lg:h-[min(44rem,calc(100dvh-9rem))]"
          scrollWheelZoom={false}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url={OSM_TILES}
          />
          <WheelZoomOnFocus />
          <MapBoundsListener
            onBoundsChange={onBoundsChange}
            enabled={filterByMap}
          />
          {markers.map((property) => (
            <Marker
              key={property.id}
              position={[property.latitude!, property.longitude!]}
              icon={priceIcon(property.price_monthly)}
              title={property.title}
              riseOnHover
            >
              <Popup minWidth={220} maxWidth={260}>
                {property.image_urls[0] &&
                  (isUnsplashImageUrl(property.image_urls[0]) ? (
                    <Image
                      src={optimizeImageUrl(property.image_urls[0], 384)}
                      alt={property.title}
                      width={384}
                      height={112}
                      sizes="260px"
                      quality={75}
                      className="map-popup-photo"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={property.image_urls[0]}
                      alt={property.title}
                      width={384}
                      height={112}
                      loading="lazy"
                      decoding="async"
                      className="map-popup-photo"
                    />
                  ))}
                <p className="map-popup-title">{property.title}</p>
                {property.description && (
                  <p className="line-clamp-3">{property.description}</p>
                )}
                <p className="map-popup-title">
                  {formatMonthlyPrice(property.price_monthly)}
                </p>
                <Link href={`/properties/${property.id}`}>Ver detalle</Link>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-x-6 gap-y-1">
        <PriceLegend />
        <p className="text-xs text-muted">{markers.length} marcadores</p>
      </div>
    </section>
  );
}
