import { Award, CheckCircle2, Clock, MinusCircle, Trophy, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { LeaderboardEntry } from "@/types/database";

interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  highlightParticipantId?: string;
  compact?: boolean;
}

export function LeaderboardView({
  entries,
  highlightParticipantId,
  compact = false,
}: LeaderboardViewProps) {
  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
        <p className="text-sm font-semibold text-slate-800">
          No participants recorded yet
        </p>
      </div>
    );
  }

  const topThree = entries.slice(0, 3);

  return (
    <div className="space-y-5">
      {/* Top 3 Podium Highlights */}
      {!compact && topThree.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {topThree.map((entry) => {
            const isFirst = entry.rank === 1;
            const isSecond = entry.rank === 2;
            const isMe = entry.participant_id === highlightParticipantId;

            return (
              <div
                key={entry.participant_id}
                className={cn(
                  "rounded-2xl border p-4 transition-all",
                  isFirst
                    ? "border-amber-300 bg-gradient-to-b from-amber-50/80 to-white shadow-sm"
                    : isSecond
                      ? "border-slate-300 bg-gradient-to-b from-slate-50 to-white"
                      : "border-cyan-200 bg-gradient-to-b from-cyan-50/60 to-white",
                  isMe && "ring-2 ring-blue-600"
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold",
                      isFirst
                        ? "bg-amber-400/25 text-amber-900"
                        : isSecond
                          ? "bg-slate-200 text-slate-800"
                          : "bg-cyan-100 text-cyan-900"
                    )}
                  >
                    {isFirst ? (
                      <Trophy className="h-3.5 w-3.5 text-amber-600" />
                    ) : (
                      <Award className="h-3.5 w-3.5" />
                    )}
                    #{entry.rank}
                  </span>
                  {isMe ? <Badge variant="default">You</Badge> : null}
                </div>

                <p className="mt-3 truncate text-base font-extrabold text-slate-950">
                  {entry.display_name}
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-blue-600">
                  {entry.total_score.toLocaleString()}
                  <span className="ml-1 text-xs font-sans font-semibold text-slate-500">
                    pts
                  </span>
                </p>
                <div className="mt-2 flex items-center gap-3 text-xs text-slate-600">
                  <span className="text-emerald-700 font-semibold">
                    {entry.correct_count} correct
                  </span>
                  <span>•</span>
                  <span>
                    {(entry.total_response_time_ms / 1000).toFixed(1)}s
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Full Ranked Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Rank</th>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3 text-right">Score</th>
              <th className="px-4 py-3 text-center">Correct</th>
              <th className="px-4 py-3 text-center">Incorrect</th>
              <th className="px-4 py-3 text-center">Unanswered</th>
              {!compact ? (
                <th className="px-4 py-3 text-right hidden sm:table-cell">
                  Total Time
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {entries.map((entry) => {
              const isMe = entry.participant_id === highlightParticipantId;
              const isTop3 = entry.rank <= 3;

              return (
                <tr
                  key={entry.participant_id}
                  className={cn(
                    "transition-colors",
                    isMe
                      ? "bg-blue-50/70 font-semibold"
                      : isTop3
                        ? "bg-slate-50/30"
                        : "hover:bg-slate-50/60"
                  )}
                >
                  <td className="px-4 py-3 font-mono font-bold">
                    <span
                      className={cn(
                        "inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs",
                        entry.rank === 1
                          ? "bg-amber-100 text-amber-900"
                          : entry.rank === 2
                            ? "bg-slate-200 text-slate-900"
                            : entry.rank === 3
                              ? "bg-cyan-100 text-cyan-900"
                              : "text-slate-600"
                      )}
                    >
                      #{entry.rank}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-950 font-semibold">
                    <div className="flex items-center gap-2">
                      <span className="truncate max-w-[180px] sm:max-w-xs">
                        {entry.display_name}
                      </span>
                      {isMe ? <Badge variant="default">You</Badge> : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-blue-700">
                    {entry.total_score.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {entry.correct_count}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600">
                      <XCircle className="h-3.5 w-3.5" />
                      {entry.incorrect_count}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                      <MinusCircle className="h-3.5 w-3.5" />
                      {entry.unanswered_count}
                    </span>
                  </td>
                  {!compact ? (
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 hidden sm:table-cell">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {(entry.total_response_time_ms / 1000).toFixed(1)}s
                      </span>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
