import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  Volume2,
  VolumeX,
  X,
  CalendarHeart,
  Gift,
  ArrowRight,
  Film,
  Image as ImageIcon,
  Wand2,
} from 'lucide-react';
import type { HolidayGreetingKey, HolidayParticleEffect } from '@cc/core';
import type { HolidayGreetingActive, HolidayGreetingCatalogItem } from '../api';
import { AppleSwitch } from './AppleControls';

const ENABLED_STORAGE_KEY = 'fincal_holiday_welcome_enabled_v1';
const DISMISSED_STORAGE_KEY = 'fincal_holiday_welcome_dismissed_v1';

export function isHolidayGreetingEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(ENABLED_STORAGE_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
  }
}

export function setHolidayGreetingEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
}

export function isHolidayCycleDismissed(cycleId: string): boolean {
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, string>;
    return Boolean(map[cycleId]);
  } catch {
    return false;
  }
}

export function markHolidayCycleDismissed(cycleId: string): void {
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[cycleId] = new Date().toISOString();
    const keys = Object.keys(map);
    if (keys.length > 24) {
      for (const k of keys.slice(0, keys.length - 24)) delete map[k];
    }
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function shouldAllowAutoplayVideo(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false;
  return true;
}

interface HolidayWelcomeModalProps {
  greeting: HolidayGreetingActive;
  workspaceName?: string;
  onClose: (opts: { suppressCycle: boolean }) => void;
}

interface Particle {
  x: number;
  y: number;
  z: number; // 0.2 (far) .. 1.0 (near foreground 3D depth)
  r: number;
  vx: number;
  vy: number;
  phase: number;
  sway: number;
  alpha: number;
  color: string;
  rot: number;
  vrot: number;
  kind: 'dot' | 'petal' | 'lantern' | 'rain';
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  decay: number;
  isStar: boolean;
  rot: number;
  vrot: number;
}

function getEffectPalette(effect: HolidayParticleEffect): string[] {
  switch (effect) {
    case 'snow_aurora':
      return ['#ffffff', '#e0f2fe', '#ffe49e', '#6ee7b7'];
    case 'fireworks':
      return ['#fde047', '#fb7185', '#f97316', '#ffffff', '#60a5fa'];
    case 'lanterns':
      return ['#fde047', '#fb923c', '#f87171', '#fef08a'];
    case 'petals':
      return ['#fbcfe8', '#fda4af', '#f472b6', '#fff1f2'];
    case 'spring_rain':
      return ['#a7f3d0', '#6ee7b7', '#ccfbf1', '#fef08a'];
    case 'maple_glow':
      return ['#fb923c', '#f59e0b', '#fde68a', '#c084fc'];
    case 'starlight':
    default:
      return ['#fef08a', '#e0e7ff', '#93c5fd', '#ffffff'];
  }
}

export function HolidayWelcomeModal({
  greeting,
  workspaceName,
  onClose,
}: HolidayWelcomeModalProps) {
  const { theme, media } = greeting;
  const { palette } = theme;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgPlaneRef = useRef<HTMLDivElement | null>(null);
  const titlePlaneRef = useRef<HTMLDivElement | null>(null);
  const dockPlaneRef = useRef<HTMLDivElement | null>(null);
  const dockSheenRef = useRef<HTMLDivElement | null>(null);
  const sparksRef = useRef<Spark[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pointerTargetRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const [soundEnabled, setSoundEnabled] = useState(false);
  const [blessingOrder, setBlessingOrder] = useState<number[]>(() => {
    const arr = greeting.theme.blessings.map((_, i) => i);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  });
  const [blessingStep, setBlessingStep] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    setVideoReady(false);
    setVideoFailed(false);
    const arr = greeting.theme.blessings.map((_, i) => i);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    setBlessingOrder(arr);
    setBlessingStep(0);
  }, [greeting.key, greeting.theme.blessings]);

  const canPlayVideo = useMemo(
    () =>
      Boolean(
        (media.videoUrl || media.videoWebmUrl) && shouldAllowAutoplayVideo() && !videoFailed
      ),
    [media.videoUrl, media.videoWebmUrl, videoFailed]
  );

  const playChime = useCallback(
    (variant: 'open' | 'gift', forcePlay = false) => {
      if (!soundEnabled && !forcePlay) return;
      try {
        if (!audioCtxRef.current) {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtxRef.current = new Ctx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') ctx.resume();
        const now = ctx.currentTime;
        const notes =
          variant === 'gift'
            ? [659.25, 783.99, 1046.5, 1318.5]
            : [523.25, 659.25, 783.99, 987.77, 1046.5];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const overtone = ctx.createOscillator();
          const gain = ctx.createGain();
          const overGain = ctx.createGain();
          osc.type = 'sine';
          overtone.type = 'triangle';
          osc.frequency.value = freq;
          overtone.frequency.value = freq * 2;
          overGain.gain.value = 0.14;

          const t0 = now + idx * 0.08;
          gain.gain.setValueAtTime(0.0001, t0);
          gain.gain.exponentialRampToValueAtTime(0.065, t0 + 0.018);
          gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.88);

          osc.connect(gain);
          overtone.connect(overGain);
          overGain.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t0);
          overtone.start(t0);
          osc.stop(t0 + 0.92);
          overtone.stop(t0 + 0.92);
        });
      } catch {
        // ignore audio errors
      }
    },
    [soundEnabled]
  );

  const spawnBurst = useCallback(
    (cx: number, cy: number, count = 52) => {
      const colors = getEffectPalette(theme.effect);
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 2.6 + Math.random() * 7.2;
        const dist = 6 + Math.random() * 14;
        sparksRef.current.push({
          x: cx + Math.cos(angle) * dist,
          y: cy + Math.sin(angle) * dist,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.5,
          size: 1.5 + Math.random() * 2.8,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: 1,
          decay: 0.014 + Math.random() * 0.014,
          isStar: Math.random() < 0.58,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.22,
        });
      }
    },
    [theme.effect]
  );

  const handleDismiss = useCallback(
    (celebrate: boolean) => {
      if (closing) return;
      if (celebrate) {
        spawnBurst(window.innerWidth * 0.5, window.innerHeight * 0.45, 76);
        playChime('gift');
      }
      setClosing(true);
      window.setTimeout(() => {
        onClose({ suppressCycle: true });
      }, celebrate ? 340 : 200);
    },
    [closing, onClose, playChime, spawnBurst]
  );

  // Lock page scroll + ESC close
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [handleDismiss]);

  // Lightweight 60fps Loop: Hardware-Friendly 3D Perspective Spring + DPR-1 Fast Canvas Particles
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let W = window.innerWidth;
    let H = window.innerHeight;
    let rafId = 0;
    let sx = 0;
    let sy = 0;
    let lastAppliedSx = Number.NaN;
    let lastAppliedSy = Number.NaN;

    const particles: Particle[] = [];

    const resize = () => {
      // Lock particle canvas to DPR=1 (75% fewer pixels on Retina Macs; soft particles look identical)
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(W));
      canvas.height = Math.max(1, Math.floor(H));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    const seed = () => {
      particles.length = 0;
      const isMobile = W < 640;
      const count = isMobile ? 16 : 28;
      const colors = getEffectPalette(theme.effect);

      for (let i = 0; i < count; i++) {
        const z = 0.25 + Math.random() * 0.75;
        const isLantern = theme.effect === 'lanterns';
        const isRain = theme.effect === 'spring_rain';
        const isPetal = theme.effect === 'petals' || theme.effect === 'maple_glow';
        particles.push({
          x: Math.random() * W,
          y: Math.random() * H,
          z,
          r: isLantern ? 2.2 + z * 3.4 : 0.9 + z * 2.3,
          vx: isRain ? -0.65 * z : (Math.random() - 0.5) * 0.4 * z,
          vy: isLantern
            ? -(0.3 + z * 0.65)
            : isRain
              ? 2.6 + z * 2.6
              : 0.32 + z * 0.95,
          phase: Math.random() * Math.PI * 2,
          sway: 0.35 + Math.random() * 0.75,
          alpha: 0.22 + z * 0.58,
          color: colors[i % colors.length],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.035,
          kind: isLantern ? 'lantern' : isRain ? 'rain' : isPetal ? 'petal' : 'dot',
        });
      }
    };

    const drawStar = (x: number, y: number, r: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * r * 1.9, Math.sin(a) * r * 1.9);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.44, Math.sin(a + Math.PI / 4) * r * 0.44);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    resize();
    seed();

    // Subtle welcome celebratory bursts on open
    const burstTimer = reducedMotion
      ? null
      : window.setTimeout(() => {
          spawnBurst(W * 0.24, H * 0.3, W < 640 ? 18 : 28);
          spawnBurst(W * 0.76, H * 0.3, W < 640 ? 18 : 28);
        }, 380);

    const fireworkInterval =
      !reducedMotion && theme.effect === 'fireworks'
        ? window.setInterval(() => {
            spawnBurst(W * (0.18 + Math.random() * 0.64), H * (0.16 + Math.random() * 0.28), 24);
          }, 3200)
        : null;

    let t = 0;
    const tick = () => {
      ctx.clearRect(0, 0, W, H);
      t += 0.016;

      // Smooth spring 3D parallax (only mutates DOM transforms while actively moving or settling!)
      if (!reducedMotion && W >= 768) {
        const ptr = pointerTargetRef.current;
        const tx = ptr.active ? ptr.x : 0;
        const ty = ptr.active ? ptr.y : 0;
        sx += (tx - sx) * 0.085;
        sy += (ty - sy) * 0.085;

        if (
          Number.isNaN(lastAppliedSx) ||
          Math.abs(sx - lastAppliedSx) > 0.0008 ||
          Math.abs(sy - lastAppliedSy) > 0.0008
        ) {
          lastAppliedSx = sx;
          lastAppliedSy = sy;

          // Plane 0: Pure 2D GPU translate3d on video layer (keeps hardware video overlay plane intact!)
          if (bgPlaneRef.current) {
            bgPlaneRef.current.style.transform = `translate3d(${(-sx * 14).toFixed(2)}px, ${(-sy * 9).toFixed(2)}px, 0) scale(1.035)`;
          }
          // Plane 2a: Cinematic gold-foil headline (true 3D perspective depth)
          if (titlePlaneRef.current) {
            titlePlaneRef.current.style.transform = `translate3d(${(sx * 10).toFixed(2)}px, ${(sy * 6).toFixed(2)}px, 28px) rotateX(${(-sy * 3.0).toFixed(2)}deg) rotateY(${(sx * 4.0).toFixed(2)}deg)`;
          }
          // Plane 2b: Floating 3D Spatial Glass Dock
          if (dockPlaneRef.current) {
            dockPlaneRef.current.style.transform = `translate3d(${(sx * 7).toFixed(2)}px, ${(sy * 4.5).toFixed(2)}px, 18px) rotateX(${(-sy * 3.4).toFixed(2)}deg) rotateY(${(sx * 4.2).toFixed(2)}deg)`;
          }
          if (dockSheenRef.current) {
            const mx = 50 + sx * 36;
            const my = 50 + sy * 36;
            dockSheenRef.current.style.background = `radial-gradient(480px circle at ${mx.toFixed(1)}% ${my.toFixed(1)}%, rgba(255, 236, 179, 0.11), transparent 60%)`;
          }
        }
      }

      // Lightweight depth-parallax ambient particles (zero shadowBlur, zero gradient allocations)
      for (const p of particles) {
        if (!reducedMotion) {
          p.y += p.vy;
          p.x += p.vx + (p.kind === 'rain' ? 0 : Math.sin(t * p.sway + p.phase) * 0.4 * p.z);
          p.rot += p.vrot;
          if (p.vy > 0 && p.y > H + 16) {
            p.y = -12;
            p.x = Math.random() * W;
          }
          if (p.vy < 0 && p.y < -16) {
            p.y = H + 12;
            p.x = Math.random() * W;
          }
          if (p.x > W + 16) p.x = -12;
          if (p.x < -16) p.x = W + 12;
        }
        const dx = p.x + sx * 24 * p.z;
        const dy = p.y + sy * 16 * p.z;
        const shimmer = 0.72 + Math.sin(t * 2.2 + p.phase) * 0.28;
        const alpha = Math.max(0.1, p.alpha * shimmer);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        if (p.kind === 'rain') {
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(dx, dy);
          ctx.lineTo(dx - 2.4, dy + 10 * p.z);
          ctx.stroke();
        } else if (p.kind === 'petal') {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(dx, dy);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.5, p.r * 0.78, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (p.kind === 'lantern') {
          // Fast dual-pass glow without expensive shadowBlur
          ctx.globalAlpha = alpha * 0.22;
          ctx.beginPath();
          ctx.arc(dx, dy, p.r * 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.roundRect(dx - p.r * 0.65, dy - p.r * 0.9, p.r * 1.3, p.r * 1.8, 2.5);
          ctx.fill();
        } else {
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(dx, dy, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Celebratory starburst sparks (fast halo + crisp star, zero shadowBlur)
      const sparks = sparksRef.current;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vx *= 0.98;
        s.vy = s.vy * 0.98 + 0.075;
        s.rot += s.vrot;
        s.life -= s.decay;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = s.color;
        ctx.globalAlpha = Math.max(0, s.life * 0.24);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = Math.max(0, s.life * 0.95);
        if (s.isStar) {
          drawStar(s.x, s.y, s.size, s.rot);
        } else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      if (burstTimer !== null) window.clearTimeout(burstTimer);
      if (fireworkInterval !== null) window.clearInterval(fireworkInterval);
    };
  }, [spawnBurst, theme.effect]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    pointerTargetRef.current = { x: nx, y: ny, active: true };
  };

  const handlePointerLeave = () => {
    pointerTargetRef.current.active = false;
  };

  const handleSkyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    spawnBurst(e.clientX, e.clientY, 46);
    playChime('gift');
  };

  const activeBlessingIdx = blessingOrder[blessingStep % Math.max(1, blessingOrder.length)] ?? 0;
  const currentBlessing = theme.blessings[activeBlessingIdx] ?? theme.blessings[0];
  const [b0, b1, b2, b3] = palette.borderStops;

  const drawNextBlessing = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (blessingStep + 1 >= blessingOrder.length && blessingOrder.length > 1) {
      const lastIdx = activeBlessingIdx;
      const arr = theme.blessings.map((_, i) => i);
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      if (arr[0] === lastIdx && arr.length > 1) {
        [arr[0], arr[1]] = [arr[1], arr[0]];
      }
      setBlessingOrder(arr);
      setBlessingStep(0);
    } else {
      setBlessingStep((s) => s + 1);
    }
    spawnBurst(e.clientX, e.clientY, 42);
    playChime('gift');
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`holiday-stage-enter fixed inset-0 z-[70] overflow-hidden select-none transition-opacity duration-300 ${
        closing ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundColor: palette.bgFrom,
        perspective: '1400px',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fincal-holiday-title"
    >
      {/* LAYER 0: Full-Bleed Edge-to-Edge HD Veo Cinema Backdrop (hardware video plane safe!) */}
      <div
        ref={bgPlaneRef}
        className="absolute inset-[-2%] z-0 will-change-transform"
        style={{ transform: 'translate3d(0, 0, 0) scale(1.035)' }}
      >
        {media.heroUrl ? (
          <img
            src={media.heroUrl}
            alt={`${theme.name}全屏主视觉`}
            className={`w-full h-full object-cover object-center ${
              canPlayVideo && videoReady ? '' : 'holiday-hero-zoom'
            }`}
            draggable={false}
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background: `radial-gradient(ellipse at 50% 35%, ${palette.glowRgba} 0%, ${palette.bgVia} 55%, ${palette.bgFrom} 100%)`,
            }}
          />
        )}

        {canPlayVideo && (
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            poster={media.heroUrl ?? undefined}
            onCanPlay={() => setVideoReady(true)}
            onError={() => setVideoFailed(true)}
            className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-500 ${
              videoReady ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {media.videoWebmUrl && <source src={media.videoWebmUrl} type="video/webm" />}
            {media.videoUrl && <source src={media.videoUrl} type="video/mp4" />}
          </video>
        )}
      </div>

      {/* Atmospheric Cinema Vignette (upper 60%+ crystal-clear unobstructed HD movie!) */}
      <div
        className="absolute inset-0 z-[5] pointer-events-none"
        style={{
          background: `linear-gradient(180deg, rgba(4,8,20,0.44) 0%, rgba(4,8,20,0.04) 20%, rgba(4,8,20,0.02) 54%, ${palette.bgFrom}bf 76%, ${palette.bgFrom}f2 100%)`,
        }}
      />
      <div
        className="absolute inset-0 z-[5] pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 90% 76% at 50% 42%, transparent 52%, rgba(2, 6, 18, 0.48) 100%)',
        }}
      />

      {/* LAYER 1: Lightweight DPR-1 Depth Particle & Click-Firework Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none z-10" />

      {/* LAYER 2 & 3: Interactive Full-Screen Spatial Stage */}
      <div
        onClick={handleSkyClick}
        className="relative z-20 w-full h-[100dvh] flex flex-col justify-between"
        style={{
          paddingTop: 'max(0.875rem, env(safe-area-inset-top, 0px))',
          paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))',
          paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))',
        }}
      >
        {/* Top Spatial Bar: Exact Symmetric 40px Height Left Brand Pill & Right Unified Control Capsule */}
        <header className="w-full max-w-6xl mx-auto flex items-center justify-between gap-2 pointer-events-auto">
          {/* Left: Brand & Edition Pill (with miniature 24px 3D holiday seal) */}
          <div className="h-[40px] inline-flex items-center gap-2 px-3 rounded-full bg-[#070d1d]/74 border border-white/16 shadow-[0_8px_24px_rgba(0,0,0,0.38)] min-w-0 max-w-[58vw] sm:max-w-none box-border">
            {media.crestUrl ? (
              <img
                src={media.crestUrl}
                alt=""
                aria-hidden="true"
                className="w-6 h-6 object-contain shrink-0 select-none"
                draggable={false}
              />
            ) : (
              <span className="text-sm shrink-0">{theme.emoji}</span>
            )}
            <span className="text-xs font-semibold text-amber-100/95 shrink-0 hidden sm:inline">
              财历 FinCal{workspaceName ? ` · ${workspaceName}` : ''}
            </span>
            <span className="text-white/25 hidden sm:inline">|</span>
            <span className="text-[11px] sm:text-xs font-medium tracking-wider text-amber-200/95 truncate">
              {greeting.dateBadgeText}
            </span>
          </div>

          {/* Right: Single Unified Segmented Control Capsule (100% uniform height & visual weight) */}
          <div className="h-[40px] p-[4px] inline-flex items-center gap-0.5 rounded-full bg-[#070d1d]/74 border border-white/16 shadow-[0_8px_24px_rgba(0,0,0,0.38)] shrink-0 box-border">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                spawnBurst(window.innerWidth * 0.3, window.innerHeight * 0.32, 34);
                spawnBurst(window.innerWidth * 0.7, window.innerHeight * 0.3, 34);
                playChime('gift');
              }}
              aria-label="放礼花"
              title="点亮节日礼花"
              className="h-[30px] w-[30px] sm:w-auto sm:px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-amber-100/90 hover:text-white hover:bg-white/12 transition cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="hidden sm:inline">礼花</span>
            </button>

            <span className="w-px h-4 bg-white/15 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playChime('open', true);
              }}
              aria-label={soundEnabled ? '关闭八音盒音效' : '开启八音盒音效'}
              title={soundEnabled ? '八音盒音效：开' : '开启八音盒音效'}
              className={`h-[30px] w-[30px] sm:w-auto sm:px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-medium transition cursor-pointer ${
                soundEnabled
                  ? 'text-amber-200 bg-amber-400/15 hover:bg-amber-400/22'
                  : 'text-slate-200/85 hover:text-white hover:bg-white/12'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? '音效开' : '静音'}</span>
            </button>

            <span className="w-px h-4 bg-white/15 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDismiss(false);
              }}
              aria-label="关闭节日欢迎界面"
              title="关闭 (ESC)"
              className="h-[30px] w-[30px] sm:w-auto sm:px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-200/90 hover:text-white hover:bg-white/14 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
              <span className="hidden sm:inline">关闭</span>
            </button>
          </div>
        </header>

        {/* Center Open Cinema Stage: 100% Unobstructed HD Video Viewport (click anywhere for fireworks!) */}
        <div
          onClick={handleSkyClick}
          className="flex-1 min-h-[24dvh] cursor-pointer"
          aria-hidden="true"
        />

        {/* Lower Spatial Stage: Gold-Foil Cinematic Title + Balanced 3D Perspective Velvet-Glass Dock */}
        <div
          className="w-full max-w-[820px] mx-auto space-y-2.5 sm:space-y-3.5 pointer-events-auto"
          style={{ perspective: '1200px' }}
        >
          {/* Floating Theatrical Title Directly Over Open Cinema Horizon */}
          <div
            ref={titlePlaneRef}
            className="text-center space-y-1 sm:space-y-1.5 px-2 will-change-transform"
          >
            <h2
              id="fincal-holiday-title"
              className="holiday-gold-foil text-[26px] sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-tight"
            >
              {greeting.headline}
            </h2>
            <p className="text-[13px] sm:text-[15px] leading-relaxed text-slate-100/92 max-w-[780px] text-balance mx-auto drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
              {greeting.subtitle}
            </p>
          </div>

          {/* 3D Perspective Floating Spatial Dock (zero repaint conic spin, zero heavy blur lag!) */}
          <div
            ref={dockPlaneRef}
            className="holiday-dock-enter will-change-transform rounded-[22px] sm:rounded-[26px] p-[1px]"
            style={{
              background: `linear-gradient(135deg, ${b0}b8 0%, ${b1}66 36%, ${b2}55 68%, ${b3}b8 100%)`,
              boxShadow: `0 24px 64px -14px rgba(2, 6, 23, 0.85), 0 0 42px -14px ${palette.glowRgba}`,
            }}
          >
            <div
              className="relative rounded-[21px] sm:rounded-[25px] overflow-hidden px-4 py-3.5 sm:px-5 sm:py-4 max-h-[52dvh] sm:max-h-none overflow-y-auto"
              style={{
                background: `linear-gradient(145deg, ${palette.bgFrom}e0 0%, ${palette.bgVia}d4 52%, ${palette.bgTo}e8 100%)`,
                boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.14)',
              }}
            >
              {/* Dynamic Mouse-Tracked Specular Glass Sheen */}
              <div ref={dockSheenRef} className="absolute inset-0 pointer-events-none z-0" />

              <div className="relative z-10 space-y-2.5 sm:space-y-3">
                {/* Tier 1: Full-Width Real-Time Schedule / Tax Rollover Tip */}
                <div className="rounded-xl px-3.5 py-2 text-left bg-white/[0.06] border border-white/12 flex items-start gap-2.5">
                  <CalendarHeart
                    className="w-4 h-4 text-amber-300 shrink-0 mt-0.5"
                    strokeWidth={1.85}
                  />
                  <p className="text-xs leading-relaxed text-slate-100/92">
                    {greeting.businessTip}
                  </p>
                </div>

                {/* Tier 2: Spacious Lucky Fortune + Sleek Compact Primary CTA */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={drawNextBlessing}
                    className="flex-1 min-w-0 group rounded-xl px-3.5 py-2.5 text-left flex items-center gap-3 bg-gradient-to-r from-amber-400/14 via-white/[0.06] to-rose-400/12 hover:from-amber-400/22 hover:via-white/[0.1] hover:to-rose-400/20 border border-amber-300/28 hover:border-amber-300/55 transition cursor-pointer"
                  >
                    <Gift className="w-4 h-4 text-amber-300 shrink-0 group-hover:scale-110 transition-transform" />
                    <div
                      key={`${greeting.key}-${activeBlessingIdx}`}
                      className="min-w-0 flex-1 toast-enter"
                    >
                      <div className="text-xs font-semibold text-amber-200 flex items-center justify-between gap-2">
                        <span className="truncate">{currentBlessing.tag}</span>
                        <span className="text-[11px] font-normal text-amber-200/80 group-hover:text-amber-100 shrink-0">
                          换一签 ↻
                        </span>
                      </div>
                      <div className="text-xs text-slate-100/90 mt-0.5 leading-snug">
                        {currentBlessing.text}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDismiss(true)}
                    className="holiday-cta-shine w-full sm:w-auto sm:shrink-0 h-[40px] sm:h-[44px] px-4 sm:px-5 rounded-xl text-white font-semibold text-[13.5px] tracking-wide whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 transition hover:brightness-110 active:scale-[0.985]"
                    style={{
                      background: `linear-gradient(135deg, ${palette.ctaFrom} 0%, ${palette.ctaVia} 50%, ${palette.ctaTo} 100%)`,
                      boxShadow: `0 8px 22px -6px ${palette.glowRgba}, inset 0 1px 0 rgba(255,238,196,0.5), 0 0 0 1px rgba(255,216,138,0.44)`,
                    }}
                  >
                    <span>{greeting.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                  </button>
                </div>

                {/* Subtle Micro Hint */}
                <div className="text-center text-[11px] text-amber-200/55">
                  点击画面任意处放礼花<span className="hidden sm:inline"> · 按 ESC 退出</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface HolidayGreetingSettingsCardProps {
  catalog: HolidayGreetingCatalogItem[];
  onPreview: (key: HolidayGreetingKey) => void;
  onNotify?: (msg: string) => void;
  className?: string;
}

export function HolidayGreetingSettingsCard({
  catalog,
  onPreview,
  onNotify,
  className = '',
}: HolidayGreetingSettingsCardProps) {
  const [enabled, setEnabled] = useState<boolean>(() => isHolidayGreetingEnabled());

  const handleToggle = (next: boolean) => {
    setEnabled(next);
    setHolidayGreetingEnabled(next);
    onNotify?.(
      next
        ? '已开启国内外节日节前工作日全屏 3D 欢迎界面'
        : '已关闭自动节日欢迎弹窗（仍可手动预览）'
    );
  };

  return (
    <div className={`ios-card p-4 sm:p-5 space-y-3.5 ${className}`.trim()}>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#FF9500] shrink-0" strokeWidth={1.85} />
            <h2 className="text-base font-semibold text-[#1C1C1E]">国内外重大节日全屏迎新</h2>
            <span className="text-xs text-[#8E8E93]">仅当前浏览器生效</span>
          </div>
          <div className="shrink-0">
            <AppleSwitch
              checked={enabled}
              onChange={handleToggle}
              ariaLabel="开启节日全屏迎新"
            />
          </div>
        </div>
        <p className="text-xs text-[#6E6E73] leading-relaxed">
          联动国务院自动同步节假日表与农历/国际节日规则：法定假期仅在
          <strong>放假前最后 2 个工作日</strong>自动展示全屏 3D 透视祝福（放假当天不打扰），非放假国际大节遇周末自动前移至周五工作日。
        </p>
      </div>

      {catalog.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7 gap-2">
          {catalog.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onPreview(item.key)}
              className="group text-left rounded-xl px-3 py-2.5 border border-black/8 bg-[#F9F9FB] hover:bg-white hover:border-[#007AFF]/40 hover:shadow-xs transition cursor-pointer space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[13px] font-medium text-[#1C1C1E] truncate">
                  {item.emoji} {item.name}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium shrink-0">
                  {item.hasVideo ? (
                    <span className="px-1.5 py-0.5 rounded-md bg-purple-500/12 text-purple-700 inline-flex items-center gap-0.5">
                      <Film className="w-2.5 h-2.5" />
                      Veo
                    </span>
                  ) : item.hasCustomArtwork ? (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 inline-flex items-center gap-0.5">
                      <ImageIcon className="w-2.5 h-2.5" />
                      主图
                    </span>
                  ) : (
                    <span className="text-[#8E8E93] group-hover:text-[#007AFF]">预览</span>
                  )}
                </span>
              </div>
              <div className="text-[11px] text-[#6E6E73] truncate tabular-nums">
                触发：{item.triggerDates.map((d) => d.slice(5)).join(' / ') || '自动计算'}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
