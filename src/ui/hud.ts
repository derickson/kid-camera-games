import type { GamePhase, Hud } from '../types';
import './hud.css';

const SUIT_ICON = `<svg viewBox="0 0 64 64" aria-hidden="true">
  <path d="M22 26h20c6 0 9 4 10 9l3 11-7 2-4-10v10l3 14h-11l-4-11-4 11H17l3-14V38l-4 10-7-2 3-11c1-5 4-9 10-9z"/>
  <circle cx="32" cy="15" r="13"/>
  <rect class="visor" x="23.5" y="9.5" width="17" height="11" rx="5.5"/>
  <rect class="visor" x="27" y="31" width="10" height="7" rx="2"/>
</svg>`;

const PIP = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2.5l4 8.6 9.4 1.1-7 6.4 1.9 9.3L16 23.2l-8.3 4.7 1.9-9.3-7-6.4 9.4-1.1z"/></svg>`;

const FOOT = `<svg viewBox="0 0 40 80" aria-hidden="true">
  <path d="M20 4c10 0 15 9 15 20 0 9-4 14-4 20H9c0-6-4-11-4-20C5 13 10 4 20 4z"/>
  <rect x="9" y="50" width="22" height="26" rx="11"/>
</svg>`;

/** Thin angular accent line in the style of a circuit trace. */
const trace = (cls: string, d: string, dots: [number, number][]) =>
  `<svg class="trace ${cls}" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">
    <path d="${d}" vector-effect="non-scaling-stroke"/>
    ${dots.map(([x, y]) => `<path class="node" d="M${x} ${y}h0.01" vector-effect="non-scaling-stroke"/>`).join('')}
  </svg>`;

export function createHud(el: HTMLElement): Hud {
  el.innerHTML = `
    <div class="place"><div class="en"></div><div class="rule"></div><div class="es"></div></div>
    <div class="title"><div class="main">SPACE<br>SUIT</div><div class="sub">TRAJE ESPACIAL</div></div>
    <div class="prompt" role="status"><div class="card"><div class="en"></div><div class="es"></div></div></div>
    <div class="feet"><div class="foot left">${FOOT}</div><div class="foot right">${FOOT}</div></div>
    ${trace('bottom', 'M0 30H170L195 10H430L445 22H700L725 34H1000', [[170, 30], [445, 22], [725, 34]])}
    <div class="score"></div>
    <div class="badge">
      <svg class="ring" viewBox="0 0 100 100" aria-hidden="true">
        <circle class="track" cx="50" cy="50" r="44"/>
        <circle class="fill" cx="50" cy="50" r="44" pathLength="100"/>
      </svg>
      <div class="icon">${SUIT_ICON}</div>
    </div>
    <div class="status" hidden><div class="orbiter">${SUIT_ICON}</div><p></p></div>`;

  const q = <T extends Element = HTMLElement>(s: string) => el.querySelector<T>(s)!;
  const placeEn = q('.place .en'), placeEs = q('.place .es');
  const prompt = q('.prompt'), card = q('.prompt .card'), promptEn = q('.prompt .en'), promptEs = q('.prompt .es');
  const score = q('.score'), badge = q('.badge'), fill = q<SVGCircleElement>('.ring .fill');
  const status = q('.status'), statusText = q('.status p');

  let shownScore = -1, shownGoal = -1, ring = -1, promptKey = '';

  function setPhase(phase: GamePhase): void {
    el.dataset.phase = phase;
  }
  setPhase('attract');

  return {
    setPhase,
    setWorld(info) {
      placeEn.textContent = info.nameEn;
      placeEs.textContent = info.nameEs;
      el.style.setProperty('--accent', `#${info.accent.toString(16).padStart(6, '0')}`);
    },
    setScore(collected, goal) {
      if (goal !== shownGoal) {
        shownGoal = goal;
        score.innerHTML = `<div class="pip">${PIP}</div>`.repeat(goal);
        shownScore = -1;
      }
      if (collected === shownScore) return;
      shownScore = collected;
      Array.from(score.children).forEach((pip, i) => pip.classList.toggle('on', i < collected));
      score.setAttribute('aria-label', `${collected} / ${goal}`);
    },
    setPrompt(en, es) {
      const key = `${en ?? ''}|${es ?? ''}`;
      if (key === promptKey) return;
      promptKey = key;
      prompt.classList.toggle('show', !!(en || es));
      if (!en && !es) return;
      promptEn.textContent = en ?? '';
      promptEs.textContent = es ?? '';
      // Restart the pop animation.
      card.classList.remove('pop');
      void card.offsetWidth;
      card.classList.add('pop');
    },
    setRing(progress) {
      const p = Math.round(Math.min(1, Math.max(0, progress)) * 200) / 2;
      if (p === ring) return;
      ring = p;
      fill.style.strokeDashoffset = String(100 - p);
      badge.classList.toggle('busy', p > 0 && p < 100);
      badge.classList.toggle('full', p >= 100);
    },
    setStatus(message, isError) {
      status.hidden = message === undefined;
      status.classList.toggle('error', !!isError);
      statusText.textContent = message ?? '';
    },
  };
}
