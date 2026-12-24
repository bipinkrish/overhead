/** Shows the way to one thing in POV: an arrow round the middle until it is on the screen, a circle on it from then on, and words for both. */
import { Quaternion, type Vector3 } from 'three';
import { app } from './app.ts';
import { aim, bearing, short, turning } from './attitude.ts';
import { $ } from './dom.ts';
import { goalOf, type Goal, type Thing } from './goal.ts';

let thing: Thing | null = null,
  since = 0,
  /** Whether it has been in the middle, and still is. */
  met: '' | 'once' | 'now' = '',
  turns = 0;

/** Show the way to it until this is called again. With `turn` the view goes there by itself. */
export function guide(t: Thing | null, turn = false): void {
  const goal = t && goalOf(t);
  thing = goal && t;
  since = performance.now();
  met = '';
  letGo();
  void goal?.ready?.().catch(() => {}); // the words say so if it never comes
  $('p-goal').hidden = !goal;
  if (goal && turn) turnTo(goal);
}
/** What is being pointed to, once it is in the middle of the screen. */
export const inMiddle = (): Goal | null => (met === 'now' && thing ? goalOf(thing) : null);

const level = new Quaternion(),
  spin = new Quaternion();
/** From your eyes to the goal, as attitude.ts counts directions. Leaves the way back in `level`. */
function onGround(d: Vector3): Vector3 {
  const g = app.globe;
  return d.clone().applyQuaternion(spin.copy(g.root.quaternion).invert()).applyQuaternion(g.level(level).invert());
}
/** Stop turning to it, because a finger has taken over. */
export function letGo(): void {
  turns++;
}
function turnTo(goal: Goal): void {
  const { look } = app.globe,
    { az, el } = look,
    mine = turns;
  look.va = look.ve = 0;
  app.globe.tween((k) => {
    const d = mine === turns && app.globe.mode === 'sky' && goal.at();
    if (!d) return;
    const to = bearing(onGround(d));
    look.az = az + short(to.az - az) * k;
    look.el = el + (to.el - el) * k;
  }, 1500);
}
/** Draws it for this frame. `lost` while it isn't known where north is. */
export function point(lost: boolean): void {
  const goal = thing && goalOf(thing); // made afresh, since its name may have arrived
  if (!goal) {
    $('p-mark').hidden = true;
    $('p-arrow').toggleAttribute('data-off', true);
    return;
  }
  const g = app.globe,
    c = app.cosmos,
    here = g.mode === 'sky',
    d = here && !lost ? goal.at() : null;
  let text = lost
      ? 'Finding north first'
      : !here || performance.now() - since < 5000
        ? 'Working out where it is'
        : (goal.lost ?? 'Where it is isn’t known right now'),
    shown = false;
  if (d) {
    const way = onGround(d),
      { el } = bearing(way),
      a = aim(level.multiply(g.camera.quaternion), way),
      s = c.toward(d),
      middle = !!s && Math.hypot(s.x - innerWidth / 2, s.y - innerHeight / 2) < 30;
    shown = !!s && s.x > 20 && s.x < innerWidth - 20 && s.y > 124 && s.y < innerHeight - 130;
    if (middle && !met) navigator.vibrate?.(30);
    met = middle ? 'now' : met && 'once';
    text = middle ? (el < 0 ? 'There, through the ground' : 'There it is') : shown ? 'In the circle' : turning(a, el);
    if (shown) $('p-mark').style.transform = `translate(${s!.x.toFixed(1)}px,${s!.y.toFixed(1)}px)`;
    else $('p-arrow').style.transform = `rotate(${a.arrow.toFixed(1)}deg)`;
  }
  $('p-mark').hidden = !shown;
  $('p-arrow').toggleAttribute('data-off', !d || shown);
  const [name, words] = $('p-goal').firstElementChild!.children;
  if (name.textContent !== goal.name) name.textContent = goal.name;
  if (words.textContent !== text) words.textContent = text;
}
