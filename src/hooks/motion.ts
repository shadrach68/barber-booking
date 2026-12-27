"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether animation is allowed. The page's <html data-motion="on|off"> is the one switch that both
 * the CSS and the 3D scene follow. It starts from the device's "reduce motion" setting, and the
 * Motion button in the header lets a visitor override it (remembered in localStorage).
 */
const KEY = "motion";
const EVENT = "motionchange";
const QUERY = "(prefers-reduced-motion: reduce)";

/** Inline in <head> so the right state is set before the first paint. */
export const motionInitScript = `(function(){var v;try{v=localStorage.getItem("${KEY}")}catch(e){}if(v!=="on"&&v!=="off")v=matchMedia("${QUERY}").matches?"off":"on";document.documentElement.dataset.motion=v})()`;

const isOff = () => document.documentElement.dataset.motion === "off";

function subscribe(onChange: () => void) {
  const system = window.matchMedia(QUERY);
  const onSystem = () => {
    let chosen: string | null = null;
    try { chosen = localStorage.getItem(KEY); } catch { /* storage blocked */ }
    if (!chosen) document.documentElement.dataset.motion = system.matches ? "off" : "on"; // follow the device until the visitor chooses
    onChange();
  };
  system.addEventListener("change", onSystem);
  window.addEventListener(EVENT, onChange);
  return () => { system.removeEventListener("change", onSystem); window.removeEventListener(EVENT, onChange); };
}

export function setMotion(on: boolean) {
  document.documentElement.dataset.motion = on ? "on" : "off";
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* private mode: applies until the tab closes */ }
  window.dispatchEvent(new Event(EVENT));
}

/** True when animation should be off. Server render and first paint assume "on"; the head script corrects it before paint. */
export const useMotionOff = () => useSyncExternalStore(subscribe, isOff, () => false);
