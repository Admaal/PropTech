"use client";

import Image from "next/image";
import Link from "next/link";
import mapShot from "@/assets/mapa-a.webp";
import { Icon } from "@/components/icons";
import { LoginForm } from "@/components/login-form";
import { PublicHeader } from "@/components/public-header";
import { DemoWarmupBanner } from "@/components/demo-warmup-banner";
import { useApiWarmup } from "@/hooks/use-api-warmup";

interface LoginPageClientProps {
  demoEnabled: boolean;
}

export function LoginPageClient({ demoEnabled }: LoginPageClientProps) {
  const { phase, retry } = useApiWarmup();

  return (
    <>
      <PublicHeader />
      <main
        id="contenido"
        className="wrap grid items-center gap-x-16 py-10 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-2"
      >
        <div className="w-full max-w-xl min-w-0">
          <Link
            href="/"
            className="link inline-flex min-h-8 items-center gap-1 text-sm"
          >
            <Icon name="left" />
            Volver
          </Link>
          <h1 className="mt-4 text-3xl">Probar la demo</h1>
          <p className="mt-3 mb-8 text-muted">
            Elige una inmobiliaria de ejemplo. El registro está deshabilitado en
            esta demo.
          </p>
          <DemoWarmupBanner phase={phase} onRetry={retry} />
          <LoginForm demoEnabled={demoEnabled} apiReady={phase === "ready"} />
        </div>
        <Image
          src={mapShot}
          alt=""
          sizes="40vw"
          quality={75}
          className="shot hidden max-h-[76svh] object-cover object-bottom lg:block"
        />
      </main>
    </>
  );
}
