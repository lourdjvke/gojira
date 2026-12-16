import React, { useEffect, useRef, useState } from 'react';
import type { DynamicIslandPayload } from '../types/gojira';
import { triggerHaptic } from '../services/machBridge';

interface WebDynamicIslandProps {
  payload: DynamicIslandPayload | null;
  onDismiss: () => void;
  onSendReply: (threadId: string, peerId: string, text: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}

class SpringValue {
  x: number;
  t: number;
  v = 0;
  k: number;
  d: number;
  constructor(initial: number, k: number, d: number) {
    this.x = this.t = initial;
    this.k = k;
    this.d = d;
  }
  step(h: number) {
    this.v += ((this.t - this.x) * this.k - this.v * this.d) * h;
    this.x += this.v * h;
  }
}

export const WebDynamicIsland: React.FC<WebDynamicIslandProps> = ({
  payload,
  onDismiss,
  onSendReply,
  onOpenThread,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sentBadge, setSentBadge] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const gooRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const islRef = useRef<HTMLDivElement>(null);
  const springsRef = useRef<{
    W: SpringValue;
    H: SpringValue;
    R: SpringValue;
    bl: SpringValue[];
  } | null>(null);

  useEffect(() => {
    setExpanded(false);
    setReplyText('');
    setSentBadge(false);
  }, [payload?.id]);

  // Spring physics + SVG Goo loop adapted from Mach UI lg-island-live-activities
  useEffect(() => {
    if (!payload) return;
    const stageEl = stageRef.current;
    const gooEl = gooRef.current;
    const bgEl = bgRef.current;
    const islEl = islRef.current;
    if (!stageEl || !gooEl || !bgEl || !islEl) return;

    const W = new SpringValue(26, 300, 16);
    const H = new SpringValue(26, 250, 14);
    const R = new SpringValue(13, 300, 19);
    const bl = [0, 1, 2].map(() => new SpringValue(-11, 170, 11));
    springsRef.current = { W, H, R, bl };

    const blobs = bl.map(() => gooEl.appendChild(document.createElement('i')));
    gooEl.classList.remove('off');

    const targetW = Math.min(352, (stageEl.clientWidth || 380) - 20);
    W.t = expanded ? targetW : 262;
    H.t = expanded ? 174 : 48;
    R.t = expanded ? 28 : 24;
    bl[0].v += 420;
    bl[1].v += 420;
    bl[2].v += 520;

    let raf = 0;
    let last = performance.now();
    let destroyed = false;

    const loop = (t: number) => {
      if (destroyed) return;
      const dt = Math.min(0.032, (t - last) / 1000);
      last = t;
      for (let i = 0; i < 3; i++) {
        W.step(dt / 3);
        H.step(dt / 3);
        R.step(dt / 3);
        bl.forEach((b) => b.step(dt / 3));
      }
      const w = Math.max(26, W.x);
      const h = Math.max(26, H.x);
      const r = Math.min(Math.max(R.x, 0), h / 2, w / 2);
      const rectStyle = `width:${w}px;height:${h}px;border-radius:${r}px`;
      const cx = (stageEl.clientWidth || 380) / 2;

      islEl.style.width = `${w}px`;
      islEl.style.height = `${h}px`;
      islEl.style.borderRadius = `${r}px`;
      bgEl.style.cssText = rectStyle;
      blobs[0].style.cssText = `left:${cx - w / 2 - 10 - bl[0].x}px;top:${8 + h / 2 - 10}px`;
      blobs[1].style.cssText = `left:${cx + w / 2 - 10 + bl[1].x}px;top:${8 + h / 2 - 10}px`;
      blobs[2].style.cssText = `left:${cx - 10}px;top:${8 + h - 10 + bl[2].x}px`;

      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      blobs.forEach((b) => b.remove());
    };
  }, [payload?.id]);

  // Animate resize when toggled between compact & expanded reply
  useEffect(() => {
    const s = springsRef.current;
    const stageEl = stageRef.current;
    if (!s || !stageEl) return;
    const maxW = Math.min(352, (stageEl.clientWidth || 380) - 20);
    s.W.t = expanded ? maxW : 262;
    s.H.t = expanded ? 174 : 48;
    s.R.t = expanded ? 28 : 24;
    s.bl[0].v += 360;
    s.bl[1].v += 360;
    s.bl[2].v += expanded ? 480 : 220;
  }, [expanded]);

  if (!payload) return null;

  const submit = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    triggerHaptic('medium');
    setSentBadge(true);
    await onSendReply(payload.threadId, payload.peerId, clean);
    setTimeout(() => {
      onDismiss();
    }, 800);
  };

  const initial = (payload.peerName || 'G').charAt(0).toUpperCase();

  return (
    <div className="di-stage" ref={stageRef}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <filter id="di-goo-gojira" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="7" />
          <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -10" />
        </filter>
      </svg>

      <div className="di-goo" ref={gooRef} style={{ filter: 'url(#di-goo-gojira)' }}>
        <div className="di-bg" ref={bgRef} />
      </div>

      <div
        className="di-isl"
        ref={islRef}
        role="region"
        aria-label="GoJiRa Dynamic Island Reply"
        style={{ background: '#141110' }}
      >
        {!expanded ? (
          <div
            onClick={() => {
              triggerHaptic('light');
              setExpanded(true);
            }}
            className="h-full px-3 flex items-center justify-between gap-2.5 cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold text-white shrink-0"
                style={{ backgroundColor: payload.avatarColor || '#8f4a43' }}
              >
                {initial}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#fffaf9] truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#32d74b] animate-pulse shrink-0" />
                  <span className="truncate">{payload.peerName}</span>
                </div>
                <div className="text-[11px] text-[#cbb8b6] truncate">{payload.text}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerHaptic('light');
                setExpanded(true);
              }}
              className="px-2.5 py-1 rounded-full bg-[#fadad6] text-[#2c1513] text-[11px] font-semibold shrink-0"
            >
              Reply
            </button>
          </div>
        ) : (
          <div className="h-full p-3.5 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2">
              <div
                className="flex items-center gap-2.5 min-w-0 cursor-pointer"
                onClick={() => {
                  onOpenThread(payload.threadId);
                  onDismiss();
                }}
              >
                <div
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[14px] font-bold text-white shrink-0"
                  style={{ backgroundColor: payload.avatarColor || '#8f4a43' }}
                >
                  {initial}
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold text-[#fffaf9] truncate">
                    {payload.peerName}
                  </div>
                  <div className="text-[11.5px] text-[#cbb8b6] truncate max-w-[200px]">
                    {payload.text}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onOpenThread(payload.threadId);
                    onDismiss();
                  }}
                  title="Open thread"
                  className="w-7 h-7 rounded-full bg-white/12 text-[#fffaf9] text-[12px] flex items-center justify-center"
                >
                  ↗
                </button>
                <button
                  type="button"
                  onClick={onDismiss}
                  title="Dismiss"
                  className="w-7 h-7 rounded-full bg-white/12 text-[#fffaf9] text-[12px] flex items-center justify-center"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
              {['Got it 👍', 'On my way!', 'Call shortly'].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submit(q)}
                  className="px-2.5 py-1 rounded-full bg-[#fadad6]/15 text-[#fadad6] text-[11px] font-medium whitespace-nowrap active:scale-95"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                submit(replyText);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={`Reply to ${payload.peerName}...`}
                autoFocus
                className="flex-1 min-w-0 px-3 py-2 rounded-full bg-white/10 border border-white/15 text-[#fffaf9] placeholder-[#a79290] text-[12.5px] outline-none"
              />
              <button
                type="submit"
                className={`px-3.5 py-2 rounded-full text-[12px] font-semibold shrink-0 transition-colors ${
                  sentBadge
                    ? 'bg-[#32d74b] text-[#052611]'
                    : 'bg-[#fadad6] text-[#2c1513]'
                }`}
              >
                {sentBadge ? 'Sent ✓' : 'Send'}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
