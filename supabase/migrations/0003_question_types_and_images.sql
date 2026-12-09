-- =============================================================================
-- Zev++ Live Quiz — Question Types, Reference Images, Storage & Role Grants
-- Run this in Supabase Dashboard -> SQL Editor -> New query
-- =============================================================================

-- 1. Ensure role permissions are granted cleanly on all tables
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

-- 2. Extend questions for MCQ, True/False, Fill in the Blank, Short Answer & Reference Images
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS question_type text NOT NULL DEFAULT 'mcq',
  ADD COLUMN IF NOT EXISTS accepted_answers text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS case_sensitive boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS image_url text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'questions_question_type_check'
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_question_type_check
      CHECK (question_type IN ('mcq', 'true_false', 'fill_blank', 'short_answer'));
  END IF;
END
$$;

-- 3. Extend answers to support typed text answers alongside option selections
ALTER TABLE public.answers
  ALTER COLUMN selected_option_id DROP NOT NULL;

ALTER TABLE public.answers
  ADD COLUMN IF NOT EXISTS text_answer text NULL;

-- 4. Create public storage bucket for question diagrams / reference images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-images',
  'question-images',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

DROP POLICY IF EXISTS "Public read question images" ON storage.objects;
CREATE POLICY "Public read question images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'question-images');
