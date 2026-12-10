"use client";

import * as React from "react";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";

interface CountdownTimerProps {
  serverNow: string;
  questionStartedAt: string | null;
  questionDeadlineAt: string | null;
  isOpen: boolean;
  onExpire?: () => void;
  onTickSecond?: (secondsLeft: number) => void;
}

/**
 * Displays remaining seconds anchored to the server's clock offset
 * rather than trusting the local device's clock.
 */
export function CountdownTimer({
  serverNow,
  questionStartedAt,
  questionDeadlineAt,
  isOpen,
  onExpire,
  onTickSecond,
}: CountdownTimerProps) {
  const offsetMsRef = React.useRef(0);
  const [remainingMs, setRemainingMs] = React.useState<number>(() => {
    if (!questionStartedAt || !questionDeadlineAt || !isOpen) return 0;
    return Math.max(
      0,
      new Date(questionDeadlineAt).getTime() - new Date(serverNow).getTime()
    );
  });

  const expiredFiredRef = React.useRef(false);
  const lastSecRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    const serverMs = new Date(serverNow).getTime();
    offsetMsRef.current = Number.isFinite(serverMs) ? serverMs - Date.now() : 0;
  }, [serverNow]);

  React.useEffect(() => {
    expiredFiredRef.current = false;
    lastSecRef.current = null;
  }, [questionStartedAt, questionDeadlineAt]);

  React.useEffect(() => {
    if (!questionDeadlineAt || !isOpen) {
      return;
    }

    const deadlineMs = new Date(questionDeadlineAt).getTime();

    const tick = () => {
      const estServerNow = Date.now() + offsetMsRef.current;
      const left = Math.max(0, deadlineMs - estServerNow);
      setRemainingMs(left);
      const sec = Math.ceil(left / 1000);
      if (sec !== lastSecRef.current) {
        lastSecRef.current = sec;
        if (sec > 0) {
          onTickSecond?.(sec);
        }
      }
      if (left <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpire?.();
      }
    };

    const timer = window.setInterval(tick, 100);
    const immediate = window.setTimeout(tick, 0);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(immediate);
    };
  }, [questionDeadlineAt, isOpen, onExpire, onTickSecond]);

  const effectiveRemainingMs = isOpen && questionDeadlineAt ? remainingMs : 0;

  const totalMs =
    questionStartedAt && questionDeadlineAt
      ? Math.max(
          1000,
          new Date(questionDeadlineAt).getTime() -
            new Date(questionStartedAt).getTime()
        )
      : 30_000;

  const progressPct = Math.max(
    0,
    Math.min(100, (effectiveRemainingMs / totalMs) * 100)
  );
  const secondsLeft = Math.ceil(effectiveRemainingMs / 1000);
  const urgent = isOpen && secondsLeft <= 5 && secondsLeft > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="inline-flex items-center gap-1.5 text-slate-600">
          <Clock className="h-3.5 w-3.5 text-blue-600" />
          {isOpen ? "Time Remaining" : "Submissions Closed"}
        </span>
        <span
          className={cn(
            "font-mono text-base font-extrabold",
            urgent
              ? "text-red-600 animate-pulse"
              : isOpen
                ? "text-blue-700"
                : "text-slate-500"
          )}
        >
          {isOpen ? `${secondsLeft}s` : "0s"}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-100",
            urgent
              ? "bg-red-500"
              : isOpen
                ? "bg-gradient-to-r from-blue-600 to-cyan-500"
                : "bg-slate-300"
          )}
          style={{ width: `${isOpen ? progressPct : 0}%` }}
        />
      </div>
    </div>
  );
}
