import React, { useEffect, useRef } from 'react';
import { useTheme } from '../../context/ThemeContext';

interface OrbitalParticle {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  phase: number;
  freq: number;
  size: number;
  hue: 'cyan' | 'blue' | 'violet';
  alpha: number;
}

const LOOP_DURATION_MS = 24000;

function createParticles(): OrbitalParticle[] {
  const palette: Array<'cyan' | 'blue' | 'violet'> = ['cyan', 'blue', 'violet'];
  const items: OrbitalParticle[] = [];
  for (let i = 0; i < 30; i++) {
    // Deterministic seeded distribution so frames stay balanced across viewports
    const s1 = Math.sin(i * 12.9898) * 43758.5453;
    const r1 = s1 - Math.floor(s1);
    const s2 = Math.sin(i * 78.233 + 1.3) * 43758.5453;
    const r2 = s2 - Math.floor(s2);
    const s3 = Math.sin(i * 45.164 + 2.7) * 43758.5453;
    const r3 = s3 - Math.floor(s3);

    items.push({
      cx: 0.08 + r1 * 0.84,
      cy: 0.08 + r2 * 0.84,
      rx: 0.015 + r3 * 0.032,
      ry: 0.014 + ((r1 + r3) % 1) * 0.028,
      phase: r3 * Math.PI * 2,
      freq: i % 3 === 0 ? 1 : 2,
      size: 1.2 + (i % 4) * 0.55,
      hue: palette[i % palette.length],
      alpha: 0.28 + (i % 5) * 0.08,
    });
  }
  return items;
}

const PARTICLES = createParticles();

export const AnimatedFintechBackground: React.FC = () => {
  const { resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    const startTime = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      width = parent ? parent.clientWidth : window.innerWidth;
      height = parent ? parent.clientHeight : window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawFrame = (now: number) => {
      if (width === 0 || height === 0) return;

      // Normalized seamless periodic phase [0, 2π) over LOOP_DURATION_MS
      const progress = reducedMotion ? 0.18 : ((now - startTime) % LOOP_DURATION_MS) / LOOP_DURATION_MS;
      const theta = progress * Math.PI * 2;

      ctx.clearRect(0, 0, width, height);

      // 1. Subtle architectural perspective meridian curves
      const curveCount = 5;
      for (let i = 0; i < curveCount; i++) {
        const ratio = i / (curveCount - 1);
        const yBase = height * (0.18 + ratio * 0.64);
        const waveA = Math.sin(theta + i * 1.1) * (height * 0.055);
        const waveB = Math.cos(theta - i * 0.9) * (height * 0.065);

        const grad = ctx.createLinearGradient(0, yBase, width, yBase);
        if (isDark) {
          grad.addColorStop(0, 'rgba(37, 99, 235, 0)');
          grad.addColorStop(0.28, i % 2 === 0 ? 'rgba(56, 189, 248, 0.16)' : 'rgba(139, 92, 246, 0.15)');
          grad.addColorStop(0.65, 'rgba(37, 99, 235, 0.2)');
          grad.addColorStop(1, 'rgba(32, 187, 214, 0)');
        } else {
          grad.addColorStop(0, 'rgba(37, 99, 235, 0)');
          grad.addColorStop(0.3, i % 2 === 0 ? 'rgba(14, 165, 233, 0.16)' : 'rgba(99, 102, 241, 0.14)');
          grad.addColorStop(0.65, 'rgba(37, 99, 235, 0.16)');
          grad.addColorStop(1, 'rgba(37, 99, 235, 0)');
        }

        ctx.beginPath();
        ctx.moveTo(-width * 0.05, yBase + waveA * 0.4);
        ctx.bezierCurveTo(
          width * 0.28,
          yBase - waveA * 1.35,
          width * 0.68,
          yBase + waveB * 1.35,
          width * 1.05,
          yBase - waveB * 0.35
        );
        ctx.strokeStyle = grad;
        ctx.lineWidth = isDark ? 1.15 : 1.05;
        ctx.stroke();

        // Soft glowing light ribbon band along alternating curves
        if (i === 1 || i === 3) {
          const ribbonGrad = ctx.createLinearGradient(0, yBase - 60, width, yBase + 60);
          if (isDark) {
            ribbonGrad.addColorStop(0, 'rgba(37, 99, 235, 0)');
            ribbonGrad.addColorStop(0.5, i === 1 ? 'rgba(32, 187, 214, 0.055)' : 'rgba(109, 40, 217, 0.06)');
            ribbonGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
          } else {
            ribbonGrad.addColorStop(0, 'rgba(37, 99, 235, 0)');
            ribbonGrad.addColorStop(0.5, i === 1 ? 'rgba(14, 165, 233, 0.07)' : 'rgba(99, 102, 241, 0.06)');
            ribbonGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
          }

          ctx.lineTo(width * 1.05, yBase + 75);
          ctx.bezierCurveTo(
            width * 0.68,
            yBase + 75 + waveB * 1.1,
            width * 0.28,
            yBase + 75 - waveA * 1.1,
            -width * 0.05,
            yBase + 75
          );
          ctx.closePath();
          ctx.fillStyle = ribbonGrad;
          ctx.fill();
        }
      }

      // 2. Gentle geometric arc sweeps (fintech depth rings)
      const arcCenterX = width * (0.24 + Math.sin(theta) * 0.02);
      const arcCenterY = height * (0.52 + Math.cos(theta) * 0.02);
      const baseRadius = Math.min(width, height) * 0.48;

      for (let r = 0; r < 3; r++) {
        const radius = baseRadius * (0.68 + r * 0.28);
        const startA = theta * (r % 2 === 0 ? 1 : -1) + r * 1.4;
        const sweep = Math.PI * 0.65;

        ctx.beginPath();
        ctx.arc(arcCenterX, arcCenterY, radius, startA, startA + sweep);
        ctx.strokeStyle = isDark
          ? `rgba(103, 232, 249, ${0.11 - r * 0.025})`
          : `rgba(37, 99, 235, ${0.11 - r * 0.025})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // 3. Calm orbital depth particles & subtle constellation hairlines
      const coords = PARTICLES.map((p) => ({
        x: (p.cx + Math.cos(theta * p.freq + p.phase) * p.rx) * width,
        y: (p.cy + Math.sin(theta * p.freq + p.phase) * p.ry) * height,
        p,
      }));

      const maxDist = Math.min(width, height) * 0.18;
      ctx.lineWidth = 0.7;
      for (let i = 0; i < coords.length; i++) {
        for (let j = i + 1; j < coords.length; j++) {
          const dx = coords[i].x - coords[j].x;
          const dy = coords[i].y - coords[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const fade = (1 - dist / maxDist) * (isDark ? 0.14 : 0.11);
            ctx.strokeStyle = isDark
              ? `rgba(125, 211, 252, ${fade})`
              : `rgba(37, 99, 235, ${fade})`;
            ctx.beginPath();
            ctx.moveTo(coords[i].x, coords[i].y);
            ctx.lineTo(coords[j].x, coords[j].y);
            ctx.stroke();
          }
        }
      }

      for (const { x, y, p } of coords) {
        const pulse = 0.78 + 0.22 * Math.sin(theta * 2 + p.phase);
        const a = p.alpha * pulse;
        let fill: string;
        if (isDark) {
          fill =
            p.hue === 'cyan'
              ? `rgba(103, 232, 249, ${a})`
              : p.hue === 'violet'
                ? `rgba(167, 139, 250, ${a})`
                : `rgba(96, 165, 250, ${a})`;
        } else {
          fill =
            p.hue === 'cyan'
              ? `rgba(8, 145, 178, ${a * 0.82})`
              : p.hue === 'violet'
                ? `rgba(109, 40, 217, ${a * 0.72})`
                : `rgba(37, 99, 235, ${a * 0.82})`;
        }

        ctx.beginPath();
        ctx.arc(x, y, p.size * 2.4, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(56, 189, 248, ${a * 0.14})`
          : `rgba(37, 99, 235, ${a * 0.1})`;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      drawFrame(now);
      if (!reducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const startOrRenderStatic = () => {
      window.cancelAnimationFrame(rafId);
      if (reducedMotion || document.hidden) {
        drawFrame(performance.now());
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      startOrRenderStatic();
    };

    const handleVisibility = () => {
      startOrRenderStatic();
    };

    resize();
    startOrRenderStatic();

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', handleVisibility);
    motionQuery.addEventListener('change', handleMotionChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
      motionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [isDark]);

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden select-none z-0"
      aria-hidden="true"
    >
      {/* Layer 1: Atmospheric base surface */}
      <div
        className={`absolute inset-0 transition-colors duration-300 ${
          isDark
            ? 'bg-[radial-gradient(ellipse_at_top_left,#122449_0%,#091224_48%,#050914_100%)]'
            : 'bg-[radial-gradient(ellipse_at_top_left,#E3EEFC_0%,#EFF4FB_50%,#F6F8FC_100%)]'
        }`}
      />

      {/* Layer 2: Seamless flowing GPU-composited aurora fields */}
      <div
        className={`thakhira-aurora-a absolute -top-[20%] -start-[12%] w-[68vw] h-[68vw] max-w-[920px] max-h-[920px] rounded-full blur-3xl ${
          isDark
            ? 'bg-[radial-gradient(circle,rgba(37,99,235,0.28)_0%,rgba(32,187,214,0.12)_45%,transparent_72%)]'
            : 'bg-[radial-gradient(circle,rgba(59,130,246,0.20)_0%,rgba(32,187,214,0.12)_48%,transparent_74%)]'
        }`}
      />
      <div
        className={`thakhira-aurora-b absolute -bottom-[24%] -end-[10%] w-[64vw] h-[64vw] max-w-[860px] max-h-[860px] rounded-full blur-3xl ${
          isDark
            ? 'bg-[radial-gradient(circle,rgba(109,40,217,0.24)_0%,rgba(37,99,235,0.12)_48%,transparent_72%)]'
            : 'bg-[radial-gradient(circle,rgba(124,58,237,0.13)_0%,rgba(59,130,246,0.11)_48%,transparent_74%)]'
        }`}
      />
      <div
        className={`thakhira-aurora-c absolute top-[22%] start-[34%] w-[44vw] h-[44vw] max-w-[620px] max-h-[620px] rounded-full blur-3xl ${
          isDark
            ? 'bg-[radial-gradient(circle,rgba(32,187,214,0.16)_0%,rgba(37,99,235,0.06)_52%,transparent_74%)]'
            : 'bg-[radial-gradient(circle,rgba(14,165,233,0.14)_0%,rgba(99,102,241,0.06)_52%,transparent_74%)]'
        }`}
      />

      {/* Layer 3: Seamless 24s looping Canvas light curves & orbital particles */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />

      {/* Layer 4: Fine architectural micro-grid overlay */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: isDark
            ? 'radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)'
            : 'radial-gradient(rgba(30, 58, 138, 0.08) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          maskImage: 'radial-gradient(ellipse at 45% 45%, black 35%, transparent 88%)',
          WebkitMaskImage: 'radial-gradient(ellipse at 45% 45%, black 35%, transparent 88%)',
        }}
      />

      {/* Layer 5: Gentle readability scrim */}
      <div
        className={`absolute inset-0 ${
          isDark
            ? 'bg-gradient-to-b from-[#060C18]/25 via-transparent to-[#050914]/55'
            : 'bg-gradient-to-b from-white/25 via-transparent to-[#EEF3FB]/50'
        }`}
      />
    </div>
  );
};
