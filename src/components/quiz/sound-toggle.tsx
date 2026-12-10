"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { quizSoundEngine } from "@/lib/audio/quiz-sound-engine";
import { cn } from "@/lib/utils";

interface SoundToggleProps {
  playingBgm?: boolean;
  className?: string;
}

export function SoundToggle({
  playingBgm = false,
  className,
}: SoundToggleProps) {
  const [muted, setMuted] = React.useState(false);

  React.useEffect(() => {
    const syncTimer = window.setTimeout(() => {
      setMuted(quizSoundEngine.isMuted());
    }, 0);

    // Unlock Web Audio seamlessly on first user interaction anywhere
    const unlockHandler = () => {
      quizSoundEngine.unlock();
    };
    window.addEventListener("pointerdown", unlockHandler, { once: true });
    window.addEventListener("keydown", unlockHandler, { once: true });
    return () => {
      window.clearTimeout(syncTimer);
      window.removeEventListener("pointerdown", unlockHandler);
      window.removeEventListener("keydown", unlockHandler);
    };
  }, []);

  function handleToggle() {
    const next = !muted;
    setMuted(next);
    quizSoundEngine.setMuted(next);
    if (!next) {
      quizSoundEngine.playSubmitPop();
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={muted ? "Unmute quiz music" : "Mute quiz music"}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer",
        muted
          ? "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
          : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100",
        className
      )}
    >
      {muted ? (
        <VolumeX className="h-3.5 w-3.5" />
      ) : (
        <Volume2 className="h-3.5 w-3.5" />
      )}
      <span>
        {muted ? (
          <>
            <span className="hidden sm:inline">Sound Off</span>
            <span className="sm:hidden">Off</span>
          </>
        ) : (
          <>
            <span className="hidden sm:inline">Music On</span>
            <span className="sm:hidden">Music</span>
          </>
        )}
      </span>
      {!muted && playingBgm ? (
        <span className="ml-0.5 inline-flex items-end gap-0.5 h-3">
          <span className="w-0.5 h-2 bg-blue-600 rounded-full animate-pulse" />
          <span className="w-0.5 h-3 bg-cyan-500 rounded-full animate-bounce" />
          <span className="w-0.5 h-1.5 bg-blue-600 rounded-full animate-pulse" />
        </span>
      ) : null}
    </button>
  );
}
