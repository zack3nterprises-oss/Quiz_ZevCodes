/**
 * Normalizes typed answers (Fill in the Blank / Short Answer) and checks
 * whether a student submission matches any accepted answer.
 */
export function normalizeTextAnswer(
  raw: string,
  caseSensitive = false
): string {
  const collapsed = raw.trim().replace(/\s+/g, " ");
  return caseSensitive ? collapsed : collapsed.toLowerCase();
}

export function isTextAnswerCorrect(
  submittedText: string,
  acceptedAnswers: string[],
  caseSensitive = false
): boolean {
  const normalizedSubmitted = normalizeTextAnswer(submittedText, caseSensitive);
  if (!normalizedSubmitted) return false;

  return acceptedAnswers.some(
    (ans) => normalizeTextAnswer(ans, caseSensitive) === normalizedSubmitted
  );
}
