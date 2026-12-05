import React, { useState } from "react";

import { reduced, useAutoStep, useInView, useTilt } from "../motion";
import SCREENS from "../../../assets/site/screens";

// The system from the inside, and the only part of the site with real screens (assets/site/screens.js): tabs that change by themselves
// (with a bar of the time left) and the screen of each one, in a frame that leans toward the mouse. On a phone the tabs scroll sideways.

const SHOTS = SCREENS.map((x) => [x.title, x.caption, x.src, x.alt]);
const SHOT_MS = 6000;

const Gallery = () => {
  const [ref, inView] = useInView(0.25);
  const [hold, setHold] = useState(false);
  const [on, go] = useAutoStep(SHOTS.length, SHOT_MS, inView && !hold);
  const tilt = useTilt(5);
  const still = reduced();
  return (
    <section id="produto" className="sl-gal-sec" ref={ref}>
      <div className="st-wrap">
        <div className="sl-rv sl-head">
          <span className="sl-eb">Por dentro</span>
          <h2 className="sl-h2">Do primeiro contato à matrícula, na mesma tela</h2>
        </div>
        <div className="sl-tabs" role="tablist" aria-label="Telas do sistema">
          {SHOTS.map(([t], k) => (
            <button key={t} type="button" role="tab" id={`sl-tab-${k}`} aria-selected={on === k} aria-controls="sl-gal-panel" className={`sl-tab ${on === k ? "on" : ""}`} onClick={() => go(k)}>
              {t}
              <span className="sl-tab-bar" aria-hidden="true">{on === k && <i key={on} style={{ animationDuration: `${SHOT_MS}ms`, animationPlayState: hold || !inView ? "paused" : undefined, ...(still ? { width: "100%" } : {}) }} />}</span>
            </button>
          ))}
        </div>
        <div className="sl-gal sl-rv" id="sl-gal-panel" role="tabpanel" aria-labelledby={`sl-tab-${on}`} onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
          <div className="sl-gal-frame" {...tilt}>
            <div className="sl-gal-bar" aria-hidden="true"><i /><i /><i /><span>{SHOTS[on][0]}</span></div>
            <div className="sl-gal-imgs">
              {SHOTS.map(([t, , src, alt], k) => <img key={t} src={src} alt={alt} className={on === k ? "on" : ""} aria-hidden={on !== k} loading={k ? "lazy" : "eager"} />)}
            </div>
          </div>
          <p className="sl-gal-cap">{SHOTS[on][1]}</p>
        </div>
      </div>
    </section>
  );
};

export default Gallery;
