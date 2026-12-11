import { notFound } from "next/navigation";
import { fetchProperty, fetchAnalyses } from "@/lib/api";
import { requireAuth } from "@/lib/auth-server";
import { PageHeader } from "@/components/page-header";
import { PropertyDocumentsSection } from "@/components/property-documents-section";
import { PropertyLocationMap } from "@/components/property-location-map-loader";
import { PropertyImageCarousel } from "@/components/property-image-carousel";
import { LatestAnalysisBadge } from "@/components/latest-analysis-badge";
import { formatMonthlyPrice } from "@/lib/format";

interface PropertyPageProps {
  params: Promise<{ id: string }>;
}

export default async function PropertyPage({ params }: PropertyPageProps) {
  const { id } = await params;
  const { accessToken } = await requireAuth();

  let property: Awaited<ReturnType<typeof fetchProperty>>;
  let analyses: Awaited<ReturnType<typeof fetchAnalyses>> = [];

  try {
    [property, analyses] = await Promise.all([
      fetchProperty(accessToken, id),
      fetchAnalyses(accessToken, id),
    ]);
  } catch {
    notFound();
  }

  return (
    <>
      <PageHeader
        title={property.title}
        subtitle={`${property.address}, ${property.city}`}
        backHref="/dashboard"
        backLabel="Volver a propiedades"
      />
      <dl className="mb-12 grid grid-cols-2 gap-0.5 border-2 border-edge bg-edge lg:grid-cols-[1.5fr_1fr_1fr_1fr_1.5fr]">
        <div className="board col-span-2 p-4 lg:col-span-1">
          <dt className="text-sm text-muted">Precio</dt>
          <dd className="mt-2 text-xl font-extrabold whitespace-nowrap text-accent-2">
            {formatMonthlyPrice(property.price_monthly)}
          </dd>
        </div>
        <div className="bg-paper-3 p-4">
          <dt className="text-sm text-muted">Superficie</dt>
          <dd className="mt-2 text-xl font-extrabold">{property.sqm}&nbsp;m²</dd>
        </div>
        <div className="bg-paper-3 p-4">
          <dt className="text-sm text-muted">Habitaciones</dt>
          <dd className="mt-2 text-xl font-extrabold">{property.bedrooms}</dd>
        </div>
        <div className="bg-paper-3 p-4">
          <dt className="text-sm text-muted">€/m²</dt>
          <dd className="mt-2 text-xl font-extrabold">
            {Math.round(property.price_monthly / property.sqm)}&nbsp;€
          </dd>
        </div>
        <div className="bg-paper-3 p-4">
          <dt className="text-sm text-muted">Última evaluación IA</dt>
          <dd className="mt-2">
            {property.latest_analysis ? (
              <LatestAnalysisBadge analysis={property.latest_analysis} />
            ) : (
              <span className="text-sm">Sin evaluación IA</span>
            )}
          </dd>
        </div>
      </dl>

      <div className="grid items-start gap-x-12 gap-y-16 lg:grid-cols-2">
        <section className="min-w-0 space-y-6">
          <h2 className="text-xl">Detalle del inmueble</h2>
          {property.image_urls.length > 0 && (
            <PropertyImageCarousel
              images={property.image_urls}
              alt={property.title}
            />
          )}
          {property.description && (
            <p className="max-w-[65ch]">{property.description}</p>
          )}
          {property.latitude != null && property.longitude != null && (
            <PropertyLocationMap
              latitude={property.latitude}
              longitude={property.longitude}
              title={property.title}
            />
          )}
        </section>

        <section id="documentacion" className="min-w-0 scroll-mt-6">
          <h2 className="text-xl">Documentación del inquilino</h2>
          <p className="mt-2 mb-6 max-w-[65ch] text-sm text-muted">
            Sube una nómina, contrato o informe de solvencia. El riesgo del
            candidato se calcula aquí con IA y queda en el historial.
          </p>
          <PropertyDocumentsSection
            propertyId={property.id}
            initialAnalyses={analyses}
          />
        </section>
      </div>
    </>
  );
}
