import { z } from "zod";

export const QUESTION_TYPES = [
  "mcq",
  "true_false",
  "fill_blank",
  "short_answer",
] as const;

export const questionOptionInputSchema = z.object({
  id: z.string().uuid().optional(),
  option_text: z
    .string()
    .trim()
    .min(1, "Option text cannot be empty.")
    .max(400, "Option text must be 400 characters or fewer."),
  is_correct: z.boolean(),
});

export const questionInputSchema = z
  .object({
    id: z.string().uuid().optional(),
    question_type: z.enum(QUESTION_TYPES).default("mcq"),
    prompt: z
      .string()
      .trim()
      .min(1, "Question prompt cannot be empty.")
      .max(1000, "Question prompt must be 1000 characters or fewer."),
    time_limit_seconds: z
      .number()
      .int("Timer must be a whole number of seconds.")
      .min(5, "Timer must be at least 5 seconds.")
      .max(300, "Timer cannot exceed 300 seconds."),
    image_url: z
      .string()
      .trim()
      .max(1000, "Image URL is too long.")
      .nullable()
      .optional(),
    case_sensitive: z.boolean().default(false),
    accepted_answers: z
      .array(
        z
          .string()
          .trim()
          .min(1, "Accepted answer cannot be empty.")
          .max(200, "Accepted answer must be 200 characters or fewer.")
      )
      .max(10, "You can specify at most 10 accepted answers.")
      .default([]),
    options: z
      .array(questionOptionInputSchema)
      .max(6, "Each question can have at most 6 options.")
      .default([]),
  })
  .superRefine((q, ctx) => {
    if (q.image_url) {
      try {
        const parsedUrl = new URL(q.image_url);
        if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Image URL must start with http:// or https://.",
            path: ["image_url"],
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid reference image URL.",
          path: ["image_url"],
        });
      }
    }

    if (q.question_type === "mcq" || q.question_type === "true_false") {
      if (q.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Choice questions must have at least 2 options.",
          path: ["options"],
        });
      }
      if (q.question_type === "true_false" && q.options.length !== 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "True / False questions must have exactly 2 options.",
          path: ["options"],
        });
      }
      if (q.options.filter((o) => o.is_correct).length !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Each choice question must have exactly 1 correct answer selected.",
          path: ["options"],
        });
      }
    } else {
      if (q.accepted_answers.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Type at least 1 accepted correct answer for Fill in the Blank / Short Answer questions.",
          path: ["accepted_answers"],
        });
      }
    }
  });

export const quizPayloadSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Quiz title is required.")
    .max(160, "Quiz title must be 160 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(1000, "Quiz description must be 1000 characters or fewer.")
    .default(""),
  is_published: z.boolean().default(true),
  questions: z
    .array(questionInputSchema)
    .min(1, "Add at least 1 question before saving.")
    .max(100, "A quiz can contain at most 100 questions."),
});

export type QuizPayloadInput = z.infer<typeof quizPayloadSchema>;
export type QuestionInput = z.infer<typeof questionInputSchema>;
export type QuestionOptionInput = z.infer<typeof questionOptionInputSchema>;
