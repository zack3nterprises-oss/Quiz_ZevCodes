import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { ZevLogo } from "@/components/brand/zev-logo";
import { JoinForm } from "@/components/student/join-form";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-slate-50 via-white to-slate-50/70 text-slate-950">
      <header className="border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <ZevLogo showTagline />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Student Quiz Portal
          </span>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="mb-6 text-center space-y-2 max-w-md">
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Enter Your{" "}
            <span className="bg-gradient-to-r from-blue-600 to-cyan-500 bg-clip-text text-transparent">
              Joining Code
            </span>
          </h1>
          <p className="text-sm text-slate-600">
            Join your live Zev++ Quiz session using the code or QR link from
            your teacher. No account is required.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="h-80 w-full max-w-md animate-pulse rounded-2xl border border-slate-200 bg-white" />
          }
        >
          <JoinForm />
        </Suspense>
      </main>

      <footer className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 text-xs text-slate-500 sm:px-6">
          <span className="font-semibold text-slate-700">
            Zev++ Quiz — BUILT FOR CAPABILITY
          </span>
          <span>Live Multiplayer Classroom Platform</span>
        </div>
      </footer>
    </div>
  );
}
