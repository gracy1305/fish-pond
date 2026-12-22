"use client";

import { useEffect, useRef, useState } from "react";
import type { Mode, Pond as PondEngine } from "@/lib/pond/engine";

export default function Pond() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<PondEngine | null>(null);
  const [mode, setMode] = useState<Mode>("night");
  const wanted = useRef<Mode>("night");

  useEffect(() => {
    let gone = false;
    const el = canvas.current;
    if (!el) return;
    // Three.js loads after the page itself, so the page never waits for it.
    import("@/lib/pond/engine")
      .then(({ createPond }) =>
        createPond(el, {
          mode: wanted.current,
          still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        }),
      )
      .then((pond) => {
        if (gone) return pond.dispose();
        engine.current = pond;
        pond.setMode(wanted.current);
        pond.start();
        el.dataset.ready = "";
      })
      .catch((error) => console.warn("The pond could not start, showing still water.", error));
    return () => {
      gone = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, []);

  const next: Mode = mode === "night" ? "day" : "night";

  return (
    <div className="pond" data-mode={mode}>
      <canvas ref={canvas} role="img" aria-label="Koi swimming slowly in a quiet pond with lily pads and lotus flowers" />
      <button
        type="button"
        className="test-switch"
        onClick={() => {
          wanted.current = next;
          setMode(next);
          engine.current?.setMode(next);
        }}
      >
        {next === "day" ? "Day" : "Night"}
      </button>
    </div>
  );
}
