import type { SupabaseClient } from "@supabase/supabase-js";
import { getAppBaseUrl } from "@/lib/env";
import { computeLeaderboard } from "@/lib/scoring";
import { generateJoinQrDataUrl } from "@/lib/security/join-code";
import type {
  LeaderboardEntry,
  MonitoringEvent,
  QuestionPhase,
  QuestionType,
  QuizSession,
  SessionStatus,
} from "@/types/database";

export interface StudentQuestionView {
  id: string;
  order_index: number;
  question_type: QuestionType;
  prompt: string;
  time_limit_seconds: number;
  image_url: string | null;
  options: Array<{
    id: string;
    order_index: number;
    option_text: string;
    is_correct?: boolean;
  }>;
}

export interface StudentStatePayload {
  serverNow: string;
  session: {
    id: string;
    join_code: string;
    quiz_title: string;
    status: SessionStatus;
    question_phase: QuestionPhase;
    current_question_index: number;
    total_questions: number;
    question_started_at: string | null;
    question_deadline_at: string | null;
    anti_cheat_enabled: boolean;
  };
  participant: {
    id: string;
    display_name: string;
  };
  participantCount: number;
  currentQuestion: StudentQuestionView | null;
  myAnswer: {
    question_id: string;
    selected_option_id: string | null;
    text_answer: string | null;
    is_correct?: boolean;
    score_awarded?: number;
  } | null;
  correctOptionId: string | null;
  acceptedAnswers: string[] | null;
  leaderboard: LeaderboardEntry[] | null;
}

export interface TeacherSessionSnapshot {
  serverNow: string;
  session: QuizSession & { quiz_title: string };
  joinUrl: string;
  qrDataUrl: string;
  questions: Array<{
    id: string;
    order_index: number;
    question_type: QuestionType;
    prompt: string;
    time_limit_seconds: number;
    accepted_answers: string[];
    case_sensitive: boolean;
    image_url: string | null;
    options: Array<{
      id: string;
      order_index: number;
      option_text: string;
      is_correct: boolean;
    }>;
  }>;
  participants: Array<{
    id: string;
    display_name: string;
    is_connected: boolean;
    joined_at: string;
    answered_current: boolean;
    tab_hidden_count: number;
  }>;
  currentAnswerStats: {
    totalAnswered: number;
    totalParticipants: number;
    optionCounts: Record<string, number>;
    correctCount: number;
    textResponses: Array<{
      participant_id: string;
      display_name: string;
      text_answer: string;
      is_correct: boolean;
    }>;
  };
  leaderboard: LeaderboardEntry[];
  monitoringEvents: Array<
    MonitoringEvent & {
      display_name: string;
    }
  >;
}

/**
 * Recomputes leaderboard and persists `session_results` atomically on the server.
 */
export async function syncSessionResults(
  admin: SupabaseClient,
  sessionId: string,
  totalQuestionsCount: number
): Promise<LeaderboardEntry[]> {
  const [{ data: participants }, { data: answers }] = await Promise.all([
    admin
      .from("participants")
      .select("id, display_name")
      .eq("session_id", sessionId),
    admin
      .from("answers")
      .select("participant_id, is_correct, score_awarded, response_time_ms")
      .eq("session_id", sessionId),
  ]);

  const leaderboard = computeLeaderboard(
    participants ?? [],
    answers ?? [],
    totalQuestionsCount
  );

  if (leaderboard.length > 0) {
    const rows = leaderboard.map((entry) => ({
      session_id: sessionId,
      participant_id: entry.participant_id,
      total_score: entry.total_score,
      correct_count: entry.correct_count,
      incorrect_count: entry.incorrect_count,
      unanswered_count: entry.unanswered_count,
      total_response_time_ms: entry.total_response_time_ms,
      final_rank: entry.rank,
    }));

    await admin
      .from("session_results")
      .upsert(rows, { onConflict: "session_id,participant_id" });
  }

  return leaderboard;
}

/**
 * Closes an open question automatically on the server if its deadline has passed,
 * without ever advancing to the next question.
 */
export async function reconcileSessionClock(
  admin: SupabaseClient,
  session: QuizSession
): Promise<QuizSession> {
  const nowMs = Date.now();

  if (
    (session.status === "waiting" || session.status === "active") &&
    new Date(session.expires_at).getTime() <= nowMs
  ) {
    const { data: updated } = await admin
      .from("quiz_sessions")
      .update({ status: "expired", ended_at: new Date(nowMs).toISOString() })
      .eq("id", session.id)
      .select("*")
      .single();
    if (updated) return updated as QuizSession;
  }

  if (
    session.status === "active" &&
    session.question_phase === "open" &&
    session.question_deadline_at &&
    new Date(session.question_deadline_at).getTime() <= nowMs
  ) {
    const { data: updated } = await admin
      .from("quiz_sessions")
      .update({ question_phase: "closed" })
      .eq("id", session.id)
      .eq("question_phase", "open")
      .select("*")
      .single();
    if (updated) return updated as QuizSession;
  }

  return session;
}

/**
 * Builds the sanitized student-facing session state.
 * Never reveals correct answers while a question is open or closed.
 */
export async function buildStudentStatePayload(
  admin: SupabaseClient,
  sessionId: string,
  participantId: string,
  participantName: string
): Promise<StudentStatePayload | null> {
  const { data: rawSession } = await admin
    .from("quiz_sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle();

  if (!rawSession) return null;

  const session = await reconcileSessionClock(admin, rawSession as QuizSession);

  const [{ data: quiz }, { data: questions }, { count: participantCount }] =
    await Promise.all([
      admin
        .from("quizzes")
        .select("id, title")
        .eq("id", session.quiz_id)
        .single(),
      admin
        .from("questions")
        .select(
          `
          id,
          order_index,
          question_type,
          prompt,
          time_limit_seconds,
          accepted_answers,
          image_url,
          question_options (
            id,
            order_index,
            option_text,
            is_correct
          )
        `
        )
        .eq("quiz_id", session.quiz_id)
        .order("order_index", { ascending: true }),
      admin
        .from("participants")
        .select("id", { count: "exact", head: true })
        .eq("session_id", sessionId),
    ]);

  const orderedQuestions = (questions ?? []).map((q) => ({
    ...q,
    question_options: [...(q.question_options ?? [])].sort(
      (a, b) => a.order_index - b.order_index
    ),
  }));

  const canRevealAnswers =
    session.question_phase === "revealed" || session.status === "ended";

  const activeQ = session.current_question_id
    ? orderedQuestions.find((q) => q.id === session.current_question_id) ?? null
    : null;

  let myAnswer: StudentStatePayload["myAnswer"] = null;
  if (activeQ) {
    const { data: ans } = await admin
      .from("answers")
      .select(
        "question_id, selected_option_id, text_answer, is_correct, score_awarded"
      )
      .eq("session_id", sessionId)
      .eq("question_id", activeQ.id)
      .eq("participant_id", participantId)
      .maybeSingle();

    if (ans) {
      myAnswer = canRevealAnswers
        ? {
            question_id: ans.question_id,
            selected_option_id: ans.selected_option_id ?? null,
            text_answer: ans.text_answer ?? null,
            is_correct: ans.is_correct,
            score_awarded: ans.score_awarded,
          }
        : {
            question_id: ans.question_id,
            selected_option_id: ans.selected_option_id ?? null,
            text_answer: ans.text_answer ?? null,
          };
    }
  }

  let leaderboard: LeaderboardEntry[] | null = null;
  if (canRevealAnswers) {
    leaderboard = await syncSessionResults(
      admin,
      sessionId,
      orderedQuestions.length
    );
  }

  const correctOptionId =
    canRevealAnswers && activeQ
      ? activeQ.question_options.find((o) => o.is_correct)?.id ?? null
      : null;

  const acceptedAnswers =
    canRevealAnswers && activeQ && Array.isArray(activeQ.accepted_answers)
      ? activeQ.accepted_answers
      : null;

  const currentQuestion: StudentQuestionView | null = activeQ
    ? {
        id: activeQ.id,
        order_index: activeQ.order_index,
        question_type: (activeQ.question_type ?? "mcq") as QuestionType,
        prompt: activeQ.prompt,
        time_limit_seconds: activeQ.time_limit_seconds,
        image_url: activeQ.image_url ?? null,
        options: activeQ.question_options.map((o) => ({
          id: o.id,
          order_index: o.order_index,
          option_text: o.option_text,
          ...(canRevealAnswers ? { is_correct: o.is_correct } : {}),
        })),
      }
    : null;

  return {
    serverNow: new Date().toISOString(),
    session: {
      id: session.id,
      join_code: session.join_code,
      quiz_title: quiz?.title ?? "Zev++ Live Quiz",
      status: session.status,
      question_phase: session.question_phase,
      current_question_index: session.current_question_index,
      total_questions: orderedQuestions.length,
      question_started_at: session.question_started_at,
      question_deadline_at: session.question_deadline_at,
      anti_cheat_enabled: session.anti_cheat_enabled,
    },
    participant: {
      id: participantId,
      display_name: participantName,
    },
    participantCount: participantCount ?? 0,
    currentQuestion,
    myAnswer,
    correctOptionId,
    acceptedAnswers,
    leaderboard,
  };
}

/**
 * Builds the full teacher live-control snapshot for a session owned by `teacherId`.
 */
export async function buildTeacherSessionSnapshot(
  admin: SupabaseClient,
  sessionId: string,
  teacherId: string,
  requestOrigin?: string
): Promise<TeacherSessionSnapshot | null> {
  const { data: rawSession } = await admin
    .from("quiz_sessions")
    .select("*")
    .eq("id", sessionId)
    .eq("teacher_id", teacherId)
    .maybeSingle();

  if (!rawSession) return null;

  const session = await reconcileSessionClock(admin, rawSession as QuizSession);

  const [
    { data: quiz },
    { data: questions },
    { data: participants },
    { data: answers },
    { data: monitoringRows },
  ] = await Promise.all([
    admin.from("quizzes").select("id, title").eq("id", session.quiz_id).single(),
    admin
      .from("questions")
      .select(
        `
        id,
        order_index,
        question_type,
        prompt,
        time_limit_seconds,
        accepted_answers,
        case_sensitive,
        image_url,
        question_options (
          id,
          order_index,
          option_text,
          is_correct
        )
      `
      )
      .eq("quiz_id", session.quiz_id)
      .order("order_index", { ascending: true }),
    admin
      .from("participants")
      .select("id, display_name, is_connected, joined_at")
      .eq("session_id", sessionId)
      .order("joined_at", { ascending: true }),
    admin
      .from("answers")
      .select(
        "participant_id, question_id, selected_option_id, text_answer, is_correct, score_awarded, response_time_ms"
      )
      .eq("session_id", sessionId),
    admin
      .from("monitoring_events")
      .select("id, session_id, participant_id, question_id, event_type, occurred_at, created_at")
      .eq("session_id", sessionId)
      .order("occurred_at", { ascending: false })
      .limit(50),
  ]);

  const orderedQuestions = (questions ?? []).map((q) => ({
    id: q.id,
    order_index: q.order_index,
    question_type: (q.question_type ?? "mcq") as QuestionType,
    prompt: q.prompt,
    time_limit_seconds: q.time_limit_seconds,
    accepted_answers: Array.isArray(q.accepted_answers) ? q.accepted_answers : [],
    case_sensitive: Boolean(q.case_sensitive),
    image_url: q.image_url ?? null,
    options: [...(q.question_options ?? [])].sort(
      (a, b) => a.order_index - b.order_index
    ),
  }));

  const participantList = participants ?? [];
  const answerList = answers ?? [];
  const monitoringList = monitoringRows ?? [];

  const hiddenCounts = new Map<string, number>();
  const nameByParticipant = new Map<string, string>();
  for (const p of participantList) {
    nameByParticipant.set(p.id, p.display_name);
  }
  for (const m of monitoringList) {
    if (m.event_type === "tab_hidden") {
      hiddenCounts.set(
        m.participant_id,
        (hiddenCounts.get(m.participant_id) ?? 0) + 1
      );
    }
  }

  const currentQuestionAnswers = session.current_question_id
    ? answerList.filter((a) => a.question_id === session.current_question_id)
    : [];

  const answeredSet = new Set(currentQuestionAnswers.map((a) => a.participant_id));
  const optionCounts: Record<string, number> = {};
  let correctCount = 0;
  const textResponses: TeacherSessionSnapshot["currentAnswerStats"]["textResponses"] = [];
  for (const a of currentQuestionAnswers) {
    if (a.is_correct) correctCount += 1;
    if (a.selected_option_id) {
      optionCounts[a.selected_option_id] =
        (optionCounts[a.selected_option_id] ?? 0) + 1;
    }
    if (typeof a.text_answer === "string" && a.text_answer.trim()) {
      textResponses.push({
        participant_id: a.participant_id,
        display_name: nameByParticipant.get(a.participant_id) ?? "Student",
        text_answer: a.text_answer,
        is_correct: a.is_correct,
      });
    }
  }

  const leaderboard = computeLeaderboard(
    participantList,
    answerList,
    orderedQuestions.length
  );

  const baseUrl = getAppBaseUrl(requestOrigin);
  const joinUrl = `${baseUrl}/join?code=${encodeURIComponent(session.join_code)}`;
  const qrDataUrl = await generateJoinQrDataUrl(joinUrl);

  return {
    serverNow: new Date().toISOString(),
    session: {
      ...session,
      quiz_title: quiz?.title ?? "Untitled Quiz",
    },
    joinUrl,
    qrDataUrl,
    questions: orderedQuestions,
    participants: participantList.map((p) => ({
      id: p.id,
      display_name: p.display_name,
      is_connected: p.is_connected,
      joined_at: p.joined_at,
      answered_current: answeredSet.has(p.id),
      tab_hidden_count: hiddenCounts.get(p.id) ?? 0,
    })),
    currentAnswerStats: {
      totalAnswered: currentQuestionAnswers.length,
      totalParticipants: participantList.length,
      optionCounts,
      correctCount,
      textResponses,
    },
    leaderboard,
    monitoringEvents: monitoringList.map((m) => ({
      ...m,
      event_type: m.event_type as MonitoringEvent["event_type"],
      display_name: nameByParticipant.get(m.participant_id) ?? "Student",
    })),
  };
}
