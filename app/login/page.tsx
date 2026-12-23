import Link from "next/link";
import Image from "next/image";
import type { CSSProperties } from "react";
import LoginForm from "@/components/auth/LoginForm";
import { getAppearance } from "@/lib/appearance";
import { accentVars } from "@/lib/appearance-presets";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const { accent } = await getAppearance();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background p-4 sm:p-6" style={accentVars(accent) as CSSProperties}>
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image src="/ashik-international-logo.webp" alt="Ashik International logo" width={64} height={64} className="h-16 w-16 rounded-2xl border border-slate-200 bg-white object-contain" priority />
          <h1 className="mt-4 text-xl font-semibold tracking-tight">Ashik International</h1>
          <p className="mt-1 text-sm text-slate-500">Log in to the Social Media Hub</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <LoginForm />
          <p className="mt-5 text-center text-xs text-slate-500">Forgot your password? Ask your administrator.</p>
        </div>
        <nav aria-label="Legal information" className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-slate-500">
          <Link href="/privacy-policy" className="hover:text-slate-900 hover:underline">Privacy Policy</Link>
          <Link href="/terms-of-service" className="hover:text-slate-900 hover:underline">Terms of Service</Link>
          <Link href="/data-deletion" className="hover:text-slate-900 hover:underline">Data Deletion</Link>
        </nav>
      </div>
    </main>
  );
}
