"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { useMotionOff } from "@/hooks/motion";

const BarberScene = dynamic(() => import("./BarberScene"), { ssr: false });

/** The plain striped pole: shown while the 3D loads, and for good if 3D isn't suitable for this device. */
function FlatPole({ hidden }: { hidden: boolean }) {
  return (
    <div className={`absolute inset-0 transition-opacity duration-1000 ${hidden ? "opacity-0" : "opacity-100"}`}>
      <div className="pole absolute right-[8%] top-0 hidden h-full w-14 opacity-90 md:block" />
    </div>
  );
}

class SceneBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function assess() {
  // `?scene3d=force` skips the software-renderer check so the scene can be tested on machines without a GPU.
  const force = new URLSearchParams(location.search).get("scene3d") === "force";
  const probe = document.createElement("canvas");
  const gl = probe.getContext("webgl2", { failIfMajorPerformanceCaveat: !force });
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  // Software-rendered WebGL would crawl at a few frames per second, so refuse it.
  const software = !force && !!info && /swiftshader|llvmpipe|software/i.test(String(gl?.getParameter(info.UNMASKED_RENDERER_WEBGL)));
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const lowPower = matchMedia("(max-width: 767px), (pointer: coarse)").matches || (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || !!nav.connection?.saveData;
  return { webgl: !!gl && !software, lowPower };
}

export function BarberHero() {
  const box = useRef<HTMLDivElement>(null);
  const reduced = useMotionOff();
  const [device, setDevice] = useState<{ webgl: boolean; lowPower: boolean } | null>(null);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    // Wait until the page has painted before loading three.js.
    const run = () => setDevice(assess());
    const idle = window.requestIdleCallback?.(run, { timeout: 1200 });
    const timer = idle === undefined ? window.setTimeout(run, 200) : undefined;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting)); // stop drawing when scrolled past
    if (box.current) observer.observe(box.current);
    return () => { if (idle !== undefined) window.cancelIdleCallback(idle); clearTimeout(timer); observer.disconnect(); };
  }, []);

  return (
    <div ref={box} aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <FlatPole hidden={ready} />
      {device?.webgl && !gaveUp && (
        <SceneBoundary onError={() => setReady(false)}>
          <div className={`absolute inset-0 opacity-0 transition-opacity duration-1000 ${ready ? "!opacity-40 md:!opacity-100" : ""}`}>
            <BarberScene lowPower={device.lowPower} reduced={reduced} visible={visible} onReady={() => setReady(true)} onGiveUp={() => { setGaveUp(true); setReady(false); }} />
          </div>
        </SceneBoundary>
      )}
    </div>
  );
}
