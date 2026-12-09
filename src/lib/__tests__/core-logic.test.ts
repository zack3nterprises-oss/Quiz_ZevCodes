import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateQuestionScore, computeLeaderboard } from "../scoring.ts";
import {
  generateJoinCode,
  generateJoinQrDataUrl,
  isValidJoinCodeFormat,
  normalizeJoinCode,
} from "../security/join-code.ts";
import {
  createSignedGuestCookieValue,
  generateGuestToken,
  verifySignedGuestCookieValue,
} from "../security/guest-token.ts";
import { checkRateLimit } from "../security/rate-limit.ts";

describe("Speed-based Scoring & Leaderboard", () => {
  const started = new Date("2026-12-08T10:00:00.000Z");
  const deadline = new Date("2026-12-08T10:00:20.000Z"); // 20s

  it("awards 1000 points for instant correct answer and 500 at half-time", () => {
    const instant = calculateQuestionScore({
      isCorrect: true,
      answeredAt: started,
      questionStartedAt: started,
      questionDeadlineAt: deadline,
    });
    assert.equal(instant.scoreAwarded, 1000);
    assert.equal(instant.withinDeadline, true);

    const half = calculateQuestionScore({
      isCorrect: true,
      answeredAt: new Date("2026-12-08T10:00:10.000Z"),
      questionStartedAt: started,
      questionDeadlineAt: deadline,
    });
    assert.equal(half.scoreAwarded, 500);
  });

  it("awards 0 for incorrect answers or expired deadlines", () => {
    const wrong = calculateQuestionScore({
      isCorrect: false,
      answeredAt: started,
      questionStartedAt: started,
      questionDeadlineAt: deadline,
    });
    assert.equal(wrong.scoreAwarded, 0);

    const late = calculateQuestionScore({
      isCorrect: true,
      answeredAt: new Date("2026-12-08T10:00:20.001Z"),
      questionStartedAt: started,
      questionDeadlineAt: deadline,
    });
    assert.equal(late.withinDeadline, false);
    assert.equal(late.scoreAwarded, 0);
  });

  it("ranks leaderboard fairly with tie handling and unanswered counts", () => {
    const board = computeLeaderboard(
      [
        { id: "p1", display_name: "Alice" },
        { id: "p2", display_name: "Bob" },
        { id: "p3", display_name: "Charlie" },
        { id: "p4", display_name: "Dana" },
      ],
      [
        { participant_id: "p1", is_correct: true, score_awarded: 800, response_time_ms: 4000 },
        { participant_id: "p2", is_correct: true, score_awarded: 800, response_time_ms: 4000 },
        { participant_id: "p3", is_correct: true, score_awarded: 800, response_time_ms: 5000 },
        { participant_id: "p4", is_correct: false, score_awarded: 0, response_time_ms: 3000 },
      ],
      3
    );

    // Alice & Bob tied on score and time -> both rank 1; Charlie rank 3; Dana rank 4
    assert.equal(board[0].rank, 1);
    assert.equal(board[1].rank, 1);
    assert.equal(board[2].display_name, "Charlie");
    assert.equal(board[2].rank, 3);
    assert.equal(board[3].display_name, "Dana");
    assert.equal(board[3].rank, 4);
    assert.equal(board[3].incorrect_count, 1);
    assert.equal(board[3].unanswered_count, 2);
  });
});

describe("Join Codes, QR, Guest Tokens, and Rate Limiting", () => {
  it("generates unambiguous 6-char join codes and QR data URLs", async () => {
    const code = generateJoinCode();
    assert.equal(code.length, 6);
    assert.equal(isValidJoinCodeFormat(code), true);
    assert.equal(normalizeJoinCode(" ab-c123 "), "ABC123");

    const qr = await generateJoinQrDataUrl(`https://zev.quiz/join?code=${code}`);
    assert.ok(qr.startsWith("data:image/png;base64,"));
  });

  it("signs and verifies guest session cookies and rejects tampering", () => {
    const { tokenHash } = generateGuestToken();
    const cookieVal = createSignedGuestCookieValue({
      sessionId: "sess-123",
      participantId: "part-456",
      tokenHash,
      issuedAt: Date.now(),
    });

    const verified = verifySignedGuestCookieValue(cookieVal, "sess-123");
    assert.ok(verified);
    assert.equal(verified.participantId, "part-456");

    // Wrong session ID must reject
    assert.equal(verifySignedGuestCookieValue(cookieVal, "sess-other"), null);

    // Tampered payload must reject
    const tampered = "x" + cookieVal.slice(1);
    assert.equal(verifySignedGuestCookieValue(tampered, "sess-123"), null);
  });

  it("enforces sliding-window rate limits", () => {
    const key = `test-rl-${Date.now()}`;
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    assert.equal(checkRateLimit(key, 2, 60_000).allowed, true);
    const blocked = checkRateLimit(key, 2, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds >= 1);
  });
});
