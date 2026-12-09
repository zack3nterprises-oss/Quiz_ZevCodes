export type SessionStatus = "waiting" | "active" | "ended" | "expired";
export type QuestionPhase = "lobby" | "open" | "closed" | "revealed";
export type MonitoringEventType = "tab_hidden" | "tab_visible";
export type QuestionType = "mcq" | "true_false" | "fill_blank" | "short_answer";

export interface TeacherProfile {
  id: string;
  email: string;
  full_name: string;
  organization: string;
  created_at: string;
  updated_at: string;
}

export interface Quiz {
  id: string;
  teacher_id: string;
  title: string;
  description: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface Question {
  id: string;
  quiz_id: string;
  order_index: number;
  question_type: QuestionType;
  prompt: string;
  time_limit_seconds: number;
  accepted_answers: string[];
  case_sensitive: boolean;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  order_index: number;
  option_text: string;
  is_correct: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuizSession {
  id: string;
  quiz_id: string;
  teacher_id: string;
  join_code: string;
  status: SessionStatus;
  current_question_id: string | null;
  current_question_index: number;
  question_phase: QuestionPhase;
  question_started_at: string | null;
  question_deadline_at: string | null;
  anti_cheat_enabled: boolean;
  started_at: string | null;
  ended_at: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface Participant {
  id: string;
  session_id: string;
  display_name: string;
  normalized_name: string;
  token_hash: string;
  is_connected: boolean;
  last_seen_at: string;
  joined_at: string;
  created_at: string;
  updated_at: string;
}

export interface Answer {
  id: string;
  session_id: string;
  question_id: string;
  participant_id: string;
  selected_option_id: string | null;
  text_answer: string | null;
  is_correct: boolean;
  score_awarded: number;
  response_time_ms: number;
  answered_at: string;
  created_at: string;
  updated_at: string;
}

export interface SessionResult {
  id: string;
  session_id: string;
  participant_id: string;
  total_score: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  total_response_time_ms: number;
  final_rank: number | null;
  created_at: string;
  updated_at: string;
}

export interface MonitoringEvent {
  id: string;
  session_id: string;
  participant_id: string;
  question_id: string | null;
  event_type: MonitoringEventType;
  occurred_at: string;
  created_at: string;
}

export interface QuizWithQuestions extends Quiz {
  questions: Array<
    Question & {
      options: QuestionOption[];
    }
  >;
}

export interface LeaderboardEntry {
  participant_id: string;
  display_name: string;
  total_score: number;
  correct_count: number;
  incorrect_count: number;
  unanswered_count: number;
  total_response_time_ms: number;
  rank: number;
}
