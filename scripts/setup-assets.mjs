// Vendors the MediaPipe runtime + models into public/ so the exhibit runs fully offline.
import { cp, mkdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/mediapipe');
const base = 'https://storage.googleapis.com/mediapipe-models';
const models = {
  'pose_landmarker_full.task': `${base}/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task`,
  'face_landmarker.task': `${base}/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`,
};

await mkdir(join(out, 'models'), { recursive: true });
await cp(join(root, 'node_modules/@mediapipe/tasks-vision/wasm'), join(out, 'wasm'), { recursive: true });
for (const [name, url] of Object.entries(models)) {
  const file = join(out, 'models', name);
  if (await stat(file).then((s) => s.size > 0, () => false)) continue;
  console.log(`Downloading ${name}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  await writeFile(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  await rename(`${file}.part`, file);
}
