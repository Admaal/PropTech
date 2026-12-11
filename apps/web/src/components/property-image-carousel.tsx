"use client";

import Image from "next/image";
import { Icon } from "@/components/icons";
import { useCallback, useMemo, useState } from "react";
import {
  isUnsplashImageUrl,
  optimizeImageUrl,
} from "@/lib/optimize-image-url";

const cellClasses =
  "flex min-h-11 flex-1 items-center justify-center text-sm font-extrabold hover:bg-paper-2 active:bg-rule focus-visible:-outline-offset-4";

interface PropertyImageCarouselProps {
  images: string[];
  alt: string;
}

export function PropertyImageCarousel({
  images,
  alt,
}: PropertyImageCarouselProps) {
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());
  const [index, setIndex] = useState(0);

  const visibleImages = useMemo(
    () => images.filter((url) => !failedUrls.has(url)),
    [images, failedUrls],
  );

  const safeIndex =
    visibleImages.length === 0
      ? 0
      : Math.min(index, visibleImages.length - 1);

  const markFailed = useCallback((url: string) => {
    setFailedUrls((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
    setIndex((i) => Math.max(0, i));
  }, []);

  if (visibleImages.length === 0) return null;

  const hasMultiple = visibleImages.length > 1;
  const currentImage = visibleImages[safeIndex];

  return (
    <div className="border-2 border-edge">
      <div className="relative aspect-16/10 w-full bg-paper-2">
        {isUnsplashImageUrl(currentImage) ? (
          <Image
            src={optimizeImageUrl(currentImage, 900)}
            alt={`${alt} — foto ${safeIndex + 1}`}
            fill
            className="object-cover"
            sizes="(max-width: 1024px) 100vw, 50vw"
            quality={75}
            priority={safeIndex === 0}
            onError={() => markFailed(currentImage)}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={currentImage}
            alt={`${alt} — foto ${safeIndex + 1}`}
            className="absolute inset-0 h-full w-full object-cover"
            loading={safeIndex === 0 ? "eager" : "lazy"}
            decoding="async"
            onError={() => markFailed(currentImage)}
          />
        )}
      </div>
      {hasMultiple && (
        <div className="flex divide-x-2 divide-edge border-t-2 border-edge">
          <button
            type="button"
            aria-label="Foto anterior"
            onClick={() =>
              setIndex((i) => (i === 0 ? visibleImages.length - 1 : i - 1))
            }
            className={cellClasses}
          >
            <Icon name="left" />
          </button>
          {visibleImages.map((url, i) => (
            <button
              key={url}
              type="button"
              aria-label={`Ir a foto ${i + 1}`}
              aria-current={i === safeIndex}
              onClick={() => setIndex(i)}
              className={`${cellClasses} aria-[current=true]:bg-ink aria-[current=true]:text-paper`}
            >
              {i + 1}
            </button>
          ))}
          <button
            type="button"
            aria-label="Foto siguiente"
            onClick={() =>
              setIndex((i) => (i === visibleImages.length - 1 ? 0 : i + 1))
            }
            className={cellClasses}
          >
            <Icon name="right" />
          </button>
        </div>
      )}
    </div>
  );
}
