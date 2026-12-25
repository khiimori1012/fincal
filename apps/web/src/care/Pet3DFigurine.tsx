import { useEffect, useState } from 'react';
import { CARE_PERSONAS } from './careCopy';
import type { CarePersonaId, CarePetExpr, CarePetMood } from './types';

export function resolvePetExpr(mood: CarePetMood): CarePetExpr {
  if (mood === 'celebrate' || mood === 'trophy' || mood === 'offwork') {
    return 'celebrate';
  }
  if (mood === 'overtime' || mood === 'comfort') {
    return 'overtime';
  }
  return 'idle';
}

export function getPetAssetUrl(persona: CarePersonaId, expr: CarePetExpr): string {
  return `/pets/${persona}_${expr}.webp`;
}

interface Pet3DFigurineProps {
  persona: CarePersonaId;
  mood?: CarePetMood;
  size?: number;
  motionEnabled?: boolean;
  burstAnim?: '' | 'squish' | 'fluster';
  className?: string;
}

export function Pet3DFigurine({
  persona,
  mood = 'idle',
  size = 76,
  motionEnabled = true,
  burstAnim = '',
  className = '',
}: Pet3DFigurineProps) {
  const meta = CARE_PERSONAS[persona];
  const expr = resolvePetExpr(mood);
  const src = getPetAssetUrl(persona, expr);

  let imgAnimClass = '';
  let shadowAnimClass = '';
  if (motionEnabled) {
    if (burstAnim === 'squish') {
      imgAnimClass = 'care-anim-squish';
    } else if (burstAnim === 'fluster' || mood === 'fluster') {
      imgAnimClass = 'care-anim-fluster';
    } else if (mood === 'celebrate' || mood === 'trophy') {
      if (persona === 'quirky') {
        imgAnimClass = 'care-anim-crazy';
        shadowAnimClass = 'care-anim-shadow-hop';
      } else if (persona === 'cool') {
        imgAnimClass = 'care-anim-cool';
      } else {
        imgAnimClass = 'care-anim-hop';
        shadowAnimClass = 'care-anim-shadow-hop';
      }
    } else if (mood === 'offwork') {
      imgAnimClass = 'care-anim-wave';
    } else if (mood === 'overtime' || mood === 'comfort') {
      imgAnimClass = 'care-anim-cozy';
    } else {
      imgAnimClass = 'care-anim-breathe';
      shadowAnimClass = 'care-anim-shadow-breathe';
    }
  }

  const crownW = Math.max(24, Math.round(size * 0.34));

  return (
    <div
      className={`care-fig-stage shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      {/* Subtle ambient light aura behind the transparent 3D figurine */}
      {mood === 'overtime' && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-1 rounded-full ${motionEnabled ? 'care-anim-aura' : ''}`}
          style={{
            background:
              'radial-gradient(circle, rgba(251,191,36,0.38) 0%, rgba(251,191,36,0) 72%)',
          }}
        />
      )}
      {(mood === 'celebrate' || mood === 'trophy') && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-full ${motionEnabled ? 'care-anim-aura' : ''}`}
          style={{
            background: `radial-gradient(circle, ${meta.auraColor} 0%, transparent 72%)`,
          }}
        />
      )}
      {mood === 'offwork' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(251,146,60,0.24) 0%, transparent 72%)',
          }}
        />
      )}

      {/* Grounded soft elliptical 3D shadow (replaces expensive per-frame filter: drop-shadow) */}
      <div aria-hidden="true" className={`care-fig-shadow ${shadowAnimClass}`} />

      {/* 3D Transparent WebP Figurine */}
      <img
        key={`${persona}-${expr}-${burstAnim}`}
        src={src}
        alt={meta.petName}
        width={size}
        height={size}
        draggable={false}
        className={`care-fig-img relative z-10 w-full h-full ${imgAnimClass}`}
      />

      {/* Scene Overlay Accents (Pure Vector, Zero Emoji) */}
      {mood === 'trophy' && (
        <svg
          aria-hidden="true"
          width={crownW}
          height={Math.round(crownW * 0.72)}
          viewBox="0 0 36 26"
          className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 ${motionEnabled ? 'care-anim-crown' : ''}`}
        >
          <path
            d="M4 22L2 7l10 6 6-10 6 10 10-6-2 15H4Z"
            fill="#FBBF24"
            stroke="#B45309"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="3.5" r="2.2" fill="#FEF9C3" />
          <circle cx="3" cy="6.5" r="1.8" fill="#FEF9C3" />
          <circle cx="33" cy="6.5" r="1.8" fill="#FEF9C3" />
        </svg>
      )}

      {mood === 'offwork' && persona === 'quirky' && motionEnabled && (
        <svg
          aria-hidden="true"
          width="22"
          height="32"
          viewBox="0 0 24 36"
          className="pointer-events-none absolute -left-2.5 top-1/2 -translate-y-1/2 z-20 care-anim-speed"
        >
          <path
            d="M4 8h14M1 18h16M6 28h12"
            stroke="#F97316"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      )}

      {mood === 'overtime' && (
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          className="pointer-events-none absolute -top-0.5 right-0 z-20"
        >
          <path
            d="M14.5 3.5a8 8 0 1 0 6 11.2A6.5 6.5 0 1 1 14.5 3.5Z"
            fill="#FDE047"
            stroke="#D97706"
            strokeWidth="1.4"
          />
        </svg>
      )}

      {mood === 'celebrate' && persona === 'cool' && motionEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full z-20"
        >
          <div className="w-4 h-full bg-white/70 care-anim-sheen" />
        </div>
      )}
    </div>
  );
}

// ---------------- Ephemeral Pure-Vector Particle Bursts (Auto-Unmount) ----------------

interface EphemeralBurstProps {
  persona: CarePersonaId;
  burstKey: number;
  variant: 'celebrate' | 'poke' | 'ribbon';
  enabled: boolean;
}

export function CareEphemeralParticles({
  persona,
  burstKey,
  variant,
  enabled,
}: EphemeralBurstProps) {
  const [visible, setVisible] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const ttl = variant === 'ribbon' ? 2400 : variant === 'poke' ? 950 : 1250;
    const timer = window.setTimeout(() => setVisible(false), ttl);
    return () => window.clearTimeout(timer);
  }, [burstKey, enabled, variant]);

  if (!visible) return null;
  const meta = CARE_PERSONAS[persona];

  if (variant === 'poke') {
    const coords = [
      { px: -22, py: -28 },
      { px: 0, py: -36 },
      { px: 22, py: -26 },
    ];
    return (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
        {coords.map((c, idx) => {
          const color = meta.particleColors[idx % meta.particleColors.length];
          return (
            <svg
              key={idx}
              width="14"
              height="14"
              viewBox="0 0 14 14"
              className="absolute left-1/2 top-0 -ml-1.5"
              style={
                {
                  '--care-px': `${c.px}px`,
                  '--care-py': `${c.py}px`,
                  animation: `care-poke-float 0.85s ease-out ${idx * 0.06}s 1 both`,
                } as React.CSSProperties
              }
            >
              {persona === 'cute' ? (
                <path
                  d="M7 12S1.5 8.6 1.5 4.8A3 3 0 0 1 7 3.2a3 3 0 0 1 5.5 1.6C12.5 8.6 7 12 7 12Z"
                  fill="none"
                  stroke={color}
                  strokeWidth="1.8"
                />
              ) : persona === 'cool' ? (
                <path
                  d="M7 2v10M2 7h10"
                  stroke={color}
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              ) : persona === 'quirky' ? (
                idx === 1 ? (
                  <path
                    d="M7 2v6M7 11.5v.5"
                    stroke={color}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                ) : (
                  <path d="M8 1L3 8h4l-1 5 5-7H7l1-5Z" fill={color} />
                )
              ) : (
                <circle cx="7" cy="7" r="3.5" fill={color} />
              )}
            </svg>
          );
        })}
      </div>
    );
  }

  if (variant === 'ribbon') {
    const count = 16;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-6 -top-8 bottom-0 overflow-hidden z-0"
      >
        {Array.from({ length: count }).map((_, i) => {
          const left = 6 + Math.round((i / count) * 88);
          const drift = ((i % 2 === 0 ? 1 : -1) * (14 + ((i * 11) % 28)));
          const rot = (i % 2 === 0 ? 1 : -1) * (120 + ((i * 37) % 160));
          const delay = ((i % 5) * 0.1).toFixed(2);
          const dur = (1.55 + (i % 3) * 0.2).toFixed(2);
          const color = meta.particleColors[i % meta.particleColors.length];
          return (
            <svg
              key={i}
              width="11"
              height="11"
              viewBox="0 0 12 12"
              className="absolute top-0"
              style={
                {
                  left: `${left}%`,
                  '--care-drift': `${drift}px`,
                  '--care-rot': `${rot}deg`,
                  animation: `care-ribbon-fall ${dur}s ease-out ${delay}s 1 both`,
                } as React.CSSProperties
              }
            >
              {i % 2 === 0 ? (
                <rect x="2" y="2" width="8" height="4" rx="1.5" fill={color} />
              ) : (
                <path
                  d="M6 0l1.5 4.5L12 6l-4.5 1.5L6 12l-1.5-4.5L0 6l4.5-1.5Z"
                  fill={color}
                />
              )}
            </svg>
          );
        })}
      </div>
    );
  }

  // Default: 12 radial celebrate vector sparks
  const count = 12;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
      {Array.from({ length: count }).map((_, i) => {
        const angle = (Math.PI * 2 * i) / count;
        const dist = 54 + (i % 3) * 18;
        const tx = Math.round(Math.cos(angle) * dist);
        const ty = Math.round(Math.sin(angle) * dist - 10);
        const rot = (i % 2 === 0 ? 1 : -1) * (90 + (i % 4) * 35);
        const delay = ((i % 4) * 0.035).toFixed(3);
        const color = meta.particleColors[i % meta.particleColors.length];
        return (
          <svg
            key={i}
            width="12"
            height="12"
            viewBox="0 0 12 12"
            className="absolute left-1/2 top-1/2 -ml-1.5 -mt-1.5"
            style={
              {
                '--care-tx': `${tx}px`,
                '--care-ty': `${ty}px`,
                '--care-rot': `${rot}deg`,
                animation: `care-particle-burst 1.05s cubic-bezier(0.16, 1, 0.3, 1) ${delay}s 1 both`,
              } as React.CSSProperties
            }
          >
            {meta.particleShape === 'petal_star' ? (
              i % 2 === 0 ? (
                <path
                  d="M6 0l1.6 4.4L12 6l-4.4 1.6L6 12l-1.6-4.4L0 6l4.4-1.6Z"
                  fill={color}
                />
              ) : (
                <ellipse
                  cx="6"
                  cy="6"
                  rx="5"
                  ry="2.8"
                  transform="rotate(35 6 6)"
                  fill={color}
                />
              )
            ) : meta.particleShape === 'cross_star' ? (
              <path
                d="M6 1v10M1 6h10"
                stroke={color}
                strokeWidth="2"
                strokeLinecap="round"
              />
            ) : meta.particleShape === 'confetti_bolt' ? (
              i % 3 === 0 ? (
                <path d="M7 0L2 7h4l-1 5 6-7H7l0-5Z" fill={color} />
              ) : (
                <rect x="2" y="3" width="8" height="5" rx="1.5" fill={color} />
              )
            ) : (
              <path d="M2 10C2 4 6 1 11 1c0 5-3 9-9 9Z" fill={color} />
            )}
          </svg>
        );
      })}
    </div>
  );
}
