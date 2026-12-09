import Link from "next/link";
import { cn } from "@/lib/utils";

interface ZevLogoProps {
  href?: string;
  showTagline?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Official Zev++ Brand Logo (`public/images/zev-logo.png`).
 */
export function ZevLogo({
  href = "/",
  showTagline = true,
  size = "md",
  className,
}: ZevLogoProps) {
  const heightClass = {
    sm: "h-8",
    md: "h-10",
    lg: "h-12 sm:h-14",
  }[size];

  const src = showTagline
    ? "/images/zev-logo.png"
    : "/images/zev-logo-compact.png";

  const inner = (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="Zev++ — BUILT FOR CAPABILITY"
        className={cn("w-auto object-contain select-none", heightClass)}
      />
      <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
        Quiz
      </span>
    </span>
  );

  if (!href) return inner;
  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      {inner}
    </Link>
  );
}
