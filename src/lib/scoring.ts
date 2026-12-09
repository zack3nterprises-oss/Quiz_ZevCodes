import type { LeaderboardEntry } from "@/types/database";

export const MAX_QUESTION_SCORE = 1000;

export interface ScoreCalculationInput {
  isCorrect: boolean;
  answeredAt: Date;
  questionStartedAt: Date;
  questionDeadlineAt: Date;
  maxPoints?: number;
}

export interface ScoreCalculationResult {
  scoreAwarded: number;
  responseTimeMs: number;
  withinDeadline: boolean;
}

/**
 * Single reusable server-side scoring module for Zev++ Live Quiz.
 * Formula: Score = 1000 * (remaining time / total question time), clamped [0, 1000].
 * Only correct answers within the authoritative server deadline earn points.
 */
export function calculateQuestionScore(
  input: ScoreCalculationInput
): ScoreCalculationResult {
  const maxPoints = input.maxPoints ?? MAX_QUESTION_SCORE;
  const startedMs = input.questionStartedAt.getTime();
  const deadlineMs = input.questionDeadlineAt.getTime();
  const answeredMs = input.answeredAt.getTime();

  const totalMs = Math.max(1, deadlineMs - startedMs);
  const responseTimeMs = Math.max(0, answeredMs - startedMs);
  const withinDeadline = answeredMs <= deadlineMs;

  if (!input.isCorrect || !withinDeadline) {
    return {
      scoreAwarded: 0,
      responseTimeMs,
      withinDeadline,
    };
  }

  const remainingMs = Math.max(0, deadlineMs - answeredMs);
  const rawScore = maxPoints * (remainingMs / totalMs);
  const clamped = Math.max(0, Math.min(maxPoints, Math.round(rawScore)));

  return {
    scoreAwarded: clamped,
    responseTimeMs,
    withinDeadline: true,
  };
}

export interface ParticipantForRanking {
  id: string;
  display_name: string;
}

export interface AnswerForRanking {
  participant_id: string;
  is_correct: boolean;
  score_awarded: number;
  response_time_ms: number;
}

/**
 * Computes consistent, tie-fair leaderboard rankings.
 * Ordering: highest total_score, then lowest total_response_time_ms, then highest correct_count, then display_name.
 * Participants with identical total_score and total_response_time_ms share the same rank (standard competition ranking: 1, 1, 3).
 */
export function computeLeaderboard(
  participants: ParticipantForRanking[],
  answers: AnswerForRanking[],
  totalQuestionsCount: number
): LeaderboardEntry[] {
  const answersByParticipant = new Map<string, AnswerForRanking[]>();
  for (const ans of answers) {
    const list = answersByParticipant.get(ans.participant_id) ?? [];
    list.push(ans);
    answersByParticipant.set(ans.participant_id, list);
  }

  const unsorted = participants.map((p) => {
    const pAnswers = answersByParticipant.get(p.id) ?? [];
    let totalScore = 0;
    let correctCount = 0;
    let incorrectCount = 0;
    let totalResponseTimeMs = 0;

    for (const a of pAnswers) {
      totalScore += a.score_awarded;
      totalResponseTimeMs += Math.max(0, a.response_time_ms);
      if (a.is_correct) {
        correctCount += 1;
      } else {
        incorrectCount += 1;
      }
    }

    const answeredTotal = correctCount + incorrectCount;
    const unansweredCount = Math.max(0, totalQuestionsCount - answeredTotal);

    return {
      participant_id: p.id,
      display_name: p.display_name,
      total_score: totalScore,
      correct_count: correctCount,
      incorrect_count: incorrectCount,
      unanswered_count: unansweredCount,
      total_response_time_ms: totalResponseTimeMs,
      rank: 1,
    };
  });

  unsorted.sort((a, b) => {
    if (b.total_score !== a.total_score) return b.total_score - a.total_score;
    if (a.total_response_time_ms !== b.total_response_time_ms) {
      return a.total_response_time_ms - b.total_response_time_ms;
    }
    if (b.correct_count !== a.correct_count) {
      return b.correct_count - a.correct_count;
    }
    return a.display_name.localeCompare(b.display_name);
  });

  for (let i = 0; i < unsorted.length; i++) {
    if (i === 0) {
      unsorted[i].rank = 1;
    } else {
      const prev = unsorted[i - 1];
      const curr = unsorted[i];
      const isTie =
        curr.total_score === prev.total_score &&
        curr.total_response_time_ms === prev.total_response_time_ms;
      curr.rank = isTie ? prev.rank : i + 1;
    }
  }

  return unsorted;
}
