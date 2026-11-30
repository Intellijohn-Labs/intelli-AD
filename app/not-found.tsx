import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      {/* The publication tab strip has no place on a 404 (the path can't be matched in the layout). */}
      <style>{"#publication-bar{display:none!important}"}</style>
      <p className="font-mono text-sm tracking-widest text-slate-500">404</p>
      <h1 className="mt-2 text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-sm text-slate-500">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
      <Link href="/" className="mt-6 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white dark:bg-white dark:text-slate-900">Back to Home</Link>
    </main>
  );
}
