"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  Hourglass,
  Radio,
  Trophy,
  Users,
  WifiOff,
  XCircle,
} from "lucide-react";
import { ZevLogo } from "@/components/brand/zev-logo";
import { CountdownTimer } from "@/components/quiz/countdown-timer";
import { LeaderboardView } from "@/components/quiz/leaderboard-view";
import { SoundToggle } from "@/components/quiz/sound-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { quizSoundEngine } from "@/lib/audio/quiz-sound-engine";
import type { StudentStatePayload } from "@/lib/sessions/server-session";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface StudentPlayClientProps {
  sessionId: string;
  initialState: StudentStatePayload | null;
  initialError?: string | null;
  supabaseConfigured: boolean;
}

const OPTION_ACCENTS = [
  "border-blue-200 hover:border-blue-500 hover:bg-blue-50/50",
  "border-cyan-200 hover:border-cyan-500 hover:bg-cyan-50/50",
  "border-indigo-200 hover:border-indigo-500 hover:bg-indigo-50/50",
  "border-sky-200 hover:border-sky-500 hover:bg-sky-50/50",
  "border-teal-200 hover:border-teal-500 hover:bg-teal-50/50",
  "border-slate-300 hover:border-slate-500 hover:bg-slate-50",
];

export function StudentPlayClient({
  sessionId,
  initialState,
  initialError = null,
  supabaseConfigured,
}: StudentPlayClientProps) {
  const [state, setState] = React.useState<StudentStatePayload | null>(
    initialState
  );
  const [error, setError] = React.useState<string | null>(initialError);
  const [submittingOptionId, setSubmittingOptionId] = React.useState<
    string | null
  >(null);
  const [typedAnswer, setTypedAnswer] = React.useState("");
  const [submittingText, setSubmittingText] = React.useState(false);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [expiredQuestionKey, setExpiredQuestionKey] = React.useState<
    string | null
  >(null);
  const [connectionLost, setConnectionLost] = React.useState(false);
  const [tabWarningCount, setTabWarningCount] = React.useState(0);
  const [showTabWarning, setShowTabWarning] = React.useState(false);

  const currentQuestionId = state?.currentQuestion?.id ?? null;
  const questionPhaseKey = `${currentQuestionId ?? "none"}:${state?.session.question_phase ?? "none"}`;
  const localExpired = expiredQuestionKey === questionPhaseKey;
  const prevPhaseRef = React.useRef<string>(
    `${state?.session.status ?? "none"}:${state?.session.current_question_index ?? -1}:${state?.session.question_phase ?? "none"}`
  );

  // Synchronized BGM & Sound Effects for Students
  React.useEffect(() => {
    if (!state) return;
    if (state.session.status === "waiting") {
      quizSoundEngine.setBgm("waiting");
    } else if (
      state.session.status === "active" &&
      state.session.question_phase === "open" &&
      !localExpired
    ) {
      quizSoundEngine.setBgm("question", state.session.current_question_index);
    } else {
      quizSoundEngine.setBgm("none");
    }
    return () => {
      quizSoundEngine.setBgm("none");
    };
  }, [
    state,
    localExpired,
  ]);

  React.useEffect(() => {
    if (!state) return;
    const nextKey = `${state.session.status}:${state.session.current_question_index}:${state.session.question_phase}`;
    if (nextKey === prevPhaseRef.current) return;
    prevPhaseRef.current = nextKey;

    if (
      state.session.status === "active" &&
      state.session.question_phase === "open"
    ) {
      quizSoundEngine.playQuestionStart();
    } else if (state.session.status === "ended") {
      quizSoundEngine.playVictoryFanfare();
    } else if (state.session.question_phase === "revealed") {
      quizSoundEngine.playRevealResult(state.myAnswer?.is_correct ?? false);
    }
  }, [state]);

  const fetchLatestState = React.useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/state`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          setError(
            data.error ?? "Your session pass expired. Please rejoin with the code."
          );
        }
        return;
      }
      const nextState = (await res.json()) as StudentStatePayload;
      setState(nextState);
      setConnectionLost(false);
      setSubmitError(null);
      setError(null);
    } catch {
      setConnectionLost(true);
    }
  }, [sessionId]);

  // Subscribe to Supabase Realtime Broadcast + safety reconciliation poll
  React.useEffect(() => {
    if (!state) return;
    if (
      state.session.status === "ended" ||
      state.session.status === "expired"
    ) {
      return;
    }

    let channelCleanup: (() => void) | undefined;
    if (supabaseConfigured) {
      try {
        const supabase = createSupabaseBrowserClient();
        const channel = supabase
          .channel(`zev-session:${sessionId}`)
          .on("broadcast", { event: "session_updated" }, () => {
            void fetchLatestState();
          })
          .on("broadcast", { event: "participant_joined" }, () => {
            void fetchLatestState();
          })
          .subscribe();

        channelCleanup = () => {
          void supabase.removeChannel(channel);
        };
      } catch {
        // Fallback poll still keeps student synchronized
      }
    }

    const poll = window.setInterval(() => {
      void fetchLatestState();
    }, 4000);

    const onOnline = () => {
      void fetchLatestState();
    };
    window.addEventListener("online", onOnline);

    return () => {
      channelCleanup?.();
      window.clearInterval(poll);
      window.removeEventListener("online", onOnline);
    };
  }, [
    sessionId,
    state?.session.status,
    supabaseConfigured,
    fetchLatestState,
    state,
  ]);

  // Optional Teacher-Controlled Anti-Cheat Page Visibility Monitoring
  React.useEffect(() => {
    if (
      !state?.session.anti_cheat_enabled ||
      state.session.status !== "active"
    ) {
      return;
    }

    let wasHidden = document.hidden;

    const sendEvent = (eventType: "tab_hidden" | "tab_visible") => {
      const payload = JSON.stringify({
        eventType,
        questionId: currentQuestionId,
      });

      if (navigator.sendBeacon) {
        const blob = new Blob([payload], { type: "application/json" });
        navigator.sendBeacon(`/api/sessions/${sessionId}/monitoring`, blob);
      } else {
        void fetch(`/api/sessions/${sessionId}/monitoring`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden && !wasHidden) {
        wasHidden = true;
        setTabWarningCount((c) => c + 1);
        setShowTabWarning(true);
        sendEvent("tab_hidden");
      } else if (!document.hidden && wasHidden) {
        wasHidden = false;
        setShowTabWarning(true);
        sendEvent("tab_visible");
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [
    sessionId,
    state?.session.anti_cheat_enabled,
    state?.session.status,
    currentQuestionId,
  ]);

  async function submitAnswer(optionId: string) {
    if (!state?.currentQuestion || state.myAnswer || submittingOptionId) return;

    setSubmittingOptionId(optionId);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: state.currentQuestion.id,
          optionId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Could not record your answer.");
        await fetchLatestState();
        return;
      }

      quizSoundEngine.playSubmitPop();
      setState((prev) =>
        prev && prev.currentQuestion
          ? {
              ...prev,
              myAnswer: {
                question_id: prev.currentQuestion.id,
                selected_option_id: optionId,
                text_answer: null,
              },
            }
          : prev
      );
    } catch {
      setSubmitError("Network issue while sending answer. Reconnecting...");
      setConnectionLost(true);
    } finally {
      setSubmittingOptionId(null);
    }
  }

  async function submitTextAnswer(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = typedAnswer.trim();
    if (
      !state?.currentQuestion ||
      state.myAnswer ||
      submittingText ||
      !cleaned
    ) {
      return;
    }

    setSubmittingText(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: state.currentQuestion.id,
          textAnswer: cleaned,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Could not record your answer.");
        await fetchLatestState();
        return;
      }

      quizSoundEngine.playSubmitPop();
      setState((prev) =>
        prev && prev.currentQuestion
          ? {
              ...prev,
              myAnswer: {
                question_id: prev.currentQuestion.id,
                selected_option_id: null,
                text_answer: cleaned,
              },
            }
          : prev
      );
      setTypedAnswer("");
    } catch {
      setSubmitError("Network issue while sending answer. Reconnecting...");
      setConnectionLost(true);
    } finally {
      setSubmittingText(false);
    }
  }

  if (error || !state) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="p-8 space-y-4">
            <ZevLogo href="/" className="mx-auto" />
            <h1 className="text-xl font-extrabold text-slate-950">
              Unable to Enter Session
            </h1>
            <p className="text-sm text-slate-600">
              {error ?? "Please join again using your teacher's session code."}
            </p>
            <Link href="/join" className="inline-block w-full">
              <Button size="lg" className="w-full">
                Go to Join Page
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { session, participant, currentQuestion, myAnswer, leaderboard } = state;
  const isRevealed = session.question_phase === "revealed";
  const isEnded = session.status === "ended";
  const isExpired = session.status === "expired";
  const isWaiting = session.status === "waiting";
  const isQuestionOpen =
    session.status === "active" &&
    session.question_phase === "open" &&
    !localExpired;

  const myRankEntry = leaderboard?.find(
    (entry) => entry.participant_id === participant.id
  );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50/70 text-slate-950">
      {/* Compact Student Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <ZevLogo href="/" size="sm" />
          <div className="flex items-center gap-2">
            <SoundToggle playingBgm={isWaiting || isQuestionOpen} />
            <Badge variant="neutral" className="font-mono">
              {session.join_code}
            </Badge>
            <Badge variant="default" className="max-w-[120px] truncate">
              {participant.display_name}
            </Badge>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-8 space-y-5">
        {connectionLost ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
            <span className="flex items-center gap-2">
              <WifiOff className="h-4 w-4" />
              Reconnecting to live session...
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void fetchLatestState()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        {session.anti_cheat_enabled && showTabWarning && !isEnded ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">
                  Quiz Tab Focus Change Noted ({tabWarningCount})
                </p>
                <p className="mt-0.5 text-amber-900">
                  Please stay on this quiz page during live questions. Tab
                  visibility events are logged for your teacher (no automatic
                  score deductions are applied).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowTabWarning(false)}
              className="text-xs font-bold text-amber-800 underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* 1. Waiting Room */}
        {isWaiting ? (
          <Card className="animate-zev-in text-center">
            <CardContent className="p-8 sm:p-12 space-y-6">
              <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                <Radio className="h-8 w-8 animate-pulse" />
              </div>
              <div className="space-y-2">
                <Badge variant="cyan">Waiting Room</Badge>
                <h1 className="text-2xl font-extrabold text-slate-950 sm:text-3xl">
                  {session.quiz_title}
                </h1>
                <p className="text-sm text-slate-600">
                  You&apos;re in as{" "}
                  <strong className="text-slate-950">
                    {participant.display_name}
                  </strong>
                  ! Waiting for your teacher to start the quiz...
                </p>
              </div>

              <div className="mx-auto flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700">
                <Users className="h-4 w-4 text-blue-600" />
                <span>
                  {state.participantCount}{" "}
                  {state.participantCount === 1 ? "student" : "students"} joined
                </span>
              </div>

              {session.anti_cheat_enabled ? (
                <p className="mx-auto flex max-w-md items-center justify-center gap-1.5 text-xs text-slate-500">
                  <Eye className="h-3.5 w-3.5 text-blue-600" />
                  Tab-visibility monitoring is active for this session.
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* 2. Expired Session */}
        {isExpired ? (
          <Card className="text-center">
            <CardContent className="p-10 space-y-4">
              <Clock className="mx-auto h-10 w-10 text-slate-400" />
              <h1 className="text-xl font-extrabold text-slate-950">
                Session Expired
              </h1>
              <p className="text-sm text-slate-600">
                This live quiz session has expired.
              </p>
              <Link href="/join" className="inline-block">
                <Button>Join Another Session</Button>
              </Link>
            </CardContent>
          </Card>
        ) : null}

        {/* 3. Final Results Screen */}
        {isEnded ? (
          <div className="space-y-6 animate-zev-in">
            <Card className="border-blue-200 bg-gradient-to-br from-blue-50/70 via-white to-cyan-50/50">
              <CardContent className="p-6 sm:p-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <Badge variant="default">
                    <Trophy className="h-3.5 w-3.5" />
                    Quiz Completed
                  </Badge>
                  <h1 className="text-2xl font-extrabold text-slate-950">
                    {session.quiz_title}
                  </h1>
                  <p className="text-sm text-slate-600">
                    Final standings for{" "}
                    <strong className="text-slate-950">
                      {participant.display_name}
                    </strong>
                  </p>
                </div>

                {myRankEntry ? (
                  <div className="flex items-center gap-4 rounded-2xl border border-blue-200 bg-white px-5 py-3.5 shadow-sm">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Your Rank
                      </p>
                      <p className="font-mono text-2xl font-extrabold text-blue-600">
                        #{myRankEntry.rank}
                      </p>
                    </div>
                    <div className="h-9 w-px bg-slate-200" />
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Total Score
                      </p>
                      <p className="font-mono text-2xl font-extrabold text-slate-950">
                        {myRankEntry.total_score.toLocaleString()}
                      </p>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>Final Leaderboard</CardTitle>
                <Link href={`/play/${sessionId}/results`}>
                  <Button variant="outline" size="sm">
                    Shareable View
                  </Button>
                </Link>
              </CardHeader>
              <CardContent>
                <LeaderboardView
                  entries={leaderboard ?? []}
                  highlightParticipantId={participant.id}
                />
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* 4. Active Question / Waiting for Next / Revealed */}
        {session.status === "active" && currentQuestion ? (
          <div className="space-y-5 animate-zev-in">
            <Card>
              <CardContent className="p-5 sm:p-7 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="default">
                    Question {session.current_question_index + 1} of{" "}
                    {session.total_questions}
                  </Badge>
                  <Badge
                    variant={
                      isRevealed
                        ? "cyan"
                        : isQuestionOpen
                          ? "success"
                          : "neutral"
                    }
                  >
                    {isRevealed
                      ? "Answer Revealed"
                      : isQuestionOpen
                        ? "Live"
                        : "Closed"}
                  </Badge>
                </div>

                <CountdownTimer
                  serverNow={state.serverNow}
                  questionStartedAt={session.question_started_at}
                  questionDeadlineAt={session.question_deadline_at}
                  isOpen={isQuestionOpen}
                  onExpire={() => setExpiredQuestionKey(questionPhaseKey)}
                  onTickSecond={(sec) => {
                    if (sec <= 5) quizSoundEngine.playCountdownTick();
                  }}
                />

                <h2 className="text-xl font-extrabold leading-snug text-slate-950 sm:text-2xl">
                  {currentQuestion.prompt}
                </h2>

                {currentQuestion.image_url ? (
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-3 flex justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={currentQuestion.image_url}
                      alt="Question reference diagram"
                      className="max-h-72 w-auto rounded-xl object-contain"
                    />
                  </div>
                ) : null}

                {submitError ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
                    {submitError}
                  </div>
                ) : null}

                {/* Submission confirmation / status banner */}
                {myAnswer && !isRevealed ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                    <div>
                      <p className="text-sm font-extrabold">
                        Answer Submitted!
                      </p>
                      <p className="text-xs text-emerald-800">
                        Your choice is locked in. Waiting for your teacher to
                        reveal or move to the next question.
                      </p>
                    </div>
                  </div>
                ) : !isQuestionOpen && !isRevealed ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-100 p-4 text-slate-800">
                    <Hourglass className="h-6 w-6 shrink-0 text-slate-500" />
                    <div>
                      <p className="text-sm font-extrabold">
                        Submissions Closed
                      </p>
                      <p className="text-xs text-slate-600">
                        Waiting for your teacher to reveal the answer or advance.
                      </p>
                    </div>
                  </div>
                ) : null}

                {isRevealed ? (
                  <div
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-2xl border p-4",
                      myAnswer?.is_correct
                        ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                        : "border-slate-200 bg-slate-50 text-slate-900"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      {myAnswer?.is_correct ? (
                        <CheckCircle2 className="h-6 w-6 text-emerald-600" />
                      ) : (
                        <XCircle className="h-6 w-6 text-red-500" />
                      )}
                      <div>
                        <p className="text-sm font-extrabold">
                          {myAnswer
                            ? myAnswer.is_correct
                              ? (myAnswer.score_awarded ?? 0) >= 800
                                ? "⚡ Lightning Fast & Correct!"
                                : "🎯 Correct!"
                              : "Incorrect"
                            : "No answer submitted"}
                        </p>
                        <p className="text-xs text-slate-600">
                          Waiting for your teacher to start the next question.
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-lg font-extrabold text-blue-700">
                      +{myAnswer?.score_awarded ?? 0}
                    </span>
                  </div>
                ) : null}

                {/* Answer Area: Choice Options vs Typed Answer */}
                {currentQuestion.question_type === "fill_blank" ||
                currentQuestion.question_type === "short_answer" ? (
                  <div className="space-y-4">
                    {myAnswer ? (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                          Your Submitted Answer
                        </p>
                        <p className="text-base font-bold text-slate-950">
                          {myAnswer.text_answer}
                        </p>
                      </div>
                    ) : isQuestionOpen ? (
                      <form onSubmit={submitTextAnswer} className="space-y-3">
                        <Input
                          value={typedAnswer}
                          onChange={(e) => setTypedAnswer(e.target.value)}
                          placeholder={
                            currentQuestion.question_type === "fill_blank"
                              ? "Type the missing word or phrase..."
                              : "Type your short answer..."
                          }
                          maxLength={300}
                          className="h-14 text-base font-semibold"
                          disabled={submittingText}
                          autoFocus
                          required
                        />
                        <Button
                          type="submit"
                          size="xl"
                          className="w-full"
                          disabled={submittingText || !typedAnswer.trim()}
                        >
                          {submittingText ? "Submitting..." : "Submit Answer"}
                        </Button>
                      </form>
                    ) : null}

                    {isRevealed &&
                    state.acceptedAnswers &&
                    state.acceptedAnswers.length > 0 ? (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                          Accepted Correct Answer
                          {state.acceptedAnswers.length > 1 ? "s" : ""}
                        </p>
                        <p className="text-base font-extrabold text-emerald-950">
                          {state.acceptedAnswers.join(" • ")}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {currentQuestion.options.map((opt, idx) => {
                      const isSelected =
                        myAnswer?.selected_option_id === opt.id;
                      const isCorrectOption =
                        isRevealed && state.correctOptionId === opt.id;
                      const isWrongSelected =
                        isRevealed && isSelected && !isCorrectOption;
                      const canClick =
                        isQuestionOpen && !myAnswer && !submittingOptionId;

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canClick}
                          onClick={() => void submitAnswer(opt.id)}
                          className={cn(
                            "group flex min-h-[72px] w-full items-center gap-3.5 rounded-2xl border-2 p-4 text-left transition-all",
                            canClick
                              ? "cursor-pointer active:scale-[0.99]"
                              : "cursor-default",
                            isCorrectOption
                              ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200"
                              : isWrongSelected
                                ? "border-red-400 bg-red-50"
                                : isSelected
                                  ? "border-blue-600 bg-blue-50 ring-2 ring-blue-200"
                                  : canClick
                                    ? OPTION_ACCENTS[
                                        idx % OPTION_ACCENTS.length
                                      ]
                                    : "border-slate-200 bg-slate-50/70 opacity-75"
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-extrabold",
                              isCorrectOption
                                ? "bg-emerald-600 text-white"
                                : isWrongSelected
                                  ? "bg-red-600 text-white"
                                  : isSelected
                                    ? "bg-blue-600 text-white"
                                    : "bg-slate-100 text-slate-700 group-hover:bg-blue-600 group-hover:text-white"
                            )}
                          >
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <span className="flex-1 text-base font-bold text-slate-900">
                            {opt.option_text}
                          </span>
                          {submittingOptionId === opt.id ? (
                            <span className="text-xs font-bold text-blue-600">
                              Sending...
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Live Leaderboard when question is revealed */}
            {isRevealed && leaderboard ? (
              <Card className="animate-zev-in">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-blue-600" />
                    Current Standings
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <LeaderboardView
                    entries={leaderboard}
                    highlightParticipantId={participant.id}
                    compact
                  />
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}
      </main>
    </div>
  );
}
