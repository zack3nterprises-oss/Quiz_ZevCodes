"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  Hash,
  Sparkles,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ValidatedSessionInfo {
  sessionId: string;
  joinCode: string;
  quizTitle: string;
  status: string;
  antiCheatEnabled: boolean;
  existingParticipantName: string | null;
}

export function JoinForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialCode = (searchParams.get("code") ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  const [code, setCode] = React.useState(initialCode);
  const [displayName, setDisplayName] = React.useState("");
  const [sessionInfo, setSessionInfo] =
    React.useState<ValidatedSessionInfo | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [joining, setJoining] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const validateCode = React.useCallback(async (targetCode: string) => {
    const cleaned = targetCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setError("Enter a valid session code (4–10 characters).");
      return;
    }

    setChecking(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/sessions/validate?code=${encodeURIComponent(cleaned)}`
      );
      const data = await res.json();
      if (!res.ok) {
        setSessionInfo(null);
        setError(data.error ?? "Could not find a live session with that code.");
        return;
      }
      setSessionInfo(data as ValidatedSessionInfo);
    } catch {
      setError("Network error while checking session code.");
    } finally {
      setChecking(false);
    }
  }, []);

  React.useEffect(() => {
    if (initialCode.length < 4) return;
    let cancelled = false;

    fetch(`/api/sessions/validate?code=${encodeURIComponent(initialCode)}`)
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setSessionInfo(null);
          setError(
            data.error ?? "Could not find a live session with that code."
          );
          return;
        }
        setSessionInfo(data as ValidatedSessionInfo);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Network error while checking session code.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [initialCode]);

  async function handleJoin(e: React.FormEvent, reconnect = false) {
    e.preventDefault();
    if (!sessionInfo) return;

    if (!reconnect && !displayName.trim()) {
      setError("Please enter your display name.");
      return;
    }

    setJoining(true);
    setError(null);
    try {
      const res = await fetch("/api/sessions/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: sessionInfo.joinCode,
          displayName: reconnect
            ? sessionInfo.existingParticipantName
            : displayName.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to join session.");
        return;
      }
      router.push(`/play/${data.sessionId}`);
    } catch {
      setError("Network error while joining session.");
    } finally {
      setJoining(false);
    }
  }

  return (
    <Card className="w-full max-w-md border-slate-200 shadow-lg shadow-slate-900/[0.04]">
      <CardHeader className="space-y-1.5">
        <Badge variant="cyan" className="w-fit">
          <Sparkles className="h-3 w-3" />
          No Account Needed
        </Badge>
        <CardTitle className="text-2xl pt-1">Join Live Quiz</CardTitle>
        <CardDescription>
          Enter the session code from your teacher&apos;s screen or QR code.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {error ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {!sessionInfo ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void validateCode(code);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="join-code">Session Code</Label>
              <div className="relative">
                <Hash className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                <Input
                  id="join-code"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase());
                    if (error) setError(null);
                  }}
                  placeholder="E.G. ZEV42A"
                  maxLength={10}
                  className="h-12 pl-10 font-mono text-lg font-bold tracking-[0.2em] uppercase"
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={checking}
            >
              {checking ? "Checking Code..." : "Find Session"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold uppercase tracking-widest text-blue-700">
                  Code: {sessionInfo.joinCode}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSessionInfo(null);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-slate-500 underline hover:text-slate-900 cursor-pointer"
                >
                  Change code
                </button>
              </div>
              <p className="text-base font-extrabold text-slate-950">
                {sessionInfo.quizTitle}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  variant={sessionInfo.status === "active" ? "success" : "cyan"}
                >
                  {sessionInfo.status === "active"
                    ? "Quiz In Progress (Late Join Allowed)"
                    : "Waiting Room Open"}
                </Badge>
              </div>
              {sessionInfo.antiCheatEnabled ? (
                <p className="flex items-start gap-1.5 pt-1 text-[11px] leading-relaxed text-slate-600">
                  <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                  Tab-visibility monitoring is enabled by your teacher for this
                  session.
                </p>
              ) : null}
            </div>

            {sessionInfo.existingParticipantName ? (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Reconnecting as {sessionInfo.existingParticipantName}
                </div>
                <Button
                  size="lg"
                  className="w-full"
                  disabled={joining}
                  onClick={(e) => void handleJoin(e, true)}
                >
                  {joining ? "Reconnecting..." : "Rejoin Session"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleJoin(e, false)}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="display-name">Your Display Name</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
                    <Input
                      id="display-name"
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter your name"
                      maxLength={40}
                      className="h-12 pl-10 text-base"
                      autoFocus
                      required
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={joining}
                >
                  {joining ? "Joining Waiting Room..." : "Enter Waiting Room"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
