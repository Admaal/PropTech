export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Cargando página">
      <span className="sr-only">Cargando página…</span>
      <div className="mb-8 space-y-3">
        <div className="skeleton h-10 w-64 motion-safe:animate-pulse" />
        <div className="skeleton h-5 w-96 max-w-full motion-safe:animate-pulse" />
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="skeleton h-96 motion-safe:animate-pulse" />
        <div className="skeleton h-96 motion-safe:animate-pulse" />
      </div>
    </div>
  );
}
