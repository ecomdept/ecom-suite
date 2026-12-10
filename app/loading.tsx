export default function Loading() {
  return (
    <div aria-busy="true" className="min-h-svh bg-canvas">
      <div className="h-16 border-b border-stone-200/70 bg-surface/80" />
      <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
        <span className="sr-only" role="status">Loading…</span>
        <div className="skeleton h-44 rounded-[2rem]" />
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => <div className="skeleton h-28 rounded-2xl" key={index} />)}
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="skeleton h-80 rounded-2xl" />
          <div className="skeleton h-80 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
