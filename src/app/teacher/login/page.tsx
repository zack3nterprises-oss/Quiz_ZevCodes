import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ZevLogo } from "@/components/brand/zev-logo";
import { LoginForm } from "@/components/teacher/login-form";
import { isSupabaseConfigured } from "@/lib/env";

export default function TeacherLoginPage() {
  const configured = isSupabaseConfigured();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 text-slate-950">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <ZevLogo showTagline />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-12">
        <Suspense
          fallback={
            <div className="h-96 w-full max-w-md animate-pulse rounded-2xl border border-slate-200 bg-white" />
          }
        >
          <LoginForm supabaseConfigured={configured} />
        </Suspense>
      </main>
    </div>
  );
}
