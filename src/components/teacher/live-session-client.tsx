"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  Flag,
  Lock,
  Play,
  QrCode,
  Radio,
  Trophy,
  Users,
} from "lucide-react";
import { CountdownTimer } from "@/components/quiz/countdown-timer";
import { LeaderboardView } from "@/components/quiz/leaderboard-view";
import { SoundToggle } from "@/components/quiz/sound-toggle";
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
import { quizSoundEngine } from "@/lib/audio/quiz-sound-engine";
import type { TeacherSessionSnapshot } from "@/lib/sessions/server-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface LiveSessionClientProps {
  initialSnapshot: TeacherSessionSnapshot;
  supabaseConfigured: boolean;
}

export function LiveSessionClient({
  initialSnapshot,
  supabaseConfigured,
}: LiveSessionClientProps) {
  const router = useRouter();
  const [snapshot, setSnapshot] =
    React.useState<TeacherSessionSnapshot>(initialSnapshot);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [confirmEndOpen, setConfirmEndOpen] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<
    "participants" | "leaderboard" | "monitoring"
  >("participants");
  const [clientJoinUrl, setClientJoinUrl] = React.useState<string>(
    initialSnapshot.joinUrl
  );
  const [clientQrDataUrl, setClientQrDataUrl] = React.useState<string>(
    initialSnapshot.qrDataUrl
  );

  const sessionId = snapshot.session.id;
  const prevParticipantCountRef = React.useRef(
    initialSnapshot.participants.length
  );
  const prevPhaseKeyRef = React.useRef(
    `${initialSnapshot.session.status}:${initialSnapshot.session.current_question_index}:${initialSnapshot.session.question_phase}`
  );

  // Always anchor Join URL & QR Code to the teacher's active browser origin
  // so scanning QR never redirects students to a protected preview deployment URL.
  React.useEffect(() => {
    const publicJoinUrl = `${window.location.origin}/join?code=${encodeURIComponent(
      snapshot.session.join_code
    )}`;
    if (publicJoinUrl === snapshot.joinUrl) {
      return;
    }

    let cancelled = false;
    QRCode.toDataURL(publicJoinUrl, {
      width: 320,
      margin: 2,
      color: { dark: "#0B1220", light: "#FFFFFF" },
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setClientJoinUrl(publicJoinUrl);
          setClientQrDataUrl(dataUrl);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [snapshot.session.join_code, snapshot.joinUrl]);

  // Interactive BGM & SFX synchronized to live session phases
  React.useEffect(() => {
    if (snapshot.session.status === "waiting") {
      quizSoundEngine.setBgm("waiting");
    } else if (
      snapshot.session.status === "active" &&
      snapshot.session.question_phase === "open"
    ) {
      quizSoundEngine.setBgm(
        "question",
        snapshot.session.current_question_index
      );
    } else {
      quizSoundEngine.setBgm("none");
    }
    return () => {
      quizSoundEngine.setBgm("none");
    };
  }, [
    snapshot.session.status,
    snapshot.session.question_phase,
    snapshot.session.current_question_index,
  ]);

  React.useEffect(() => {
    if (snapshot.participants.length > prevParticipantCountRef.current) {
      quizSoundEngine.playJoinChime();
    }
    prevParticipantCountRef.current = snapshot.participants.length;
  }, [snapshot.participants.length]);

  React.useEffect(() => {
    const key = `${snapshot.session.status}:${snapshot.session.current_question_index}:${snapshot.session.question_phase}`;
    if (key === prevPhaseKeyRef.current) return;
    prevPhaseKeyRef.current = key;

    if (
      snapshot.session.status === "active" &&
      snapshot.session.question_phase === "open"
    ) {
      quizSoundEngine.playQuestionStart();
    } else if (snapshot.session.status === "ended") {
      quizSoundEngine.playVictoryFanfare();
    } else if (snapshot.session.question_phase === "revealed") {
      quizSoundEngine.playRevealResult(null);
    }
  }, [
    snapshot.session.status,
    snapshot.session.current_question_index,
    snapshot.session.question_phase,
  ]);

  const refreshSnapshot = React.useCallback(async () => {
    try {
      const res = await fetch(`/api/teacher/sessions/${sessionId}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const next = (await res.json()) as TeacherSessionSnapshot;
      setSnapshot(next);
    } catch {
      // Transient network hiccup; next realtime event or poll will recover
    }
  }, [sessionId]);

  // Subscribe to Supabase Realtime Broadcast + Postgres Changes + safety poll
  React.useEffect(() => {
    if (
      snapshot.session.status === "ended" ||
      snapshot.session.status === "expired"
    ) {
      return;
    }

    let cleanup: (() => void) | undefined;
    if (supabaseConfigured) {
      try {
        const supabase = createSupabaseBrowserClient();
        const broadcastChannel = supabase
          .channel(`zev-session:${sessionId}`)
          .on("broadcast", { event: "session_updated" }, () => {
            void refreshSnapshot();
          })
          .on("broadcast", { event: "participant_joined" }, () => {
            void refreshSnapshot();
          })
          .on("broadcast", { event: "answer_received" }, () => {
            void refreshSnapshot();
          })
          .on("broadcast", { event: "monitoring_recorded" }, () => {
            void refreshSnapshot();
          })
          .subscribe();

        const pgChannel = supabase
          .channel(`teacher-pg:${sessionId}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "participants",
              filter: `session_id=eq.${sessionId}`,
            },
            () => void refreshSnapshot()
          )
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "answers",
              filter: `session_id=eq.${sessionId}`,
            },
            () => void refreshSnapshot()
          )
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "monitoring_events",
              filter: `session_id=eq.${sessionId}`,
            },
            () => void refreshSnapshot()
          )
          .subscribe();

        cleanup = () => {
          void supabase.removeChannel(broadcastChannel);
          void supabase.removeChannel(pgChannel);
        };
      } catch {
        // Fallback poll still keeps teacher live
      }
    }

    const poll = window.setInterval(() => {
      void refreshSnapshot();
    }, 4000);

    return () => {
      cleanup?.();
      window.clearInterval(poll);
    };
  }, [
    sessionId,
    snapshot.session.status,
    supabaseConfigured,
    refreshSnapshot,
  ]);

  async function sendControlAction(
    action:
      | "start_quiz"
      | "close_question"
      | "reveal_question"
      | "next_question"
      | "end_session"
      | "toggle_anti_cheat",
    extra?: { anti_cheat_enabled?: boolean }
  ) {
    setBusyAction(action);
    setError(null);
    try {
      const res = await fetch(`/api/teacher/sessions/${sessionId}/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to update session.");
        return;
      }
      if (action === "end_session") {
        setConfirmEndOpen(false);
        router.push(`/teacher/sessions/${sessionId}/results`);
        return;
      }
      await refreshSnapshot();
    } catch {
      setError("Network error while controlling session.");
    } finally {
      setBusyAction(null);
    }
  }

  async function copyJoinLink() {
    try {
      await navigator.clipboard.writeText(clientJoinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  const { session, questions, participants, currentAnswerStats, leaderboard, monitoringEvents } =
    snapshot;
  const currentQuestion =
    session.current_question_index >= 0
      ? questions[session.current_question_index] ?? null
      : null;
  const isLastQuestion =
    session.current_question_index >= questions.length - 1;
  const totalHiddenIncidents = monitoringEvents.filter(
    (m) => m.event_type === "tab_hidden"
  ).length;

  return (
    <div className="space-y-6 animate-zev-in">
      {/* Top Session Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                session.status === "waiting"
                  ? "cyan"
                  : session.status === "active"
                    ? "success"
                    : "neutral"
              }
            >
              <Radio className="h-3 w-3" />
              {session.status === "waiting"
                ? "Waiting Room"
                : session.status === "active"
                  ? "Live Session"
                  : session.status.toUpperCase()}
            </Badge>
            <span className="font-mono text-xs font-bold text-slate-500">
              Code: {session.join_code}
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-950">
            {session.quiz_title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SoundToggle
            playingBgm={
              session.status === "waiting" ||
              (session.status === "active" &&
                session.question_phase === "open")
            }
          />
          {session.status === "ended" ? (
            <Link href={`/teacher/sessions/${sessionId}/results`}>
              <Button>
                <Trophy className="h-4 w-4" />
                View Final Results
              </Button>
            </Link>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={copyJoinLink}>
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Copied Join Link" : "Copy Join Link"}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setConfirmEndOpen(true)}
                disabled={Boolean(busyAction)}
              >
                <Flag className="h-3.5 w-3.5" />
                End Session
              </Button>
            </>
          )}
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* WAITING ROOM VIEW */}
      {session.status === "waiting" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Join Code & QR Display */}
          <Card className="lg:col-span-5 border-blue-200 bg-gradient-to-b from-blue-50/40 to-white">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <QrCode className="h-5 w-5 text-blue-600" />
                Join Information
              </CardTitle>
              <CardDescription>
                Project this code or QR code for students to join.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 text-center">
              <div className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">
                  Session Code
                </p>
                <p className="mt-1 font-mono text-4xl font-extrabold tracking-[0.22em] text-blue-600 sm:text-5xl">
                  {session.join_code}
                </p>
              </div>

              <div className="mx-auto w-fit rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={clientQrDataUrl}
                  alt={`QR Code to join session ${session.join_code}`}
                  className="h-48 w-48"
                />
              </div>

              <p className="break-all font-mono text-xs text-slate-500">
                {clientJoinUrl}
              </p>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <Eye className="h-3.5 w-3.5 text-blue-600" />
                    Tab-Visibility Monitoring
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Optional • Disabled by default • No automatic penalties
                  </p>
                </div>
                <Switch
                  checked={session.anti_cheat_enabled}
                  disabled={Boolean(busyAction)}
                  onCheckedChange={(checked) =>
                    void sendControlAction("toggle_anti_cheat", {
                      anti_cheat_enabled: checked,
                    })
                  }
                  aria-label="Toggle tab visibility monitoring"
                />
              </div>
            </CardContent>
          </Card>

          {/* Waiting Room Participants & Start Control */}
          <Card className="lg:col-span-7 flex flex-col justify-between">
            <div>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5 text-blue-600" />
                    Waiting Room ({participants.length})
                  </CardTitle>
                  <CardDescription>
                    Students appear here live as soon as they join.
                  </CardDescription>
                </div>
                <Button
                  size="lg"
                  disabled={Boolean(busyAction)}
                  onClick={() => void sendControlAction("start_quiz")}
                >
                  <Play className="h-4 w-4" />
                  {busyAction === "start_quiz" ? "Starting..." : "Start Quiz"}
                </Button>
              </CardHeader>
              <CardContent>
                {participants.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-12 text-center space-y-2">
                    <p className="text-sm font-bold text-slate-800">
                      Waiting for students to join...
                    </p>
                    <p className="text-xs text-slate-500">
                      Share code{" "}
                      <span className="font-mono font-bold text-blue-600">
                        {session.join_code}
                      </span>{" "}
                      or let students scan the QR code.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2.5">
                    {participants.map((p) => (
                      <div
                        key={p.id}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-900"
                      >
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        {p.display_name}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </div>

            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4 text-xs text-slate-600">
              {questions.length}{" "}
              {questions.length === 1 ? "question" : "questions"} ready • You
              control when each question advances.
            </div>
          </Card>
        </div>
      ) : null}

      {/* ACTIVE QUESTION CONTROLLER */}
      {session.status === "active" && currentQuestion ? (
        <div className="space-y-6">
          <Card className="border-blue-200">
            <CardContent className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Badge variant="default">
                    Question {session.current_question_index + 1} of{" "}
                    {questions.length}
                  </Badge>
                  <Badge
                    variant={
                      session.question_phase === "open"
                        ? "success"
                        : session.question_phase === "revealed"
                          ? "cyan"
                          : "neutral"
                    }
                  >
                    {session.question_phase === "open"
                      ? "Accepting Answers"
                      : session.question_phase === "revealed"
                        ? "Answer Revealed"
                        : "Submissions Closed"}
                  </Badge>
                </div>

                <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                  <BarChart3 className="h-4 w-4 text-blue-600" />
                  <span>
                    {currentAnswerStats.totalAnswered} /{" "}
                    {currentAnswerStats.totalParticipants} answered
                  </span>
                </div>
              </div>

              <CountdownTimer
                serverNow={snapshot.serverNow}
                questionStartedAt={session.question_started_at}
                questionDeadlineAt={session.question_deadline_at}
                isOpen={session.question_phase === "open"}
                onExpire={() => void refreshSnapshot()}
              />

              <h2 className="text-xl font-extrabold text-slate-950 sm:text-2xl">
                {currentQuestion.prompt}
              </h2>

              {currentQuestion.image_url ? (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-3 flex justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentQuestion.image_url}
                    alt="Question reference diagram"
                    className="max-h-64 w-auto rounded-xl object-contain"
                  />
                </div>
              ) : null}

              {/* Answer Distribution or Typed Responses */}
              {currentQuestion.question_type === "fill_blank" ||
              currentQuestion.question_type === "short_answer" ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                      Accepted Correct Answer(s)
                    </p>
                    <p className="mt-1 text-base font-extrabold text-emerald-950">
                      {currentQuestion.accepted_answers.join(" • ")}
                    </p>
                  </div>

                  {currentAnswerStats.textResponses.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {currentAnswerStats.textResponses.map((resp) => (
                        <div
                          key={resp.participant_id}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm",
                            resp.is_correct
                              ? "border-emerald-200 bg-emerald-50/50"
                              : "border-red-200 bg-red-50/40"
                          )}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-500">
                              {resp.display_name}
                            </p>
                            <p className="truncate font-bold text-slate-950">
                              {resp.text_answer}
                            </p>
                          </div>
                          <Badge
                            variant={resp.is_correct ? "success" : "destructive"}
                          >
                            {resp.is_correct ? "Correct" : "Incorrect"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">
                      Waiting for student typed responses...
                    </p>
                  )}
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {currentQuestion.options.map((opt, idx) => {
                    const count =
                      currentAnswerStats.optionCounts[opt.id] ?? 0;
                    const pct =
                      currentAnswerStats.totalAnswered > 0
                        ? Math.round(
                            (count / currentAnswerStats.totalAnswered) * 100
                          )
                        : 0;

                    return (
                      <div
                        key={opt.id}
                        className={cn(
                          "rounded-xl border p-3.5 space-y-2",
                          opt.is_correct
                            ? "border-emerald-300 bg-emerald-50/50"
                            : "border-slate-200 bg-white"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={cn(
                                "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold",
                                opt.is_correct
                                  ? "bg-emerald-600 text-white"
                                  : "bg-slate-100 text-slate-700"
                              )}
                            >
                              {String.fromCharCode(65 + idx)}
                            </span>
                            <span className="truncate text-sm font-semibold text-slate-900">
                              {opt.option_text}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-600 shrink-0">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              opt.is_correct ? "bg-emerald-500" : "bg-blue-500"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Teacher Progression Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">
                  Questions never auto-advance when the timer finishes—you decide
                  when to move on.
                </p>

                <div className="flex flex-wrap items-center gap-2.5">
                  {session.question_phase === "open" ? (
                    <Button
                      variant="outline"
                      disabled={Boolean(busyAction)}
                      onClick={() => void sendControlAction("close_question")}
                    >
                      <Lock className="h-4 w-4" />
                      Close Submissions
                    </Button>
                  ) : null}

                  {session.question_phase !== "revealed" ? (
                    <Button
                      variant="cyan"
                      disabled={Boolean(busyAction)}
                      onClick={() => void sendControlAction("reveal_question")}
                    >
                      <Eye className="h-4 w-4" />
                      Reveal Answer &amp; Leaderboard
                    </Button>
                  ) : null}

                  {!isLastQuestion ? (
                    <Button
                      disabled={Boolean(busyAction)}
                      onClick={() => void sendControlAction("next_question")}
                    >
                      Next Question
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : (
                    <Button
                      variant="navy"
                      disabled={Boolean(busyAction)}
                      onClick={() => setConfirmEndOpen(true)}
                    >
                      <Trophy className="h-4 w-4" />
                      Finish &amp; Show Final Results
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Monitoring Tabs: Participants / Live Leaderboard / Anti-Cheat Log */}
          <Card>
            <CardHeader className="border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("participants")}
                    className={cn(
                      "rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer",
                      activeTab === "participants"
                        ? "bg-white text-slate-950 shadow-sm"
                        : "text-slate-600 hover:text-slate-950"
                    )}
                  >
                    Participants ({participants.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("leaderboard")}
                    className={cn(
                      "rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer",
                      activeTab === "leaderboard"
                        ? "bg-white text-slate-950 shadow-sm"
                        : "text-slate-600 hover:text-slate-950"
                    )}
                  >
                    Live Leaderboard
                  </button>
                  {session.anti_cheat_enabled ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("monitoring")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition cursor-pointer",
                        activeTab === "monitoring"
                          ? "bg-white text-slate-950 shadow-sm"
                          : "text-slate-600 hover:text-slate-950"
                      )}
                    >
                      Tab Monitoring
                      {totalHiddenIncidents > 0 ? (
                        <Badge variant="warning">{totalHiddenIncidents}</Badge>
                      ) : null}
                    </button>
                  ) : null}
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-5">
              {activeTab === "participants" ? (
                participants.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No students have joined yet. Share code{" "}
                    <span className="font-mono font-bold">{session.join_code}</span>.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {participants.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={cn(
                              "h-2 w-2 shrink-0 rounded-full",
                              p.is_connected ? "bg-emerald-500" : "bg-slate-300"
                            )}
                          />
                          <span className="truncate text-sm font-semibold text-slate-900">
                            {p.display_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {session.anti_cheat_enabled &&
                          p.tab_hidden_count > 0 ? (
                            <Badge variant="warning">
                              {p.tab_hidden_count} tab
                            </Badge>
                          ) : null}
                          {p.answered_current ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <span className="text-[11px] font-medium text-slate-400">
                              Waiting
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : null}

              {activeTab === "leaderboard" ? (
                <LeaderboardView entries={leaderboard} />
              ) : null}

              {activeTab === "monitoring" && session.anti_cheat_enabled ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                    <strong>Note on Visibility Monitoring:</strong> Browser tab
                    visibility events show when a participant&apos;s browser tab
                    became hidden or returned. They do not prove cheating, do
                    not detect external devices/screenshots, and never deduct
                    quiz marks automatically.
                  </div>

                  {monitoringEvents.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No tab visibility events recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {monitoringEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <Badge
                              variant={
                                ev.event_type === "tab_hidden"
                                  ? "warning"
                                  : "neutral"
                              }
                            >
                              {ev.event_type === "tab_hidden"
                                ? "Left Tab"
                                : "Returned"}
                            </Badge>
                            <span className="font-bold text-slate-900">
                              {ev.display_name}
                            </span>
                          </div>
                          <span className="font-mono text-slate-500">
                            {new Date(ev.occurred_at).toLocaleTimeString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Confirm End Session Dialog */}
      <Dialog
        open={confirmEndOpen}
        onOpenChange={(open) => {
          if (!open && !busyAction) setConfirmEndOpen(false);
        }}
        title="End Live Session?"
        description="Ending the session locks all submissions and publishes the final leaderboard to all connected students."
      >
        <div className="flex justify-end gap-2.5">
          <Button
            variant="outline"
            disabled={Boolean(busyAction)}
            onClick={() => setConfirmEndOpen(false)}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={Boolean(busyAction)}
            onClick={() => void sendControlAction("end_session")}
          >
            {busyAction === "end_session" ? "Ending..." : "End Session & Publish Results"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
