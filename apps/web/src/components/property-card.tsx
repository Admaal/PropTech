import Image from "next/image";
import Link from "next/link";
import type { PropertyListItem } from "@proptech/shared";
import { LatestAnalysisBadge } from "@/components/latest-analysis-badge";
import { formatMonthlyPrice } from "@/lib/format";
import { isUnsplashImageUrl, optimizeImageUrl } from "@/lib/optimize-image-url";

interface PropertyCardProps {
  property: PropertyListItem;
}

const photoClasses = "h-20 w-24 object-cover sm:h-24 sm:w-36";

/** Una fila del tablero: foto, inmueble, alquiler y última evaluación. */
export function PropertyCard({ property }: PropertyCardProps) {
  const photo = property.image_urls[0];

  return (
    <Link
      href={`/properties/${property.id}`}
      className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-4 py-3 no-underline hover:bg-board-2 focus-visible:-outline-offset-2 active:bg-board-rule sm:grid-cols-[9rem_minmax(0,1fr)_auto] sm:gap-x-6"
    >
      {photo ? (
        isUnsplashImageUrl(photo) ? (
          <Image
            src={optimizeImageUrl(photo, 384)}
            alt=""
            width={288}
            height={192}
            sizes="144px"
            quality={75}
            loading="lazy"
            className={photoClasses}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt=""
            width={288}
            height={192}
            loading="lazy"
            decoding="async"
            className={photoClasses}
          />
        )
      ) : (
        <span className={`${photoClasses} bg-board-2`} aria-hidden="true" />
      )}
      <div className="min-w-0">
        <h2 className="max-w-none text-md leading-snug tracking-normal">
          {property.title}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {property.address}, {property.city}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          <span>{property.sqm}&nbsp;m²</span>
          <span>
            {property.bedrooms}&nbsp;
            {property.bedrooms === 1 ? "habitación" : "habitaciones"}
          </span>
        </p>
      </div>
      <div className="col-start-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 sm:col-start-3 sm:flex-col sm:items-end">
        <span className="text-lg font-extrabold whitespace-nowrap text-accent-2">
          {formatMonthlyPrice(property.price_monthly)}
        </span>
        {property.latest_analysis ? (
          <LatestAnalysisBadge analysis={property.latest_analysis} />
        ) : (
          <span className="text-sm text-muted">Sin evaluar</span>
        )}
      </div>
    </Link>
  );
}
