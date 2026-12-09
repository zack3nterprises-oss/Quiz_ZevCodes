"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function QuickJoinForm() {
  const router = useRouter();
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setError("Enter your 6-character session code.");
      return;
    }
    setError("");
    router.push(`/join?code=${encodeURIComponent(cleaned)}`);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            if (error) setError("");
          }}
          maxLength={8}
          placeholder="ENTER CODE (E.G. ZEV42A)"
          aria-label="Session joining code"
          className="h-12 font-mono text-base font-bold tracking-[0.18em] uppercase text-center sm:text-left"
        />
        <Button type="submit" size="lg" className="h-12 shrink-0 px-6">
          Join Quiz
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
      {error ? (
        <p className="text-xs font-medium text-red-600">{error}</p>
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <QrCode className="h-3.5 w-3.5 text-cyan-600" />
          No account required for students — join via session code or QR scan.
        </p>
      )}
    </form>
  );
}
