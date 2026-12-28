import { Euler } from 'three';
import { JOINT_NAMES, type PlayerSource } from '../types';
import { createDemoState, demoMotion } from './demoMotion';
import { FACE_SIZE, createPlayerFrame } from './frame';

export function createDemoSource(): PlayerSource {
  const frame = createPlayerFrame();
  const ctx = frame.face.canvas.getContext('2d')!;
  const state = createDemoState();
  const euler = new Euler();
  let origin: number | undefined;
  let drawn = '';

  return {
    async start() {},

    update(nowMs) {
      origin ??= nowMs;
      const t = (nowMs - origin) / 1000;
      demoMotion(t, state);
      frame.present = true;
      for (const name of JOINT_NAMES) {
        const [x, y, z] = state.pos[name];
        frame.joints[name].pos.set(x, y, z);
        frame.joints[name].confidence = 1;
      }
      frame.lift = state.lift;
      frame.screenX = state.screenX;
      frame.face.rotation.setFromEuler(
        euler.set(Math.sin(t * 0.9) * 0.08, Math.sin(t * 0.7) * 0.25, Math.sin(t * 1.3) * 0.08),
      );

      const blink = t % 3.2 > 3.05;
      const open = t % 7 > 5.5;
      const key = `${blink}${open}`;
      if (key !== drawn) {
        drawn = key;
        drawFace(ctx, blink, open);
        frame.face.version++;
        frame.face.valid = true;
      }
      return frame;
    },

    dispose() {
      ctx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);
      frame.face.valid = false;
      frame.face.version++;
    },
  };
}

function drawFace(ctx: CanvasRenderingContext2D, blink: boolean, open: boolean): void {
  ctx.clearRect(0, 0, FACE_SIZE, FACE_SIZE);
  const oval = (x: number, y: number, rx: number, ry: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  oval(256, 256, 180, 232, '#5a3825'); // hair
  oval(256, 286, 160, 196, '#e8ad7e'); // face
  oval(150, 320, 34, 22, '#e8917a');
  oval(362, 320, 34, 22, '#e8917a');
  for (const x of [190, 322]) {
    if (blink) oval(x, 250, 28, 4, '#33211a');
    else {
      oval(x, 250, 28, 34, '#fff');
      oval(x, 254, 17, 21, '#33211a');
      oval(x + 6, 245, 6, 6, '#fff');
    }
  }
  oval(256, 305, 14, 10, '#d4946a');
  ctx.strokeStyle = '#7a2f2a';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  if (open) oval(256, 370, 40, 32, '#7a2f2a');
  else {
    ctx.beginPath();
    ctx.arc(256, 325, 70, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  }
}
