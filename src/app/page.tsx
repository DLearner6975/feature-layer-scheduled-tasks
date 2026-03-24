export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl items-center justify-center px-6">
      <div className="text-center">
        <h1 className="text-2xl font-semibold">Sync Worker API</h1>
        <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
          Use the protected endpoints under <code>/api/sync</code> to run jobs.
        </p>
      </div>
    </main>
  );
}
