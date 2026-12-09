-- =============================================================================
-- Zev++ Live Quiz Application — Initial PostgreSQL Schema & RLS Policies
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Helper Trigger Function for updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tables
-- -----------------------------------------------------------------------------

-- 2.1 teacher_profiles
CREATE TABLE IF NOT EXISTS public.teacher_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  organization text NOT NULL DEFAULT 'Zev++',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 quizzes
CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES public.teacher_profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 questions
CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  order_index integer NOT NULL CHECK (order_index >= 0),
  prompt text NOT NULL CHECK (char_length(trim(prompt)) BETWEEN 1 AND 1000),
  time_limit_seconds integer NOT NULL DEFAULT 30 CHECK (time_limit_seconds BETWEEN 5 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_questions_quiz_order UNIQUE (quiz_id, order_index) DEFERRABLE INITIALLY DEFERRED
);

-- 2.4 question_options
CREATE TABLE IF NOT EXISTS public.question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  order_index integer NOT NULL CHECK (order_index >= 0),
  option_text text NOT NULL CHECK (char_length(trim(option_text)) BETWEEN 1 AND 400),
  is_correct boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_options_question_order UNIQUE (question_id, order_index) DEFERRABLE INITIALLY DEFERRED
);

-- 2.5 quiz_sessions
CREATE TABLE IF NOT EXISTS public.quiz_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL REFERENCES public.teacher_profiles(id) ON DELETE CASCADE,
  join_code varchar(10) NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'ended', 'expired')),
  current_question_id uuid NULL REFERENCES public.questions(id) ON DELETE SET NULL,
  current_question_index integer NOT NULL DEFAULT -1 CHECK (current_question_index >= -1),
  question_phase text NOT NULL DEFAULT 'lobby' CHECK (question_phase IN ('lobby', 'open', 'closed', 'revealed')),
  question_started_at timestamptz NULL,
  question_deadline_at timestamptz NULL,
  anti_cheat_enabled boolean NOT NULL DEFAULT false,
  started_at timestamptz NULL,
  ended_at timestamptz NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '12 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_quiz_sessions_join_code UNIQUE (join_code)
);

-- 2.6 participants
CREATE TABLE IF NOT EXISTS public.participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 40),
  normalized_name text NOT NULL CHECK (char_length(trim(normalized_name)) BETWEEN 1 AND 40),
  token_hash text NOT NULL,
  is_connected boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_participants_session_name UNIQUE (session_id, normalized_name),
  CONSTRAINT uq_participants_session_token UNIQUE (session_id, token_hash)
);

-- 2.7 answers
CREATE TABLE IF NOT EXISTS public.answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  selected_option_id uuid NOT NULL REFERENCES public.question_options(id) ON DELETE CASCADE,
  is_correct boolean NOT NULL DEFAULT false,
  score_awarded integer NOT NULL DEFAULT 0 CHECK (score_awarded BETWEEN 0 AND 1000),
  response_time_ms integer NOT NULL DEFAULT 0 CHECK (response_time_ms >= 0),
  answered_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_answers_one_per_question UNIQUE (session_id, question_id, participant_id)
);

-- 2.8 session_results
CREATE TABLE IF NOT EXISTS public.session_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  total_score integer NOT NULL DEFAULT 0 CHECK (total_score >= 0),
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  incorrect_count integer NOT NULL DEFAULT 0 CHECK (incorrect_count >= 0),
  unanswered_count integer NOT NULL DEFAULT 0 CHECK (unanswered_count >= 0),
  total_response_time_ms bigint NOT NULL DEFAULT 0 CHECK (total_response_time_ms >= 0),
  final_rank integer NULL CHECK (final_rank >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_session_results_participant UNIQUE (session_id, participant_id)
);

-- 2.9 monitoring_events
CREATE TABLE IF NOT EXISTS public.monitoring_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  question_id uuid NULL REFERENCES public.questions(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('tab_hidden', 'tab_visible')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_quizzes_teacher_id ON public.quizzes(teacher_id);
CREATE INDEX IF NOT EXISTS idx_questions_quiz_order ON public.questions(quiz_id, order_index);
CREATE INDEX IF NOT EXISTS idx_question_options_question_order ON public.question_options(question_id, order_index);
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_teacher_status ON public.quiz_sessions(teacher_id, status);
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_quiz_id ON public.quiz_sessions(quiz_id);
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_join_code ON public.quiz_sessions(join_code);
CREATE INDEX IF NOT EXISTS idx_participants_session_id ON public.participants(session_id);
CREATE INDEX IF NOT EXISTS idx_answers_session_question ON public.answers(session_id, question_id);
CREATE INDEX IF NOT EXISTS idx_answers_participant ON public.answers(participant_id);
CREATE INDEX IF NOT EXISTS idx_session_results_leaderboard ON public.session_results(session_id, total_score DESC, total_response_time_ms ASC);
CREATE INDEX IF NOT EXISTS idx_monitoring_events_session ON public.monitoring_events(session_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_monitoring_events_participant ON public.monitoring_events(participant_id, occurred_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Triggers for updated_at & Teacher Profile Provisioning
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_teacher_profiles_updated_at ON public.teacher_profiles;
CREATE TRIGGER trg_teacher_profiles_updated_at
  BEFORE UPDATE ON public.teacher_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_quizzes_updated_at ON public.quizzes;
CREATE TRIGGER trg_quizzes_updated_at
  BEFORE UPDATE ON public.quizzes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_questions_updated_at ON public.questions;
CREATE TRIGGER trg_questions_updated_at
  BEFORE UPDATE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_question_options_updated_at ON public.question_options;
CREATE TRIGGER trg_question_options_updated_at
  BEFORE UPDATE ON public.question_options
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_quiz_sessions_updated_at ON public.quiz_sessions;
CREATE TRIGGER trg_quiz_sessions_updated_at
  BEFORE UPDATE ON public.quiz_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_participants_updated_at ON public.participants;
CREATE TRIGGER trg_participants_updated_at
  BEFORE UPDATE ON public.participants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_answers_updated_at ON public.answers;
CREATE TRIGGER trg_answers_updated_at
  BEFORE UPDATE ON public.answers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_session_results_updated_at ON public.session_results;
CREATE TRIGGER trg_session_results_updated_at
  BEFORE UPDATE ON public.session_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically create teacher_profiles row when a teacher signs up in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_teacher_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.teacher_profiles (id, email, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_teacher_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_teacher_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_teacher_user();

-- -----------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- -----------------------------------------------------------------------------
-- Security model:
-- - Authenticated teachers can manage ONLY their own quizzes, questions, options,
--   and sessions, and read participation/answers/results/monitoring for their own sessions.
-- - Anonymous (student/public) clients have NO direct table access via PostgREST;
--   all guest student actions run through trusted Next.js server routes using
--   verified signed guest cookies and the server-only service role key.

ALTER TABLE public.teacher_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monitoring_events ENABLE ROW LEVEL SECURITY;

-- Table-level role grants (paired with RLS above; anon stays revoked)
GRANT USAGE ON SCHEMA public TO authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.teacher_profiles,
  public.quizzes,
  public.questions,
  public.question_options,
  public.quiz_sessions,
  public.participants,
  public.answers,
  public.session_results,
  public.monitoring_events
TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.teacher_profiles,
  public.quizzes,
  public.questions,
  public.question_options,
  public.quiz_sessions
TO authenticated;

GRANT SELECT ON
  public.participants,
  public.answers,
  public.session_results,
  public.monitoring_events
TO authenticated;

REVOKE ALL ON
  public.teacher_profiles,
  public.quizzes,
  public.questions,
  public.question_options,
  public.quiz_sessions,
  public.participants,
  public.answers,
  public.session_results,
  public.monitoring_events
FROM anon;

-- teacher_profiles policies
DROP POLICY IF EXISTS "Teachers read own profile" ON public.teacher_profiles;
CREATE POLICY "Teachers read own profile"
  ON public.teacher_profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS "Teachers insert own profile" ON public.teacher_profiles;
CREATE POLICY "Teachers insert own profile"
  ON public.teacher_profiles FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "Teachers update own profile" ON public.teacher_profiles;
CREATE POLICY "Teachers update own profile"
  ON public.teacher_profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- quizzes policies
DROP POLICY IF EXISTS "Teachers manage own quizzes" ON public.quizzes;
CREATE POLICY "Teachers manage own quizzes"
  ON public.quizzes FOR ALL
  TO authenticated
  USING (teacher_id = auth.uid())
  WITH CHECK (teacher_id = auth.uid());

-- questions policies
DROP POLICY IF EXISTS "Teachers manage own questions" ON public.questions;
CREATE POLICY "Teachers manage own questions"
  ON public.questions FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = questions.quiz_id AND q.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.quizzes q
      WHERE q.id = questions.quiz_id AND q.teacher_id = auth.uid()
    )
  );

-- question_options policies
DROP POLICY IF EXISTS "Teachers manage own question options" ON public.question_options;
CREATE POLICY "Teachers manage own question options"
  ON public.question_options FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.questions qu
      JOIN public.quizzes q ON q.id = qu.quiz_id
      WHERE qu.id = question_options.question_id AND q.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.questions qu
      JOIN public.quizzes q ON q.id = qu.quiz_id
      WHERE qu.id = question_options.question_id AND q.teacher_id = auth.uid()
    )
  );

-- quiz_sessions policies
DROP POLICY IF EXISTS "Teachers manage own sessions" ON public.quiz_sessions;
CREATE POLICY "Teachers manage own sessions"
  ON public.quiz_sessions FOR ALL
  TO authenticated
  USING (teacher_id = auth.uid())
  WITH CHECK (teacher_id = auth.uid());

-- participants policies (teachers read participants of their sessions)
DROP POLICY IF EXISTS "Teachers read own session participants" ON public.participants;
CREATE POLICY "Teachers read own session participants"
  ON public.participants FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sessions s
      WHERE s.id = participants.session_id AND s.teacher_id = auth.uid()
    )
  );

-- answers policies (teachers read answers of their sessions)
DROP POLICY IF EXISTS "Teachers read own session answers" ON public.answers;
CREATE POLICY "Teachers read own session answers"
  ON public.answers FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sessions s
      WHERE s.id = answers.session_id AND s.teacher_id = auth.uid()
    )
  );

-- session_results policies (teachers read results of their sessions)
DROP POLICY IF EXISTS "Teachers read own session results" ON public.session_results;
CREATE POLICY "Teachers read own session results"
  ON public.session_results FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sessions s
      WHERE s.id = session_results.session_id AND s.teacher_id = auth.uid()
    )
  );

-- monitoring_events policies (teachers read monitoring events of their sessions)
DROP POLICY IF EXISTS "Teachers read own session monitoring events" ON public.monitoring_events;
CREATE POLICY "Teachers read own session monitoring events"
  ON public.monitoring_events FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.quiz_sessions s
      WHERE s.id = monitoring_events.session_id AND s.teacher_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 6. Enable Supabase Realtime Publication
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.quiz_sessions;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.participants;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.answers;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.session_results;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.monitoring_events;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END
$$;
