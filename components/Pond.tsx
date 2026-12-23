"use client";

import { useEffect, useRef } from "react";
import { openPage } from "@/lib/pond/page";

export default function Pond() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!root.current) return;
    const page = openPage(root.current, { shared: true });
    return () => void page.then(({ close }) => close());
  }, []);

  return (
    <div ref={root} className="pond" data-phase="arriving">
      <canvas role="img" aria-label="Koi swimming slowly in a quiet pond with lily pads and lotus flowers" />
      <div className="words">
        <h1 data-line="question" aria-label="How’s today?" tabIndex={-1}>How<span className="petal">’</span>s <em>today?</em></h1>
        <div className="choices" role="group" aria-label="How’s today?">
          <button type="button" data-line="heavy" data-choice="heavy">heavy</button>
          <button type="button" data-line="okay" data-choice="okay">okay</button>
          <button type="button" data-line="good" data-choice="good">good</button>
        </div>
        <div className="main-links">
          <button type="button" className="golden leave-one">leave a koi for someone</button>
          <button type="button" className="golden read-letters" aria-haspopup="dialog">read letters</button>
        </div>
        <button type="button" className="again" data-line="again">How’s <em>today?</em></button>
        <article className="letter" aria-live="polite">
          <p className="about"></p>
          <blockquote></blockquote>
          <p className="author"></p>
          <p className="title"><cite></cite></p>
          <p className="from"></p>
        </article>
        <div className="buds" role="group" aria-label="Letters in lotus buds">
          <button type="button" aria-label="Open the letter in the first bud" hidden></button>
          <button type="button" aria-label="Open the letter in the second bud" hidden></button>
          <button type="button" aria-label="Open the letter in the third bud" hidden></button>
        </div>
        <div className="links">
          <button type="button" className="open-one">open a letter</button>
          <button type="button" className="another">another one</button>
          <a className="help" href="https://findahelpline.com" target="_blank" rel="noopener noreferrer">if it’s more than a bad day</a>
        </div>
        <button type="button" className="put-away">put the letter away</button>
        <div className="leaving" role="group" aria-label="Leave a koi for someone"></div>
        <p className="found" role="status" tabIndex={-1}></p>
      </div>
      {/* Day or night by hand, only while building. The public site follows the clock. */}
      {process.env.NODE_ENV !== "production" && <button type="button" className="test-switch">Day</button>}
    </div>
  );
}
