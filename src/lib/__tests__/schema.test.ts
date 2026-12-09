import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const MIGRATION_PATH = path.resolve(
  process.cwd(),
  "supabase/migrations/0001_initial_schema.sql"
);

describe("PostgreSQL schema migration 0001_initial_schema.sql", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");

  const requiredTables = [
    "teacher_profiles",
    "quizzes",
    "questions",
    "question_options",
    "quiz_sessions",
    "participants",
    "answers",
    "session_results",
    "monitoring_events",
  ];

  it("creates all 9 normalized tables", () => {
    for (const table of requiredTables) {
      assert.match(
        sql,
        new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\b`),
        `Missing table ${table}`
      );
    }
  });

  it("enables Row Level Security on all 9 tables", () => {
    for (const table of requiredTables) {
      assert.match(
        sql,
        new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`),
        `RLS not enabled on ${table}`
      );
    }
  });

  it("enforces unique constraints for join_code, participant names, and duplicate answers", () => {
    assert.ok(
      sql.includes("CONSTRAINT uq_quiz_sessions_join_code UNIQUE (join_code)")
    );
    assert.ok(
      sql.includes(
        "CONSTRAINT uq_participants_session_name UNIQUE (session_id, normalized_name)"
      )
    );
    assert.ok(
      sql.includes(
        "CONSTRAINT uq_answers_one_per_question UNIQUE (session_id, question_id, participant_id)"
      )
    );
  });

  it("never grants anon or public policies on sensitive tables", () => {
    assert.doesNotMatch(sql, /CREATE POLICY[\s\S]*?\bTO (anon|public)\b/i);
  });
});
