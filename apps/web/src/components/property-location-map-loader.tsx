"use client";

import dynamic from "next/dynamic";

interface PropertyLocationMapProps {
  latitude: number;
  longitude: number;
  title: string;
}

const Map = dynamic(
  () =>
    import("@/components/property-location-map").then(
      (mod) => mod.PropertyLocationMap,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="skeleton h-64 motion-safe:animate-pulse" />
    ),
  },
);

export function PropertyLocationMap(props: PropertyLocationMapProps) {
  return <Map {...props} />;
}
