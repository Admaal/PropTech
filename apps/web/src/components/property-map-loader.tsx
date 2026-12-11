"use client";

import dynamic from "next/dynamic";

export const PropertyMap = dynamic(
  () =>
    import("@/components/property-map").then((mod) => mod.PropertyMap),
  {
    ssr: false,
    loading: () => (
      <div className="skeleton h-[26rem] motion-safe:animate-pulse lg:h-[min(44rem,calc(100dvh-9rem))]" />
    ),
  },
);
