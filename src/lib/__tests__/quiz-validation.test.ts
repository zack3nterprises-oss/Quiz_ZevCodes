import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isTextAnswerCorrect } from "../text-grading.ts";
import { quizPayloadSchema } from "../validation/quiz.ts";

describe("Quiz validation schema", () => {
  const validQuiz = {
    title: "Algorithms 101",
    description: "Sorting and searching basics",
    is_published: true,
    questions: [
      {
        prompt: "What is the time complexity of binary search?",
        time_limit_seconds: 30,
        options: [
          { option_text: "O(1)", is_correct: false },
          { option_text: "O(log n)", is_correct: true },
          { option_text: "O(n)", is_correct: false },
          { option_text: "O(n^2)", is_correct: false },
        ],
      },
    ],
  };

  it("accepts a valid quiz with 4 options and 1 correct answer", () => {
    const res = quizPayloadSchema.safeParse(validQuiz);
    assert.equal(res.success, true);
  });

  it("accepts configurable option counts (2 to 6 options)", () => {
    const twoOpts = {
      ...validQuiz,
      questions: [
        {
          prompt: "Binary search requires a sorted array.",
          time_limit_seconds: 15,
          options: [
            { option_text: "True", is_correct: true },
            { option_text: "False", is_correct: false },
          ],
        },
      ],
    };
    assert.equal(quizPayloadSchema.safeParse(twoOpts).success, true);
  });

  it("rejects quizzes missing title or questions", () => {
    assert.equal(
      quizPayloadSchema.safeParse({ ...validQuiz, title: "   " }).success,
      false
    );
    assert.equal(
      quizPayloadSchema.safeParse({ ...validQuiz, questions: [] }).success,
      false
    );
  });

  it("rejects questions with 0 or 2 correct answers", () => {
    const noneCorrect = {
      ...validQuiz,
      questions: [
        {
          ...validQuiz.questions[0],
          options: validQuiz.questions[0].options.map((o) => ({
            ...o,
            is_correct: false,
          })),
        },
      ],
    };
    assert.equal(quizPayloadSchema.safeParse(noneCorrect).success, false);

    const twoCorrect = {
      ...validQuiz,
      questions: [
        {
          ...validQuiz.questions[0],
          options: validQuiz.questions[0].options.map((o, i) => ({
            ...o,
            is_correct: i < 2,
          })),
        },
      ],
    };
    assert.equal(quizPayloadSchema.safeParse(twoCorrect).success, false);
  });

  it("rejects out-of-range timers (<5s or >300s)", () => {
    const tooShort = {
      ...validQuiz,
      questions: [{ ...validQuiz.questions[0], time_limit_seconds: 3 }],
    };
    const tooLong = {
      ...validQuiz,
      questions: [{ ...validQuiz.questions[0], time_limit_seconds: 301 }],
    };
    assert.equal(quizPayloadSchema.safeParse(tooShort).success, false);
    assert.equal(quizPayloadSchema.safeParse(tooLong).success, false);
  });

  it("supports fill_blank, short_answer, true_false, and reference image URLs", () => {
    const richQuiz = {
      title: "Diagrams & Fill-in-the-Blank",
      description: "",
      is_published: true,
      questions: [
        {
          question_type: "fill_blank",
          prompt: "The CPU fetches instructions from ____.",
          time_limit_seconds: 30,
          image_url: "https://example.supabase.co/storage/v1/object/public/question-images/cpu.png",
          accepted_answers: ["RAM", "Main Memory"],
          case_sensitive: false,
          options: [],
        },
        {
          question_type: "true_false",
          prompt: "HTTP is stateless.",
          time_limit_seconds: 15,
          options: [
            { option_text: "True", is_correct: true },
            { option_text: "False", is_correct: false },
          ],
        },
      ],
    };
    assert.equal(quizPayloadSchema.safeParse(richQuiz).success, true);

    assert.equal(isTextAnswerCorrect("  ram  ", ["RAM", "Main Memory"], false), true);
    assert.equal(isTextAnswerCorrect("ram", ["RAM"], true), false);
    assert.equal(isTextAnswerCorrect("main   memory", ["Main Memory"], false), true);
  });
});
