import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto grid max-w-xl gap-2">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-sm">That page doesn&apos;t exist in C3.</p>
      <p className="text-sm">
        <Link href="/" className="font-medium underline underline-offset-2">
          Go to Today
        </Link>
      </p>
    </div>
  );
}
