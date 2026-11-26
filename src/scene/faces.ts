import * as THREE from 'three';
import type { Color, PiecePose } from '../contracts';
import { PALETTES } from './palette';

export type FaceExpression = 'happy' | 'determined' | 'hurt' | 'ko' | 'worried' | 'joyful';

export function poseToExpression(pose: PiecePose): FaceExpression {
  switch (pose) {
    case 'idle':
      return 'happy';
    case 'selected':
    case 'attack':
      return 'determined';
    case 'hit':
      return 'hurt';
    case 'faint':
      return 'ko';
    case 'worried':
      return 'worried';
    case 'victory':
      return 'joyful';
  }
}

export interface FaceAtlas {
  getFace(color: Color, expr: FaceExpression, mecha?: boolean): THREE.CanvasTexture;
  dispose(): void;
}

function drawAnimeEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  irisMain: string,
  irisDeep: string,
  irisAccent: string,
  pupilScale = 1,
  sharp = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Sclera
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Clip iris inside sclera
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.96, ry * 0.96, 0, 0, Math.PI * 2);
  ctx.clip();

  // Iris gradient
  const grad = ctx.createLinearGradient(0, -ry, 0, ry);
  grad.addColorStop(0, irisDeep);
  grad.addColorStop(0.55, irisMain);
  grad.addColorStop(1, irisAccent);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 2, rx * 0.78 * pupilScale, ry * 0.86 * pupilScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Upper iris shadow
  ctx.fillStyle = 'rgba(20, 10, 32, 0.42)';
  ctx.fillRect(-rx, -ry, rx * 2, ry * 0.65);

  // Deep pupil core
  ctx.fillStyle = '#1d102a';
  ctx.beginPath();
  ctx.ellipse(0, 3, rx * 0.36 * pupilScale, ry * 0.44 * pupilScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lower crescent light
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.beginPath();
  ctx.ellipse(0, ry * 0.48 * pupilScale, rx * 0.46 * pupilScale, ry * 0.22 * pupilScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Large anime specular highlight
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(-rx * 0.28, -ry * 0.28, rx * 0.27, ry * 0.24, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Secondary sparkle dot
  ctx.beginPath();
  ctx.arc(rx * 0.26, ry * 0.14, rx * 0.12, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Bold anime upper eyelash arch
  ctx.strokeStyle = '#241328';
  ctx.lineWidth = sharp ? 8 : 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (sharp) {
    ctx.moveTo(-rx * 1.12, -ry * 0.18);
    ctx.quadraticCurveTo(0, -ry * 1.18, rx * 1.15, -ry * 0.3);
  } else {
    ctx.moveTo(-rx * 1.08, -ry * 0.08);
    ctx.quadraticCurveTo(0, -ry * 1.24, rx * 1.12, -ry * 0.12);
  }
  ctx.stroke();

  // Delicate lower lash hint
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.9, Math.PI * 0.24, Math.PI * 0.76);
  ctx.stroke();

  ctx.restore();
}

function drawBlush(ctx: CanvasRenderingContext2D, color: string, strong = false): void {
  for (const sx of [-1, 1]) {
    const cx = 128 + sx * 64;
    const cy = 158;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, strong ? 28 : 22);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255, 140, 180, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, strong ? 28 : 22, strong ? 16 : 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute manga blush diagonal ticks
    ctx.strokeStyle = 'rgba(230, 80, 130, 0.55)';
    ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 7 - 2, cy + 4);
      ctx.lineTo(cx + i * 7 + 3, cy - 4);
      ctx.stroke();
    }
  }
}

function paintAnimeFace(color: Color, expr: FaceExpression): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const pal = PALETTES[color];
  ctx.clearRect(0, 0, size, size);

  const leftX = 76;
  const rightX = 180;
  const eyeY = 126;

  // Worried forehead anime gloom gradient
  if (expr === 'worried') {
    const gloom = ctx.createLinearGradient(0, 20, 0, 118);
    gloom.addColorStop(0, 'rgba(55, 80, 175, 0.55)');
    gloom.addColorStop(1, 'rgba(55, 80, 175, 0)');
    ctx.fillStyle = gloom;
    ctx.fillRect(0, 0, size, 125);
  }

  // Blush
  if (expr === 'happy' || expr === 'joyful' || expr === 'determined') {
    drawBlush(ctx, pal.blush, expr === 'joyful');
  }

  // Eyes by expression
  if (expr === 'happy') {
    drawAnimeEye(ctx, leftX, eyeY, 27, 32, pal.eyeMain, pal.eyeDeep, pal.eyeAccent);
    drawAnimeEye(ctx, rightX, eyeY, 27, 32, pal.eyeMain, pal.eyeDeep, pal.eyeAccent);
    // Gentle eyebrows
    ctx.strokeStyle = '#382038';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (const sx of [-1, 1]) {
      const cx = 128 + sx * 52;
      ctx.beginPath();
      ctx.moveTo(cx - 18, 78);
      ctx.quadraticCurveTo(cx, 70, cx + 18, 78);
      ctx.stroke();
    }
    // Cute smile
    ctx.strokeStyle = '#5a263e';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(128, 174, 15, Math.PI * 0.16, Math.PI * 0.84);
    ctx.stroke();
  } else if (expr === 'determined') {
    drawAnimeEye(ctx, leftX, eyeY + 2, 27, 29, pal.eyeMain, pal.eyeDeep, pal.eyeAccent, 0.92, true);
    drawAnimeEye(ctx, rightX, eyeY + 2, 27, 29, pal.eyeMain, pal.eyeDeep, pal.eyeAccent, 0.92, true);
    // Fierce angled eyebrows
    ctx.strokeStyle = '#241328';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX - 24, 72);
    ctx.lineTo(leftX + 24, 88);
    ctx.moveTo(rightX + 24, 72);
    ctx.lineTo(rightX - 24, 88);
    ctx.stroke();
    // Confident battle mouth
    ctx.fillStyle = '#c84b6b';
    ctx.strokeStyle = '#3a1729';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(111, 176);
    ctx.quadraticCurveTo(128, 170, 145, 176);
    ctx.quadraticCurveTo(143, 198, 128, 198);
    ctx.quadraticCurveTo(113, 198, 111, 176);
    ctx.fill();
    ctx.stroke();
  } else if (expr === 'hurt') {
    // Tight anime "> <" eyes
    ctx.strokeStyle = '#241328';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Left ">"
    ctx.beginPath();
    ctx.moveTo(leftX - 24, eyeY - 22);
    ctx.lineTo(leftX + 18, eyeY);
    ctx.lineTo(leftX - 24, eyeY + 22);
    ctx.stroke();
    // Right "<"
    ctx.beginPath();
    ctx.moveTo(rightX + 24, eyeY - 22);
    ctx.lineTo(rightX - 18, eyeY);
    ctx.lineTo(rightX + 24, eyeY + 22);
    ctx.stroke();
    // Wavy grimace mouth
    ctx.strokeStyle = '#4a1b30';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(104, 184);
    ctx.bezierCurveTo(114, 172, 122, 194, 128, 182);
    ctx.bezierCurveTo(134, 172, 142, 194, 152, 184);
    ctx.stroke();
  } else if (expr === 'ko') {
    // Classic anime "× ×" KO eyes
    ctx.strokeStyle = '#241328';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (const cx of [leftX, rightX]) {
      ctx.beginPath();
      ctx.moveTo(cx - 21, eyeY - 21);
      ctx.lineTo(cx + 21, eyeY + 21);
      ctx.moveTo(cx + 21, eyeY - 21);
      ctx.lineTo(cx - 21, eyeY + 21);
      ctx.stroke();
    }
    // Wobbly dizzy open mouth
    ctx.fillStyle = '#cf5276';
    ctx.strokeStyle = '#331526';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(128, 184, 16, 11, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === 'worried') {
    // Wide trembling eyes with shrunk pupils
    drawAnimeEye(ctx, leftX, eyeY, 27, 32, pal.eyeMain, pal.eyeDeep, pal.eyeAccent, 0.56);
    drawAnimeEye(ctx, rightX, eyeY, 27, 32, pal.eyeMain, pal.eyeDeep, pal.eyeAccent, 0.56);
    // Upturned worried brows
    ctx.strokeStyle = '#241328';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX - 22, 86);
    ctx.quadraticCurveTo(leftX + 4, 80, leftX + 22, 68);
    ctx.moveTo(rightX + 22, 86);
    ctx.quadraticCurveTo(rightX - 4, 80, rightX - 22, 68);
    ctx.stroke();
    // Large blue anime sweat drop on temple
    ctx.fillStyle = '#73dbff';
    ctx.strokeStyle = '#1b548a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(218, 62);
    ctx.bezierCurveTo(234, 88, 232, 108, 218, 108);
    ctx.bezierCurveTo(204, 108, 202, 88, 218, 62);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(213, 92, 3.5, 6, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Anxious wavy mouth
    ctx.strokeStyle = '#471e34';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(108, 184);
    ctx.quadraticCurveTo(118, 174, 128, 184);
    ctx.quadraticCurveTo(138, 194, 148, 182);
    ctx.stroke();
  } else if (expr === 'joyful') {
    // Happy curved "^ ^" eyes
    ctx.strokeStyle = '#241328';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (const cx of [leftX, rightX]) {
      ctx.beginPath();
      ctx.arc(cx, eyeY + 12, 24, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    // Star sparkles beside eyes
    ctx.fillStyle = '#ffd966';
    for (const [sx, sy] of [[34, 98], [222, 98]]) {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 12 : 4;
        const a = (i / 8) * Math.PI * 2;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    // Big cheerful open smile
    ctx.fillStyle = '#ef628b';
    ctx.strokeStyle = '#3a1729';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(104, 168);
    ctx.lineTo(152, 168);
    ctx.arc(128, 168, 24, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function paintMechaVisor(color: Color, expr: FaceExpression): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const pal = PALETTES[color];

  // Dark glass visor background
  ctx.fillStyle = '#120e24';
  ctx.fillRect(0, 0, size, size);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let y = 0; y < size; y += 8) ctx.fillRect(0, y, size, 2);

  const glowColor = expr === 'worried' || expr === 'hurt' ? '#ff4a6e' : expr === 'ko' ? '#ff944d' : pal.eyeMain;
  ctx.strokeStyle = glowColor;
  ctx.fillStyle = glowColor;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 18;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const lx = 78;
  const rx = 178;
  const cy = 128;

  if (expr === 'happy') {
    // Glowing rounded LED eyes
    ctx.beginPath();
    ctx.roundRect(lx - 26, cy - 30, 52, 60, 22);
    ctx.roundRect(rx - 26, cy - 30, 52, 60, 22);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lx - 8, cy - 12, 8, 0, Math.PI * 2);
    ctx.arc(rx - 8, cy - 12, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (expr === 'determined') {
    // Fierce angled mecha optics
    ctx.beginPath();
    ctx.moveTo(lx - 30, cy - 26);
    ctx.lineTo(lx + 28, cy - 6);
    ctx.lineTo(lx + 22, cy + 22);
    ctx.lineTo(lx - 26, cy + 16);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(rx + 30, cy - 26);
    ctx.lineTo(rx - 28, cy - 6);
    ctx.lineTo(rx - 22, cy + 22);
    ctx.lineTo(rx + 26, cy + 16);
    ctx.closePath();
    ctx.fill();
  } else if (expr === 'hurt') {
    ctx.beginPath();
    ctx.moveTo(lx - 26, cy - 24);
    ctx.lineTo(lx + 22, cy);
    ctx.lineTo(lx - 26, cy + 24);
    ctx.moveTo(rx + 26, cy - 24);
    ctx.lineTo(rx - 22, cy);
    ctx.lineTo(rx + 26, cy + 24);
    ctx.stroke();
  } else if (expr === 'ko') {
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.moveTo(cx - 24, cy - 24);
      ctx.lineTo(cx + 24, cy + 24);
      ctx.moveTo(cx + 24, cy - 24);
      ctx.lineTo(cx - 24, cy + 24);
      ctx.stroke();
    }
  } else if (expr === 'worried') {
    // Wide alert rings + warning exclamation
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(lx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx, cy, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(lx, cy, 8, 0, Math.PI * 2);
    ctx.arc(rx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  } else if (expr === 'joyful') {
    // Happy "^ ^" LED arcs
    for (const cx of [lx, rx]) {
      ctx.beginPath();
      ctx.arc(cx, cy + 14, 28, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createFaceAtlas(): FaceAtlas {
  const cache = new Map<string, THREE.CanvasTexture>();
  return {
    getFace(color, expr, mecha = false) {
      const key = `${color}:${expr}:${mecha ? 'm' : 'a'}`;
      let tex = cache.get(key);
      if (!tex) {
        tex = mecha ? paintMechaVisor(color, expr) : paintAnimeFace(color, expr);
        cache.set(key, tex);
      }
      return tex;
    },
    dispose() {
      for (const tex of cache.values()) tex.dispose();
      cache.clear();
    },
  };
}
