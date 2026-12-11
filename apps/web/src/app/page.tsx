import Image from "next/image";
import Link from "next/link";
import analysisShot from "@/assets/analisis.webp";
import mapCentroShot from "@/assets/mapa-a.webp";
import mapNorteShot from "@/assets/mapa-b.webp";
import dashboardShot from "@/assets/panel.webp";
import { PublicHeader } from "@/components/public-header";

const tenants = [
  { name: "Inmobiliaria Centro", shot: mapCentroShot },
  { name: "Gestión Norte", shot: mapNorteShot },
];

const stack = [
  { name: "Next.js", role: "Interfaz" },
  { name: "Express", role: "API" },
  { name: "Supabase", role: "Datos y Row-Level Security" },
  { name: "MCP y Gemini", role: "Análisis de documentos" },
  { name: "Docker y Terraform", role: "Contenedores e infraestructura" },
];

export default function HomePage() {
  return (
    <>
      <PublicHeader />
      <main id="contenido">
        <section className="hero wrap">
          <div className="min-w-0">
            <h1>El mapa, el piso y el riesgo.</h1>
            <p className="lead mt-6">
              Demo con dos inmobiliarias de Madrid y evaluaciones de riesgo por
              IA.
            </p>
            <Link href="/login" className="btn btn--primary btn--large mt-10">
              Probar la demo
            </Link>
          </div>
          <Image
            src={dashboardShot}
            alt="Panel de la demo: listado de pisos con su alquiler junto al mapa de Madrid"
            sizes="(min-width: 60rem) 60vw, 100vw"
            quality={75}
            priority
            className="shot hero-shot"
          />
        </section>

        <section className="tenants wrap">
          <div className="min-w-0">
            <h2>Mismo Madrid, distinta cartera</h2>
            <p className="lead mt-6">
              Cada organización ve solo sus inmuebles: Row-Level Security en
              PostgreSQL.
            </p>
            <p className="mt-6 text-muted">
              El mapa, hecho con Leaflet, filtra por zona visible, precio y
              superficie.
            </p>
          </div>
          {tenants.map(({ name, shot }) => (
            <figure key={name} className="min-w-0">
              <Image
                src={shot}
                alt={`Mapa de Madrid con los alquileres de ${name}`}
                sizes="(min-width: 60rem) 30vw, 50vw"
                quality={75}
                className="shot"
              />
              <figcaption className="mt-3 text-sm font-medium">
                {name}
              </figcaption>
            </figure>
          ))}
        </section>

        <section className="board band">
          <div className="analysis wrap">
            <Image
              src={analysisShot}
              alt="Resultado de un análisis: solvencia 85 sobre 100, riesgo bajo, ingresos, empleador y anomalías"
              sizes="(min-width: 60rem) 42vw, 100vw"
              quality={75}
              className="analysis-shot"
            />
            <div className="min-w-0">
              <h2>De la nómina al riesgo</h2>
              <p className="lead mt-6">
                Sube PDFs de nóminas o contratos. Gemini los analiza en segundo
                plano, sin bloquear la API.
              </p>
            </div>
          </div>
        </section>

        <section className="stack wrap">
          <h2>Con qué está hecho</h2>
          <dl className="mt-12 border-t-2 border-edge">
            {stack.map(({ name, role }) => (
              <div
                key={name}
                className="grid gap-x-8 gap-y-1 border-b border-rule py-5 md:grid-cols-2 md:items-baseline"
              >
                <dt className="text-title font-extrabold">{name}</dt>
                <dd className="text-muted">{role}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="board band">
        <div className="wrap flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
          <div>
            <p className="text-section leading-none font-extrabold tracking-display">
              PropTech
            </p>
            <p className="mt-4 text-sm text-muted">
              Proyecto de portfolio: una plataforma SaaS inmobiliaria.
            </p>
          </div>
          <Link href="/login" className="btn btn--large">
            Probar la demo
          </Link>
        </div>
      </footer>
    </>
  );
}
