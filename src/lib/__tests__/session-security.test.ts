import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeLeaderboard } from "@/lib/scoring";
import {
  buildStudentStatePayload,
  reconcileSessionClock,
} from "@/lib/sessions/server-session";
import type { QuizSession } from "@/types/database";

function walkFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      files.push(full);
    }
  }
  return files;
}

/**
 * Lightweight mock of Supabase query builder for unit-testing server session logic.
 */
function createMockAdminClient(fixtures: {
  session: QuizSession;
  questions: Array<{
    id: string;
    order_index: number;
    question_type?: string;
    prompt: string;
    time_limit_seconds: number;
    accepted_answers?: string[];
    image_url?: string | null;
    question_options: Array<{
      id: string;
      order_index: number;
      option_text: string;
      is_correct: boolean;
    }>;
  }>;
  participants: Array<{ id: string; display_name: string }>;
  answers: Array<{
    participant_id: string;
    question_id: string;
    selected_option_id: string | null;
    text_answer?: string | null;
    is_correct: boolean;
    score_awarded: number;
    response_time_ms: number;
  }>;
}) {
  let currentSession = { ...fixtures.session };

  const client = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let isUpdate = false;
      let updatePatch: Record<string, unknown> = {};

      const chain = {
        select(_cols?: string, opts?: { count?: string; head?: boolean }) {
          if (opts?.head && table === "participants") {
            return {
              eq: () =>
                Promise.resolve({ count: fixtures.participants.length }),
            };
          }
          return chain;
        },
        update(patch: Record<string, unknown>) {
          isUpdate = true;
          updatePatch = patch;
          return chain;
        },
        upsert() {
          return Promise.resolve({ error: null });
        },
        eq(col: string, val: unknown) {
          filters[col] = val;
          return chain;
        },
        order() {
          return Promise.resolve({ data: fixtures.questions });
        },
        maybeSingle() {
          if (table === "quiz_sessions") {
            return Promise.resolve({ data: { ...currentSession } });
          }
          if (table === "answers") {
            const found = fixtures.answers.find(
              (a) =>
                a.question_id === filters.question_id &&
                a.participant_id === filters.participant_id
            );
            return Promise.resolve({ data: found ?? null });
          }
          return Promise.resolve({ data: null });
        },
        single() {
          if (table === "quiz_sessions" && isUpdate) {
            currentSession = { ...currentSession, ...updatePatch };
            return Promise.resolve({ data: { ...currentSession } });
          }
          if (table === "quizzes") {
            return Promise.resolve({
              data: { id: currentSession.quiz_id, title: "Zev++ Systems Quiz" },
            });
          }
          return Promise.resolve({ data: null });
        },
        then(
          resolve: (val: unknown) => void,
          reject?: (err: unknown) => void
        ) {
          if (table === "participants") {
            return Promise.resolve({ data: fixtures.participants }).then(
              resolve,
              reject
            );
          }
          if (table === "answers") {
            return Promise.resolve({ data: fixtures.answers }).then(
              resolve,
              reject
            );
          }
          return Promise.resolve({ data: null }).then(resolve, reject);
        },
      };

      return chain;
    },
  };

  return client as unknown as SupabaseClient;
}

describe("Static Security & Environment Hygiene", () => {
  it("never references server-only secrets or admin client inside 'use client' modules", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const files = walkFiles(srcDir);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const firstLine = content.trimStart().split(/\r?\n/)[0] ?? "";
      if (firstLine.includes('"use client"') || firstLine.includes("'use client'")) {
        assert.equal(
          content.includes("process.env.SUPABASE_SERVICE_ROLE_KEY"),
          false,
          `Client file ${file} must not access SUPABASE_SERVICE_ROLE_KEY`
        );
        assert.equal(
          content.includes("process.env.GUEST_SESSION_SECRET"),
          false,
          `Client file ${file} must not access GUEST_SESSION_SECRET`
        );
        assert.equal(
          content.includes("supabase/admin"),
          false,
          `Client file ${file} must not import supabase/admin`
        );
      }
    }
  });

  it("keeps .env.example free of secrets and NEXT_PUBLIC_ service-role leaks", () => {
    const envExample = fs.readFileSync(
      path.resolve(process.cwd(), ".env.example"),
      "utf8"
    );
    assert.ok(envExample.includes("NEXT_PUBLIC_SUPABASE_URL="));
    assert.ok(envExample.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY="));
    assert.ok(envExample.includes("SUPABASE_SERVICE_ROLE_KEY="));
    assert.doesNotMatch(envExample, /NEXT_PUBLIC_.*SERVICE_ROLE/);
  });
});

describe("Server Session Clock, Answer Secrecy & Simultaneous Play", () => {
  const baseSession: QuizSession = {
    id: "sess-1",
    quiz_id: "quiz-1",
    teacher_id: "teacher-1",
    join_code: "ZEV42A",
    status: "active",
    current_question_id: "q-1",
    current_question_index: 0,
    question_phase: "open",
    question_started_at: new Date(Date.now() - 60_000).toISOString(),
    question_deadline_at: new Date(Date.now() - 10_000).toISOString(),
    anti_cheat_enabled: false,
    started_at: new Date(Date.now() - 60_000).toISOString(),
    ended_at: null,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  it("closes expired question without auto-advancing to next question", async () => {
    const admin = createMockAdminClient({
      session: baseSession,
      questions: [],
      participants: [],
      answers: [],
    });

    const reconciled = await reconcileSessionClock(admin, baseSession);
    assert.equal(reconciled.question_phase, "closed");
    assert.equal(reconciled.current_question_index, 0);
    assert.equal(reconciled.status, "active");
  });

  it("hides correct answers during open/closed phases and reveals them only on revealed/ended", async () => {
    const openSession: QuizSession = {
      ...baseSession,
      question_started_at: new Date(Date.now() - 2_000).toISOString(),
      question_deadline_at: new Date(Date.now() + 28_000).toISOString(),
      question_phase: "open",
    };

    const fixtures = {
      session: openSession,
      questions: [
        {
          id: "q-1",
          order_index: 0,
          question_type: "mcq",
          prompt: "Which keyword defines a constant in TypeScript?",
          time_limit_seconds: 30,
          accepted_answers: ["const"],
          image_url: "https://example.supabase.co/storage/v1/object/public/question-images/diagram.png",
          question_options: [
            { id: "opt-a", order_index: 0, option_text: "var", is_correct: false },
            { id: "opt-b", order_index: 1, option_text: "const", is_correct: true },
          ],
        },
      ],
      participants: [{ id: "p-1", display_name: "Zain" }],
      answers: [
        {
          participant_id: "p-1",
          question_id: "q-1",
          selected_option_id: "opt-b",
          is_correct: true,
          score_awarded: 933,
          response_time_ms: 2000,
        },
      ],
    };

    const openState = await buildStudentStatePayload(
      createMockAdminClient(fixtures),
      "sess-1",
      "p-1",
      "Zain"
    );
    assert.ok(openState);
    assert.equal(openState.correctOptionId, null);
    assert.equal(openState.acceptedAnswers, null);
    assert.equal(openState.leaderboard, null);
    assert.equal(
      openState.currentQuestion?.image_url,
      "https://example.supabase.co/storage/v1/object/public/question-images/diagram.png"
    );
    assert.equal(openState.myAnswer?.is_correct, undefined);
    assert.equal(openState.myAnswer?.score_awarded, undefined);
    for (const opt of openState.currentQuestion?.options ?? []) {
      assert.equal(opt.is_correct, undefined);
    }

    // Now test revealed state
    const revealedState = await buildStudentStatePayload(
      createMockAdminClient({
        ...fixtures,
        session: { ...openSession, question_phase: "revealed" },
      }),
      "sess-1",
      "p-1",
      "Zain"
    );
    assert.ok(revealedState);
    assert.equal(revealedState.correctOptionId, "opt-b");
    assert.deepEqual(revealedState.acceptedAnswers, ["const"]);
    assert.equal(revealedState.myAnswer?.is_correct, true);
    assert.equal(revealedState.myAnswer?.score_awarded, 933);
    assert.ok(Array.isArray(revealedState.leaderboard));
  });

  it("handles 12 simultaneous participants cleanly in leaderboard computation", () => {
    const participants = Array.from({ length: 12 }, (_, i) => ({
      id: `p-${i + 1}`,
      display_name: `Student ${i + 1}`,
    }));
    const answers = participants.map((p, i) => ({
      participant_id: p.id,
      is_correct: i < 10,
      score_awarded: i < 10 ? 1000 - i * 50 : 0,
      response_time_ms: 1000 + i * 250,
    }));

    const board = computeLeaderboard(participants, answers, 2);
    assert.equal(board.length, 12);
    assert.equal(board[0].rank, 1);
    assert.equal(board[0].total_score, 1000);
    assert.equal(board[10].total_score, 0);
    assert.equal(board[11].total_score, 0);
  });
});
