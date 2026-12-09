"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Edit3,
  Eye,
  Play,
  PlusCircle,
  Trash2,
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
import { Dialog } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";

export interface QuizSummary {
  id: string;
  title: string;
  description: string;
  question_count: number;
  updated_at: string;
}

interface QuizLibraryClientProps {
  initialQuizzes: QuizSummary[];
  initialLaunchQuizId?: string;
}

export function QuizLibraryClient({
  initialQuizzes,
  initialLaunchQuizId,
}: QuizLibraryClientProps) {
  const router = useRouter();
  const [quizzes, setQuizzes] = React.useState<QuizSummary[]>(initialQuizzes);
  const [deleteTarget, setDeleteTarget] = React.useState<QuizSummary | null>(
    null
  );
  const [launchTarget, setLaunchTarget] = React.useState<QuizSummary | null>(
    () =>
      initialLaunchQuizId
        ? initialQuizzes.find((q) => q.id === initialLaunchQuizId) ?? null
        : null
  );
  const [antiCheatEnabled, setAntiCheatEnabled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/teacher/quizzes/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not delete quiz.");
        return;
      }
      setQuizzes((prev) => prev.filter((q) => q.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch {
      setError("Network error while deleting quiz.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmLaunchSession() {
    if (!launchTarget) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/teacher/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quiz_id: launchTarget.id,
          anti_cheat_enabled: antiCheatEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not start live session.");
        return;
      }
      router.push(`/teacher/sessions/${data.session.id}`);
    } catch {
      setError("Network error while starting session.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
            My Quizzes
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage your question sets or launch a live multiplayer session.
          </p>
        </div>
        <Link href="/teacher/quizzes/new">
          <Button>
            <PlusCircle className="h-4 w-4" />
            Create Quiz
          </Button>
        </Link>
      </div>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {quizzes.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center space-y-4">
            <p className="text-base font-bold text-slate-950">
              You haven&apos;t created any quizzes yet
            </p>
            <p className="mx-auto max-w-md text-sm text-slate-600">
              Build your first quiz with multiple-choice options and per-question
              timers, then host it live with a join code and QR code.
            </p>
            <Link href="/teacher/quizzes/new" className="inline-block">
              <Button>
                <PlusCircle className="h-4 w-4" />
                Create Your First Quiz
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {quizzes.map((quiz) => (
            <Card key={quiz.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <CardTitle className="line-clamp-2">{quiz.title}</CardTitle>
                  <Badge variant="default" className="shrink-0">
                    {quiz.question_count}{" "}
                    {quiz.question_count === 1 ? "Question" : "Questions"}
                  </Badge>
                </div>
                <CardDescription className="line-clamp-2">
                  {quiz.description || "No description provided."}
                </CardDescription>
              </CardHeader>

              <CardContent className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-2">
                  <Link href={`/teacher/quizzes/${quiz.id}/edit`}>
                    <Button variant="outline" size="sm">
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                  </Link>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setError(null);
                      setDeleteTarget(quiz);
                    }}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>

                <Button
                  size="sm"
                  disabled={quiz.question_count === 0}
                  onClick={() => {
                    setError(null);
                    setAntiCheatEnabled(false);
                    setLaunchTarget(quiz);
                  }}
                >
                  <Play className="h-3.5 w-3.5" />
                  Start Live Session
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !busy) setDeleteTarget(null);
        }}
        title="Delete Quiz?"
        description={
          deleteTarget
            ? `Are you sure you want to permanently delete "${deleteTarget.title}"? This removes all its questions and historical session records.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2.5">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={confirmDelete}
          >
            {busy ? "Deleting..." : "Yes, Delete Quiz"}
          </Button>
        </div>
      </Dialog>

      {/* Start Live Session Configuration Dialog */}
      <Dialog
        open={Boolean(launchTarget)}
        onOpenChange={(open) => {
          if (!open && !busy) setLaunchTarget(null);
        }}
        title="Start Live Quiz Session"
        description={
          launchTarget
            ? `Create a live waiting room for "${launchTarget.title}".`
            : undefined
        }
      >
        <div className="space-y-5">
          <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Eye className="h-4 w-4 text-blue-600" />
                Tab-Visibility Monitoring (Optional)
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Records when a student&apos;s quiz tab becomes hidden or returns.
                Does not deduct marks automatically or monitor other devices.
              </p>
            </div>
            <Switch
              checked={antiCheatEnabled}
              onCheckedChange={setAntiCheatEnabled}
              aria-label="Enable optional tab visibility monitoring"
            />
          </div>

          <div className="flex justify-end gap-2.5">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setLaunchTarget(null)}
            >
              Cancel
            </Button>
            <Button disabled={busy} onClick={confirmLaunchSession}>
              <Play className="h-4 w-4" />
              {busy ? "Starting..." : "Create Waiting Room"}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
