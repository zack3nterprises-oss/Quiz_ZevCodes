"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Lock, Mail, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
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

interface LoginFormProps {
  supabaseConfigured: boolean;
}

export function LoginForm({ supabaseConfigured }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/teacher";

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(() => {
    const errParam = searchParams.get("error");
    if (errParam === "auth_callback_failed") {
      return "Authentication failed. Please sign in again.";
    }
    if (errParam === "unauthorized_teacher") {
      return "Access denied: Only the authorized Zev++ teacher email can open the Teacher Portal.";
    }
    return null;
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabaseConfigured) {
      setError(
        "Supabase is not configured yet. Add your environment variables in .env.local first."
      );
      return;
    }

    setError(null);

    if (!email.trim() || password.length < 6) {
      setError(
        "Enter a valid email address and a password of at least 6 characters."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message);
        return;
      }

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/teacher";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError(
        "Unable to reach authentication service. Check your connection and Supabase settings."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="w-full max-w-md border-slate-200 shadow-lg shadow-slate-900/[0.04]">
      <CardHeader className="space-y-2">
        <Badge variant="default" className="w-fit">
          <ShieldCheck className="h-3.5 w-3.5" />
          Authorized Teacher Only
        </Badge>
        <CardTitle className="pt-1 text-2xl">Teacher Sign In</CardTitle>
        <CardDescription>
          Enter your Zev++ teacher email and password to create quizzes, upload
          diagrams, and host live sessions.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {!supabaseConfigured ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-900">
            <strong>Supabase setup pending:</strong> Add your Supabase URL and
            keys to <code className="font-mono">.env.local</code> to enable
            sign-in.
          </div>
        ) : null}

        {error ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="teacher-email">Teacher Email</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <Input
                id="teacher-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="zevcodes@gmail.com"
                className="pl-10"
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="teacher-password">Password</Label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <Input
                id="teacher-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="pl-10"
                autoComplete="current-password"
                minLength={6}
                required
              />
            </div>
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={loading || !supabaseConfigured}
          >
            {loading ? "Signing in..." : "Sign In to Teacher Portal"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
