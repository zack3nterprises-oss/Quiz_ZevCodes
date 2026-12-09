"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { QuestionType } from "@/types/database";

interface DraftOption {
  localId: string;
  id?: string;
  option_text: string;
  is_correct: boolean;
}

interface DraftQuestion {
  localId: string;
  id?: string;
  question_type: QuestionType;
  prompt: string;
  time_limit_seconds: number;
  image_url: string | null;
  case_sensitive: boolean;
  accepted_answers: string[];
  options: DraftOption[];
}

export interface InitialQuizData {
  id: string;
  title: string;
  description: string;
  questions: Array<{
    id?: string;
    question_type?: QuestionType;
    prompt: string;
    time_limit_seconds: number;
    image_url?: string | null;
    case_sensitive?: boolean;
    accepted_answers?: string[];
    options: Array<{
      id?: string;
      option_text: string;
      is_correct: boolean;
    }>;
  }>;
}

interface QuizBuilderFormProps {
  mode: "create" | "edit";
  initialData?: InitialQuizData;
}

function makeUid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function createEmptyQuestion(): DraftQuestion {
  return {
    localId: makeUid(),
    question_type: "mcq",
    prompt: "",
    time_limit_seconds: 30,
    image_url: null,
    case_sensitive: false,
    accepted_answers: [""],
    options: [
      { localId: makeUid(), option_text: "", is_correct: true },
      { localId: makeUid(), option_text: "", is_correct: false },
      { localId: makeUid(), option_text: "", is_correct: false },
      { localId: makeUid(), option_text: "", is_correct: false },
    ],
  };
}

const TIMER_PRESETS = [10, 15, 20, 30, 45, 60, 90];

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq: "Multiple Choice (MCQ)",
  fill_blank: "Fill in the Blank",
  true_false: "True / False",
  short_answer: "Short Answer",
};

export function QuizBuilderForm({ mode, initialData }: QuizBuilderFormProps) {
  const router = useRouter();

  const [title, setTitle] = React.useState(initialData?.title ?? "");
  const [description, setDescription] = React.useState(
    initialData?.description ?? ""
  );
  const [questions, setQuestions] = React.useState<DraftQuestion[]>(() => {
    if (initialData && initialData.questions.length > 0) {
      return initialData.questions.map((q) => ({
        localId: makeUid(),
        id: q.id,
        question_type: q.question_type ?? "mcq",
        prompt: q.prompt,
        time_limit_seconds: q.time_limit_seconds,
        image_url: q.image_url ?? null,
        case_sensitive: Boolean(q.case_sensitive),
        accepted_answers:
          q.accepted_answers && q.accepted_answers.length > 0
            ? q.accepted_answers
            : [""],
        options:
          q.options.length > 0
            ? q.options.map((o) => ({
                localId: makeUid(),
                id: o.id,
                option_text: o.option_text,
                is_correct: o.is_correct,
              }))
            : [
                { localId: makeUid(), option_text: "", is_correct: true },
                { localId: makeUid(), option_text: "", is_correct: false },
                { localId: makeUid(), option_text: "", is_correct: false },
                { localId: makeUid(), option_text: "", is_correct: false },
              ],
      }));
    }
    return [createEmptyQuestion()];
  });

  const [saving, setSaving] = React.useState(false);
  const [uploadingImageFor, setUploadingImageFor] = React.useState<
    string | null
  >(null);
  const [error, setError] = React.useState<string | null>(null);

  function addQuestion() {
    setQuestions((prev) => [...prev, createEmptyQuestion()]);
  }

  function removeQuestion(localId: string) {
    setQuestions((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((q) => q.localId !== localId);
    });
  }

  function moveQuestion(index: number, direction: -1 | 1) {
    setQuestions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function updateQuestion(
    localId: string,
    updater: (q: DraftQuestion) => DraftQuestion
  ) {
    setQuestions((prev) =>
      prev.map((q) => (q.localId === localId ? updater(q) : q))
    );
  }

  function handleQuestionTypeChange(
    localId: string,
    nextType: QuestionType
  ) {
    updateQuestion(localId, (q) => {
      if (nextType === "true_false") {
        return {
          ...q,
          question_type: nextType,
          options: [
            { localId: makeUid(), option_text: "True", is_correct: true },
            { localId: makeUid(), option_text: "False", is_correct: false },
          ],
        };
      }
      if (nextType === "mcq") {
        const hasValidMcq =
          q.options.length >= 2 &&
          !(
            q.options.length === 2 &&
            q.options[0].option_text === "True" &&
            q.options[1].option_text === "False"
          );
        return {
          ...q,
          question_type: nextType,
          options: hasValidMcq
            ? q.options
            : [
                { localId: makeUid(), option_text: "", is_correct: true },
                { localId: makeUid(), option_text: "", is_correct: false },
                { localId: makeUid(), option_text: "", is_correct: false },
                { localId: makeUid(), option_text: "", is_correct: false },
              ],
        };
      }
      return {
        ...q,
        question_type: nextType,
        accepted_answers:
          q.accepted_answers.length > 0 ? q.accepted_answers : [""],
      };
    });
  }

  function addOption(questionLocalId: string) {
    updateQuestion(questionLocalId, (q) => {
      if (q.options.length >= 6) return q;
      return {
        ...q,
        options: [
          ...q.options,
          { localId: makeUid(), option_text: "", is_correct: false },
        ],
      };
    });
  }

  function removeOption(questionLocalId: string, optionLocalId: string) {
    updateQuestion(questionLocalId, (q) => {
      if (q.options.length <= 2) return q;
      const filtered = q.options.filter((o) => o.localId !== optionLocalId);
      if (!filtered.some((o) => o.is_correct)) {
        filtered[0] = { ...filtered[0], is_correct: true };
      }
      return { ...q, options: filtered };
    });
  }

  function setCorrectOption(questionLocalId: string, optionLocalId: string) {
    updateQuestion(questionLocalId, (q) => ({
      ...q,
      options: q.options.map((o) => ({
        ...o,
        is_correct: o.localId === optionLocalId,
      })),
    }));
  }

  function updateAcceptedAnswer(
    questionLocalId: string,
    index: number,
    value: string
  ) {
    updateQuestion(questionLocalId, (q) => ({
      ...q,
      accepted_answers: q.accepted_answers.map((ans, i) =>
        i === index ? value : ans
      ),
    }));
  }

  function addAcceptedAnswer(questionLocalId: string) {
    updateQuestion(questionLocalId, (q) => {
      if (q.accepted_answers.length >= 10) return q;
      return { ...q, accepted_answers: [...q.accepted_answers, ""] };
    });
  }

  function removeAcceptedAnswer(questionLocalId: string, index: number) {
    updateQuestion(questionLocalId, (q) => {
      if (q.accepted_answers.length <= 1) return q;
      return {
        ...q,
        accepted_answers: q.accepted_answers.filter((_, i) => i !== index),
      };
    });
  }

  async function handleImageUpload(
    questionLocalId: string,
    file: File | undefined
  ) {
    if (!file) return;
    setError(null);
    setUploadingImageFor(questionLocalId);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/teacher/upload-image", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to upload reference image.");
        return;
      }

      updateQuestion(questionLocalId, (q) => ({
        ...q,
        image_url: data.url,
      }));
    } catch {
      setError("Network error while uploading image.");
    } finally {
      setUploadingImageFor(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError("Please enter a quiz title.");
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.prompt.trim()) {
        setError(`Question ${i + 1} needs a question prompt.`);
        return;
      }
      if (q.time_limit_seconds < 5 || q.time_limit_seconds > 300) {
        setError(`Question ${i + 1} timer must be between 5 and 300 seconds.`);
        return;
      }

      if (q.question_type === "mcq" || q.question_type === "true_false") {
        if (q.options.some((o) => !o.option_text.trim())) {
          setError(
            `All answer options in Question ${i + 1} must be filled in.`
          );
          return;
        }
        if (q.options.filter((o) => o.is_correct).length !== 1) {
          setError(`Question ${i + 1} must have exactly 1 correct answer.`);
          return;
        }
      } else {
        const validAnswers = q.accepted_answers
          .map((a) => a.trim())
          .filter(Boolean);
        if (validAnswers.length === 0) {
          setError(
            `Question ${i + 1} (${QUESTION_TYPE_LABELS[q.question_type]}) needs at least 1 typed correct answer.`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        is_published: true,
        questions: questions.map((q) => {
          const isChoice =
            q.question_type === "mcq" || q.question_type === "true_false";
          return {
            id: q.id,
            question_type: q.question_type,
            prompt: q.prompt.trim(),
            time_limit_seconds: Math.round(Number(q.time_limit_seconds)),
            image_url: q.image_url,
            case_sensitive: q.case_sensitive,
            accepted_answers: isChoice
              ? []
              : q.accepted_answers.map((a) => a.trim()).filter(Boolean),
            options: isChoice
              ? q.options.map((o) => ({
                  id: o.id,
                  option_text: o.option_text.trim(),
                  is_correct: o.is_correct,
                }))
              : [],
          };
        }),
      };

      const url =
        mode === "create"
          ? "/api/teacher/quizzes"
          : `/api/teacher/quizzes/${initialData?.id}`;
      const method = mode === "create" ? "POST" : "PUT";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save quiz.");
        return;
      }

      router.push("/teacher/quizzes");
      router.refresh();
    } catch {
      setError("Network error while saving quiz. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Quiz Details Card */}
      <Card>
        <CardHeader>
          <CardTitle>Quiz Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="quiz-title">Quiz Title *</Label>
            <Input
              id="quiz-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Data Structures & Diagrams — Week 3"
              maxLength={160}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="quiz-description">Description (Optional)</Label>
            <Textarea
              id="quiz-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary for your reference..."
              maxLength={1000}
            />
          </div>
        </CardContent>
      </Card>

      {/* Questions List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-950">Questions</h2>
            <Badge variant="default">{questions.length}</Badge>
          </div>
          <Button type="button" variant="outline" onClick={addQuestion}>
            <Plus className="h-4 w-4" />
            Add Question
          </Button>
        </div>

        {questions.map((q, qIndex) => {
          const isChoice =
            q.question_type === "mcq" || q.question_type === "true_false";
          const isUploading = uploadingImageFor === q.localId;

          return (
            <Card key={q.localId} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-xs font-bold text-white">
                    {qIndex + 1}
                  </span>
                  <span className="text-sm font-bold text-slate-900">
                    Question {qIndex + 1}
                  </span>
                  <select
                    aria-label={`Question ${qIndex + 1} type`}
                    value={q.question_type}
                    onChange={(e) =>
                      handleQuestionTypeChange(
                        q.localId,
                        e.target.value as QuestionType
                      )
                    }
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 focus:border-blue-600 focus:outline-none cursor-pointer"
                  >
                    <option value="mcq">Multiple Choice (MCQ)</option>
                    <option value="fill_blank">Fill in the Blank</option>
                    <option value="true_false">True / False</option>
                    <option value="short_answer">Short Answer</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => moveQuestion(qIndex, -1)}
                    disabled={qIndex === 0}
                    aria-label={`Move question ${qIndex + 1} up`}
                  >
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => moveQuestion(qIndex, 1)}
                    disabled={qIndex === questions.length - 1}
                    aria-label={`Move question ${qIndex + 1} down`}
                  >
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeQuestion(q.localId)}
                    disabled={questions.length <= 1}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Delete question ${qIndex + 1}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <CardContent className="p-6 space-y-5">
                {/* Question Prompt */}
                <div className="space-y-1.5">
                  <Label htmlFor={`prompt-${q.localId}`}>
                    Question Prompt *
                  </Label>
                  <Textarea
                    id={`prompt-${q.localId}`}
                    value={q.prompt}
                    onChange={(e) =>
                      updateQuestion(q.localId, (curr) => ({
                        ...curr,
                        prompt: e.target.value,
                      }))
                    }
                    placeholder={
                      q.question_type === "fill_blank"
                        ? "e.g. In the diagram above, component ____ stores the instructions."
                        : "Enter your question..."
                    }
                    maxLength={1000}
                    required
                  />
                </div>

                {/* Reference Image / Diagram Upload */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="flex items-center gap-1.5">
                      <ImagePlus className="h-4 w-4 text-blue-600" />
                      Reference Image / Diagram (Optional)
                    </Label>
                    <span className="text-[11px] text-slate-500">
                      PNG, JPG, WEBP, GIF up to 5 MB
                    </span>
                  </div>

                  {q.image_url ? (
                    <div className="relative mt-2 w-fit rounded-xl border border-slate-200 bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={q.image_url}
                        alt={`Question ${qIndex + 1} reference`}
                        className="max-h-56 rounded-lg object-contain"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateQuestion(q.localId, (curr) => ({
                            ...curr,
                            image_url: null,
                          }))
                        }
                        aria-label="Remove reference image"
                        className="absolute -right-2 -top-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 shadow-sm transition hover:border-blue-400 hover:bg-blue-50/40">
                        <ImagePlus className="h-4 w-4 text-blue-600" />
                        <span>
                          {isUploading
                            ? "Uploading diagram..."
                            : "Upload Reference Image"}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          disabled={isUploading}
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleImageUpload(q.localId, file);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Timer Configuration */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-blue-600" />
                    Time Limit (seconds)
                  </Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {TIMER_PRESETS.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() =>
                          updateQuestion(q.localId, (curr) => ({
                            ...curr,
                            time_limit_seconds: sec,
                          }))
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                          q.time_limit_seconds === sec
                            ? "border-blue-600 bg-blue-50 text-blue-700"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {sec}s
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <span className="text-xs text-slate-500">Custom:</span>
                      <Input
                        type="number"
                        min={5}
                        max={300}
                        value={q.time_limit_seconds}
                        onChange={(e) =>
                          updateQuestion(q.localId, (curr) => ({
                            ...curr,
                            time_limit_seconds: Number(e.target.value) || 30,
                          }))
                        }
                        className="h-9 w-20 text-center font-mono text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Answer Editor: Choice vs Typed */}
                {isChoice ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Label>Answer Options (Select the correct answer)</Label>
                      {q.question_type === "mcq" && q.options.length < 6 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => addOption(q.localId)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Option
                        </Button>
                      ) : null}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {q.options.map((opt, oIndex) => (
                        <div
                          key={opt.localId}
                          className={`flex items-center gap-2 rounded-xl border p-2 transition ${
                            opt.is_correct
                              ? "border-emerald-400 bg-emerald-50/50"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCorrectOption(q.localId, opt.localId)
                            }
                            aria-label={`Mark option ${oIndex + 1} as correct`}
                            title="Mark as correct answer"
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs font-bold transition cursor-pointer ${
                              opt.is_correct
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-500 hover:border-blue-400 hover:text-blue-600"
                            }`}
                          >
                            {opt.is_correct ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              String.fromCharCode(65 + oIndex)
                            )}
                          </button>

                          <Input
                            value={opt.option_text}
                            readOnly={q.question_type === "true_false"}
                            onChange={(e) =>
                              updateQuestion(q.localId, (curr) => ({
                                ...curr,
                                options: curr.options.map((item) =>
                                  item.localId === opt.localId
                                    ? { ...item, option_text: e.target.value }
                                    : item
                                ),
                              }))
                            }
                            placeholder={`Option ${String.fromCharCode(65 + oIndex)}`}
                            maxLength={400}
                            className="h-9 border-0 bg-transparent px-1 focus-visible:ring-0"
                            required
                          />

                          {q.question_type === "mcq" && q.options.length > 2 ? (
                            <button
                              type="button"
                              onClick={() =>
                                removeOption(q.localId, opt.localId)
                              }
                              aria-label={`Remove option ${oIndex + 1}`}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-blue-200/80 bg-blue-50/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <Label>
                          Correct Answer(s) —{" "}
                          {QUESTION_TYPE_LABELS[q.question_type]}
                        </Label>
                        <p className="text-[11px] text-slate-600">
                          Type the expected answer. Add extra variations if
                          multiple spellings should be accepted.
                        </p>
                      </div>
                      {q.accepted_answers.length < 10 ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => addAcceptedAnswer(q.localId)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Accepted Variation
                        </Button>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      {q.accepted_answers.map((ans, aIdx) => (
                        <div key={aIdx} className="flex items-center gap-2">
                          <Input
                            value={ans}
                            onChange={(e) =>
                              updateAcceptedAnswer(
                                q.localId,
                                aIdx,
                                e.target.value
                              )
                            }
                            placeholder={
                              aIdx === 0
                                ? "Type the primary correct answer..."
                                : "Alternative accepted answer..."
                            }
                            maxLength={200}
                            required={aIdx === 0}
                          />
                          {q.accepted_answers.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                removeAcceptedAnswer(q.localId, aIdx)
                              }
                              className="text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs font-medium text-slate-700">
                        Exact capitalization required (case-sensitive)
                      </span>
                      <Switch
                        checked={q.case_sensitive}
                        onCheckedChange={(checked) =>
                          updateQuestion(q.localId, (curr) => ({
                            ...curr,
                            case_sensitive: checked,
                          }))
                        }
                        aria-label="Toggle case-sensitive grading"
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur-md">
        <Button type="button" variant="outline" onClick={addQuestion}>
          <Plus className="h-4 w-4" />
          Add Another Question
        </Button>

        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push("/teacher/quizzes")}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="lg"
            disabled={saving || Boolean(uploadingImageFor)}
          >
            <Save className="h-4 w-4" />
            {saving
              ? "Saving..."
              : mode === "create"
                ? "Save Quiz"
                : "Update Quiz"}
          </Button>
        </div>
      </div>
    </form>
  );
}
