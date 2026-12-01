import { renewMediaElement } from "../../services/media-access";
import React, { useEffect, useRef, useState } from "react";
import { makeStyles, useTheme } from "@material-ui/core/styles";
import { Play, Pause, Mic, Headphones, Download } from "lucide-react";
import { wa } from "../chat/chatTheme";

// A voice note or an audio file drawn like WhatsApp's: the picture of who sent it (with a microphone for voice notes), a round
// play button, a bar that can be clicked or dragged, the time under it and the speed (1x, 1,5x, 2x). It never plays by itself.
const LS_NAME = "audioMessageRate";
const RATES = [1, 1.5, 2];

const readRate = () => {
  try {
    const v = parseFloat(localStorage.getItem(LS_NAME) || "1");
    return RATES.includes(v) ? v : 1;
  } catch (e) {
    return 1;
  }
};

const mmss = (s) => {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const t = Math.floor(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

// The waveform of the audio, as on WhatsApp: read once when the message shows on the screen, kept for the session. When the browser
// cannot read the file (an expired link, a format it does not decode), the plain bar stays.
const BARS = 40;
const waves = new Map();
const readWave = (url) => {
  if (!url) return Promise.resolve(null);
  if (waves.has(url)) return waves.get(url);
  const job = (async () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx || !window.fetch) return null;
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const ctx = new Ctx();
    try {
      const audio = await new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(buf, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      });
      const data = audio.getChannelData(0);
      const step = Math.max(1, Math.floor(data.length / BARS));
      const peaks = [];
      for (let i = 0; i < BARS; i += 1) {
        let sum = 0;
        const start = i * step;
        const end = Math.min(data.length, start + step);
        for (let j = start; j < end; j += 1) sum += data[j] * data[j];
        peaks.push(Math.sqrt(sum / Math.max(1, end - start)));
      }
      const max = Math.max(...peaks) || 1;
      return peaks.map((v) => Math.max(0.12, v / max));
    } finally {
      if (ctx.close) ctx.close().catch(() => undefined);
    }
  })().catch(() => null);
  waves.set(url, job);
  return job;
};

const useStyles = makeStyles((theme) => {
  const c = wa(theme);
  const dark = theme.palette.type === "dark";
  return {
    root: { width: 300, maxWidth: "100%", boxSizing: "border-box", padding: "2px 0 0", userSelect: "none" },
    row: { display: "flex", alignItems: "center", gap: 8 },
    avatarBox: { position: "relative", flex: "none", width: 46, height: 46 },
    avatar: {
      width: 46, height: 46, borderRadius: "50%", objectFit: "cover", display: "grid", placeItems: "center",
      fontSize: 15, fontWeight: 700, color: "#fff", background: dark ? "#6b7c85" : "#a0aeb6", overflow: "hidden",
    },
    badge: { position: "absolute", right: -3, bottom: -1, display: "grid", placeItems: "center", color: c.accent, filter: `drop-shadow(0 0 1.5px ${dark ? "#000" : "#fff"})` },
    rate: {
      flex: "none", width: 46, height: 26, borderRadius: 13, border: 0, cursor: "pointer", font: "inherit", fontSize: 13, fontWeight: 700,
      color: "#fff", background: dark ? "rgba(255,255,255,.28)" : "rgba(11,20,26,.38)", padding: 0,
    },
    play: {
      flex: "none", width: 34, height: 34, border: 0, padding: 0, borderRadius: "50%", cursor: "pointer", display: "grid", placeItems: "center",
      color: c.textSecondary, background: "transparent", "&:hover": { color: c.text }, "&:focus-visible": { outline: `2px solid ${c.accent}` },
      "&[disabled]": { opacity: 0.5, cursor: "default" },
    },
    track: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", position: "relative", paddingTop: 20 },
    range: {
      WebkitAppearance: "none", appearance: "none", display: "block", width: "100%", height: 4, margin: 0, borderRadius: 2, cursor: "pointer",
      outline: "none", background: "transparent",
      "&::-webkit-slider-thumb": { WebkitAppearance: "none", width: 13, height: 13, borderRadius: "50%", background: c.tick, border: 0, marginTop: 0 },
      "&::-moz-range-thumb": { width: 13, height: 13, borderRadius: "50%", background: c.tick, border: 0 },
      "&:focus-visible": { outline: `2px solid ${c.accent}`, outlineOffset: 4 },
      "&[disabled]": { cursor: "default" },
    },
    wave: { position: "absolute", left: 0, right: 0, top: 0, height: 24, display: "flex", alignItems: "center", gap: 2, pointerEvents: "none" },
    waveBar: { flex: 1, minWidth: 2, borderRadius: 2 },
    // the bar stays (seek and keyboard) on top of the waveform, invisible
    rangeOverWave: { position: "relative", zIndex: 1, height: 22, marginTop: -18, opacity: 0, background: "transparent !important" },
    under: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 18, marginTop: 4 },
    time: { fontSize: 12, lineHeight: "15px", color: c.textSecondary, fontVariantNumeric: "tabular-nums" },
    // the time of the message and the ticks: given by the conversation, on the same line as the length of the audio
    meta: { display: "inline-flex", alignItems: "center", "& > *": { float: "none !important", margin: "0 !important" } },
    dl: { display: "inline-grid", placeItems: "center", color: c.textSecondary, opacity: 0.8, "&:hover": { opacity: 1 } },
    failed: { fontSize: 12.5, color: c.textSecondary },
  };
});

export default function Audio({ url, fromMe, avatarUrl, initials, avatarColor, meta }) {
  const classes = useStyles();
  const theme = useTheme();
  const c = wa(theme);
  const audioRef = useRef(null);
  const [rate, setRate] = useState(readRate);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [failed, setFailed] = useState(false);
  const [picOk, setPicOk] = useState(true);
  const [wave, setWave] = useState(null);
  const rootRef = useRef(null);
  const voice = /\.(ogg|opus|oga)(\?|#|$)/i.test(String(url || "")) || !/\.(mp3|m4a|aac|wav|flac)(\?|#|$)/i.test(String(url || ""));

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
    try { localStorage.setItem(LS_NAME, String(rate)); } catch (e) { /* storage blocked */ }
  }, [rate]);

  // the waveform is read when the message comes into view (a long conversation does not download every audio at once)
  useEffect(() => {
    let alive = true;
    const el = rootRef.current;
    if (!url || !el) return undefined;
    const load = () => readWave(url).then((w) => { if (alive && w) setWave(w); });
    if (typeof IntersectionObserver === "undefined") { load(); return () => { alive = false; }; }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    });
    io.observe(el);
    return () => { alive = false; io.disconnect(); };
  }, [url]);

  // only one audio of the conversation plays at a time (as on WhatsApp)
  useEffect(() => {
    const onOther = (e) => {
      const el = audioRef.current;
      if (el && e.detail !== el && !el.paused) el.pause();
    };
    window.addEventListener("chat-audio-play", onOther);
    return () => window.removeEventListener("chat-audio-play", onOther);
  }, []);

  const onMeta = () => {
    const el = audioRef.current;
    if (!el) return;
    // voice notes recorded by browsers often have no length until read to the end: ask the browser to find it
    if (!Number.isFinite(el.duration)) {
      const fix = () => {
        el.removeEventListener("durationchange", fix);
        if (Number.isFinite(el.duration)) { setDuration(el.duration); el.currentTime = 0; }
      };
      el.addEventListener("durationchange", fix);
      try { el.currentTime = 1e7; } catch (e) { /* not seekable yet */ }
      return;
    }
    setDuration(el.duration);
  };

  const toggle = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) { el.pause(); return; }
    el.playbackRate = rate;
    try {
      window.dispatchEvent(new CustomEvent("chat-audio-play", { detail: el }));
      await el.play();
    } catch (err) {
      // the link may have expired: renew it and try once more
      try {
        await renewMediaElement({ currentTarget: el });
        el.playbackRate = rate;
        await el.play();
      } catch (e2) {
        setFailed(true);
      }
    }
  };

  const seek = (e) => {
    const value = Number(e.target.value);
    const el = audioRef.current;
    if (el && Number.isFinite(value)) { el.currentTime = value; setCurrent(value); }
  };

  const nextRate = () => setRate((r) => RATES[(RATES.indexOf(r) + 1) % RATES.length]);

  const shown = playing || current > 0 ? current : duration;
  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;
  const filled = c.tick;
  const rest = theme.palette.type === "dark" ? "rgba(233,237,239,.25)" : "rgba(11,20,26,.18)";

  const avatar = (
    <span className={classes.avatarBox} aria-hidden="true">
      {avatarUrl && picOk
        ? <img className={classes.avatar} src={avatarUrl} alt="" loading="lazy" onError={() => setPicOk(false)} />
        : <span className={classes.avatar} style={avatarColor ? { background: avatarColor } : undefined}>{initials || (voice ? <Mic size={22} weight="fill" /> : <Headphones size={22} />)}</span>}
      {(initials || (avatarUrl && picOk)) && (
        <span className={classes.badge}>{voice ? <Mic size={18} weight="fill" /> : <Headphones size={18} weight="fill" />}</span>
      )}
    </span>
  );

  return (
    <div className={classes.root} ref={rootRef}>
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onError={renewMediaElement}
        onLoadedMetadata={onMeta}
        onDurationChange={() => { const el = audioRef.current; if (el && Number.isFinite(el.duration)) setDuration(el.duration); }}
        onTimeUpdate={() => { const el = audioRef.current; if (el) setCurrent(el.currentTime); }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setCurrent(0); }}
        style={{ display: "none" }}
      />
      <div className={classes.row}>
        {/* the speed sits where the picture is while it plays, as on WhatsApp */}
        {!fromMe && (playing ? <button type="button" className={classes.rate} onClick={nextRate} aria-label={`Velocidade ${rate}x`}>{String(rate).replace(".", ",")}x</button> : avatar)}
        <button type="button" className={classes.play} onClick={toggle} disabled={failed} aria-label={playing ? "Pausar" : "Ouvir"}>
          {playing ? <Pause size={26} weight="fill" /> : <Play size={26} weight="fill" />}
        </button>
        <div className={classes.track}>
          {wave && (
            <div className={classes.wave} aria-hidden="true">
              {wave.map((h, i) => (
                <span key={i} className={classes.waveBar} style={{ height: `${Math.round(h * 100)}%`, background: (i + 0.5) / wave.length * 100 <= pct ? filled : rest }} />
              ))}
            </div>
          )}
          <input
            type="range"
            className={`${classes.range}${wave ? ` ${classes.rangeOverWave}` : ""}`}
            min={0}
            max={duration || 0}
            step="any"
            value={Math.min(current, duration || 0)}
            onChange={seek}
            disabled={!duration || failed}
            aria-label="Posição do áudio"
            aria-valuetext={`${mmss(current)} de ${mmss(duration)}`}
            style={wave ? undefined : { background: `linear-gradient(to right, ${filled} ${pct}%, ${rest} ${pct}%)` }}
          />
          <div className={classes.under}>
            {failed
              ? <span className={classes.failed}>Não foi possível tocar o áudio</span>
              : <span className={classes.time}>{mmss(shown)}</span>}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {url && (
                <a className={classes.dl} href={url} download target="_blank" rel="noopener noreferrer" aria-label="Baixar o áudio" title="Baixar o áudio">
                  <Download size={15} />
                </a>
              )}
              {meta && <span className={classes.meta}>{meta}</span>}
            </span>
          </div>
        </div>
        {fromMe && (playing ? <button type="button" className={classes.rate} onClick={nextRate} aria-label={`Velocidade ${rate}x`}>{String(rate).replace(".", ",")}x</button> : avatar)}
      </div>
    </div>
  );
}
