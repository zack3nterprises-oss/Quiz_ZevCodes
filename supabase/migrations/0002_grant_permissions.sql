-- =============================================================================
-- Zev++ Live Quiz — PostgreSQL Role Grants for Supabase API & Server Access
-- Run this in Supabase Dashboard -> SQL Editor -> New query
-- =============================================================================

GRANT USAGE ON SCHEMA public TO authenticated, service_role;

-- Service role (used strictly by trusted Next.js server routes) gets full table access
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

-- Authenticated teachers can manage their own quizzes/sessions (enforced by RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.teacher_profiles,
  public.quizzes,
  public.questions,
  public.question_options,
  public.quiz_sessions
TO authenticated;

-- Authenticated teachers can read live results & monitoring for their own sessions (enforced by RLS)
GRANT SELECT ON
  public.participants,
  public.answers,
  public.session_results,
  public.monitoring_events
TO authenticated;

-- Ensure anonymous (student/public) PostgREST role has ZERO direct table access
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
