"use client";

import { useEffect, useRef } from "react";
import {
  BunkaiPlayer,
  type BunkaiPlayerElement,
  type BunkaiPlayerOptions,
} from "bunkai-player";

export interface VideoPlayerProps extends BunkaiPlayerOptions {
  onMilestone?: (percent: number, currentTime: number) => void;
  onEpisodeSelect?: (prefix: string, src: string) => void;
}

export function BunkaiVideoPlayer({
  onMilestone,
  onEpisodeSelect,
  ...opts
}: VideoPlayerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<BunkaiPlayerElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const el = BunkaiPlayer.mount(hostRef.current, opts);
    playerRef.current = el;

    const handleMilestone = (ev: Event) => {
      const detail = (ev as CustomEvent<{ percent: number; currentTime: number }>).detail;
      onMilestone?.(detail.percent, detail.currentTime);
    };
    const handleEpisode = (ev: Event) => {
      const detail = (ev as CustomEvent<{ prefix: string; src: string }>).detail;
      onEpisodeSelect?.(detail.prefix, detail.src);
    };

    el.addEventListener("bunkai:milestone", handleMilestone);
    el.addEventListener("bunkai:episode-select", handleEpisode);
    return () => {
      el.removeEventListener("bunkai:milestone", handleMilestone);
      el.removeEventListener("bunkai:episode-select", handleEpisode);
    };
  }, [opts.src, opts.epKey, opts.gatewayToken]);

  return <div ref={hostRef} style={{ width: "100%" }} />;
}
