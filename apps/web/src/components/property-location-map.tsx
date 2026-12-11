"use client";

import { MapContainer, TileLayer, Marker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const OSM_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

interface PropertyLocationMapProps {
  latitude: number;
  longitude: number;
  title: string;
}

export function PropertyLocationMap({
  latitude,
  longitude,
}: PropertyLocationMapProps) {
  const markerIcon = L.divIcon({
    className: "",
    html: '<span class="map-pin"></span>',
    iconSize: [0, 0],
  });

  return (
    <div className="property-map-surface border-2 border-edge">
      <MapContainer
        center={[latitude, longitude]}
        zoom={15}
        className="z-0 h-64 w-full"
        scrollWheelZoom={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url={OSM_TILES}
        />
        <Marker position={[latitude, longitude]} icon={markerIcon} />
      </MapContainer>
    </div>
  );
}
