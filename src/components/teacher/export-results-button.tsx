"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LeaderboardEntry } from "@/types/database";

interface ExportResultsButtonProps {
  quizTitle: string;
  joinCode: string;
  entries: LeaderboardEntry[];
}

export function ExportResultsButton({
  quizTitle,
  joinCode,
  entries,
}: ExportResultsButtonProps) {
  function handleExportCsv() {
    const header = [
      "Rank",
      "Student Name",
      "Total Score",
      "Correct",
      "Incorrect",
      "Unanswered",
      "Total Response Time (s)",
    ];

    const rows = entries.map((e) => [
      String(e.rank),
      `"${e.display_name.replace(/"/g, '""')}"`,
      String(e.total_score),
      String(e.correct_count),
      String(e.incorrect_count),
      String(e.unanswered_count),
      (e.total_response_time_ms / 1000).toFixed(2),
    ]);

    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeTitle = quizTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.href = url;
    link.download = `zev-quiz-${safeTitle || "results"}-${joinCode}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleExportCsv}
      disabled={entries.length === 0}
    >
      <Download className="h-4 w-4" />
      Export CSV
    </Button>
  );
}
