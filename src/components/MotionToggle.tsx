"use client";

import { Pause, Play } from "lucide-react";
import { setMotion, useMotionOff } from "@/hooks/motion";

export function MotionToggle() {
  const off = useMotionOff();
  return (
    <button type="button" onClick={() => setMotion(off)} aria-pressed={!off} aria-label={`Motion ${off ? "off" : "on"}`} title={off ? "Turn animation on" : "Turn animation off"}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-cream/20 px-3.5 text-[13px] text-cream/85 transition-colors hover:border-brass hover:text-cream">
      {off ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5 text-brass" aria-hidden />}
      <span className="hidden whitespace-nowrap sm:inline">Motion {off ? "off" : "on"}</span>
    </button>
  );
}
