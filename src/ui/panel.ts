import type { Preset } from '#/config/presets.ts';
import { MACROS, where } from '#/config/macros.ts';
import type { Family } from '#/config/presets.ts';
import { FAMILIES, KEEP, LAYERS, PRESETS } from '#/config/presets.ts';
import type { Meta, NumMeta, CheckMeta, IdOf, SelMeta, SettingId } from '#/config/settings.ts';
import { GROUPS, META, SIGNAL_ONLY, isSetting } from '#/config/settings.ts';
import { note } from './actions.ts';
import { host } from './host.ts';
import {
  assign,
  clean,
  diff,
  fmt,
  layer,
  macro,
  pack,
  pos,
  preset,
  save,
  set,
  shuffle,
  swap,
  val,
} from './settings.ts';
import { $, P, base, state, store } from './state.ts';

/* panel */
/* the row of a setting, its control, and the number box beside a slider */
interface NumRow {
  m: NumMeta;
  r: HTMLElement;
  c: HTMLInputElement;
  n: HTMLInputElement;
}
type Row =
  | NumRow
  | { m: CheckMeta; r: HTMLElement; c: HTMLInputElement }
  | { m: SelMeta; r: HTMLElement; c: HTMLSelectElement };
export const E: Partial<Record<SettingId, Row>> = {};
const NUDGE: Record<string, number | undefined> = {
  ArrowLeft: -1,
  ArrowDown: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};
/* a slider and its number box */
function slider(id: IdOf<number>, m: NumMeta, r: HTMLElement): NumRow {
  const n = document.createElement('input');
  n.className = 'n';
  n.id = 'n-' + id;
  n.inputMode = 'decimal';
  n.setAttribute('aria-label', m.label + ' value');
  n.onchange = () => {
    if (!set(id, n.value)) show(id);
  };
  n.onkeydown = (e) => {
    if (e.key === 'Enter') n.blur();
  };
  const c = document.createElement('input');
  c.type = 'range';
  c.min = '0';
  c.max = '1';
  c.step = 'any';
  c.oninput = () => set(id, val(m, +c.value));
  c.ondblclick = () => set(id, base()[id]);
  c.title = 'Double-click to return to the preset value';
  c.onkeydown = (e) => {
    const s = NUDGE[e.key];
    if (s) {
      e.preventDefault();
      if (!m.log) {
        set(id, +(P[id] + s * m.step * (e.shiftKey ? 10 : 1)).toFixed(4));
        return;
      }
      /* values are rounded: go on until this one has moved */
      const from = pos(m, P[id]);
      for (let i = 1; i <= 100; i++) {
        const v = val(m, from + i * s * 0.01);
        if ((v - P[id]) * s > 0) {
          set(id, v);
          break;
        }
      }
    }
  };
  r.append(n, c);
  return { m, r, c, n };
}
function checkbox(id: SettingId, m: CheckMeta, r: HTMLElement): Row {
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.onchange = () => set(id, c.checked);
  r.append(c);
  return { m, r, c };
}
function choice(id: SettingId, m: SelMeta, r: HTMLElement): Row {
  const c = document.createElement('select');
  for (const [k, v] of Object.entries(m.opts)) c.append(new Option(v, k));
  c.onchange = () => set(id, c.value);
  r.append(c);
  return { m, r, c };
}
export function build(): void {
  const root = $('ctl');
  GROUPS.forEach(([t, list], gi) => {
    const d = document.createElement('details');
    d.open = gi === 0;
    const title = document.createElement('summary');
    title.textContent = t;
    d.append(title);
    for (const [id] of list) {
      const m: Meta = META[id],
        r = document.createElement('div');
      r.className = 'p' + (m.kind === 'sel' ? ' wide' : m.kind === 'check' ? ' chk' : '');
      r.dataset.s = (m.label + ' ' + t + ' ' + id).toLowerCase();
      const l = document.createElement('label');
      l.htmlFor = 's-' + id;
      l.textContent = m.label;
      r.append(l);
      const row =
          m.kind === 'num'
            ? slider(id as IdOf<number>, m, r)
            : m.kind === 'check'
              ? checkbox(id, m, r)
              : choice(id, m, r),
        { c } = row;
      c.id = 's-' + id;
      if (m.note) {
        const s = document.createElement('small');
        s.textContent = m.note;
        s.id = 'h-' + id;
        c.setAttribute('aria-describedby', s.id);
        r.append(s);
      }
      E[id] = row;
      d.append(r);
    }
    if (t === 'Phosphor') {
      const r = document.createElement('div');
      r.className = 'rowb';
      r.style.padding = '6px 18px 12px';
      const b = document.createElement('button');
      b.textContent = 'Burn in this screen';
      b.onclick = () => host.burn();
      const b2 = document.createElement('button');
      b2.textContent = 'Old burn pattern';
      b2.onclick = () => {
        state.tube.burnDefault();
        if (P.burn < 0.3) set('burn', 0.6);
      };
      r.append(b, b2);
      d.append(r);
    }
    root.append(d);
  });
}
export function show(id: SettingId): void {
  const e = E[id];
  if (!e) return;
  const v = P[id];
  if ('n' in e) {
    const x = pos(e.m, +v);
    e.c.value = String(x);
    e.c.style.setProperty('--f', x * 100 + '%');
    e.c.setAttribute('aria-valuetext', fmt(+v));
    if (document.activeElement !== e.n || !e.n.matches(':focus')) e.n.value = fmt(+v);
  } else if (e.c instanceof HTMLInputElement) e.c.checked = Boolean(v);
  else e.c.value = String(v);
  e.r.classList.toggle('mod', !KEEP.includes(id) && v !== base()[id]);
  if (SIGNAL_ONLY.has(id) || VOLUME_ONLY.includes(id)) idle(id);
  else if (id === 'conn') SIGNAL_ONLY.forEach(idle);
  else if (id === 'view3d') VOLUME_ONLY.forEach(idle);
}
/* the shape of the case and where the camera stands only matter to the scene in volume */
const VOLUME_ONLY: SettingId[] = ['camYaw', 'camPitch', 'shape'];
/* a setting that does nothing as things are is dimmed, and says why */
function idle(id: SettingId): void {
  const r = E[id]?.r,
    why = SIGNAL_ONLY.has(id)
      ? P.conn === 'rgb' && 'No effect on an RGB connection: pick another under Signal.'
      : !P.view3d && 'Only with “Scene in volume”, under Glass and room.';
  if (!r) return;
  r.classList.toggle('idle', !!why);
  if (why) r.title = why;
  else r.removeAttribute('title');
}
export const showAll = () => {
  for (const k of Object.keys(E) as SettingId[]) show(k);
  showMacros();
};
/* the sliders that move several settings: Age, Signal quality */
const MAC: Record<string, HTMLInputElement | undefined> = {};
let moving = '';
function macros(): void {
  for (const m of MACROS) {
    const l = document.createElement('label'),
      c = document.createElement('input');
    c.type = 'range';
    c.id = 'mac-' + m.id;
    c.min = '0';
    c.max = '1';
    c.step = '0.01';
    c.title = m.note;
    c.oninput = () => {
      /* its own position is not to be read back while it moves */
      moving = m.id;
      c.style.setProperty('--f', +c.value * 100 + '%');
      macro(m, +c.value);
      moving = '';
    };
    l.append(m.label, c);
    $('mac').append(l);
    MAC[m.id] = c;
  }
}
export function showMacros(): void {
  for (const m of MACROS) {
    const c = MAC[m.id];
    if (!c || moving === m.id) continue;
    const x = where(m, P);
    c.value = String(x);
    c.style.setProperty('--f', x * 100 + '%');
    c.setAttribute('aria-valuetext', Math.round(x * 100) + ' percent');
  }
}
export function list(): void {
  const s = $('preset');
  s.replaceChildren();
  const g = (t: string, o: Record<string, Preset>) => {
    const e = document.createElement('optgroup');
    e.label = t;
    for (const k in o) e.append(new Option(k, k));
    s.append(e);
  };
  g('Built in', PRESETS);
  if (Object.keys(state.user).length) g('Yours', state.user);
  s.value = state.cur;
  $('bDel').hidden = !(state.cur in state.user);
  for (const f of FAMILIES) LAY[f]!.value = state.layers[f] ?? '';
}
/* one list for each family of layers, under the preset */
const LAY: Partial<Record<Family, HTMLSelectElement>> = {};
function layers(): void {
  for (const f of FAMILIES) {
    const l = document.createElement('label'),
      c = document.createElement('select');
    c.id = 'lay-' + f;
    c.append(new Option('As the preset', ''));
    for (const n in LAYERS[f]) c.append(new Option(n, n));
    c.onchange = () => {
      state.tube.fade();
      layer(f, c.value);
    };
    l.append(f, c);
    $('lay').append(l);
    LAY[f] = c;
  }
}
export const pan = (v: boolean) => {
  $('panel').hidden = !v;
  $('bPan').setAttribute('aria-pressed', String(v));
};
export function initPanel(): void {
  layers();
  macros();
  $('bPan').onclick = () => pan(!!$('panel').hidden);
  $('bCls').onclick = () => pan(false);
  /* the top of the panel stays folded or open as it was left */
  $('more').open = store.get('crt.more', false);
  $('more').ontoggle = () => store.set('crt.more', $('more').open);
  /* a change made here fades in; one made by the machine or the console is immediate */
  $('preset').onchange = () => {
    state.tube.fade();
    preset($('preset').value);
  };
  $('bReset').onclick = () => {
    state.tube.fade();
    preset(state.cur);
  };
  $('bRnd').onclick = () => {
    state.tube.fade();
    shuffle();
  };
  $('bAB').onclick = () => {
    $('bAB').textContent = swap() ? 'Compare: B' : 'Compare: A';
  };
  $('bLink').onclick = async () => {
    const url = location.href.split('#')[0] + '#s=' + pack();
    try {
      await navigator.clipboard.writeText(url);
      note('Link copied. It opens this page with these settings.', 5000);
    } catch {
      /* no clipboard here: the address bar can be copied instead */
      history.replaceState(null, '', url);
      note('The address of this page now holds these settings: copy it.', 8000);
    }
  };
  $('bSave').onclick = () => {
    $('saveF').hidden = !$('saveF').hidden;
    if (!$('saveF').hidden) {
      $('saveN').value = state.cur in state.user ? state.cur : '';
      $('saveN').focus();
    }
  };
  $('saveF').onsubmit = (e) => {
    e.preventDefault();
    const n = $('saveN').value.trim();
    if (!n) return;
    if (n in PRESETS) {
      $('saveN').value = n + ' 2';
      return;
    }
    state.user[n] = diff();
    store.set('crt.user', state.user);
    state.cur = n;
    /* the layers are part of the saved preset now */
    state.layers = {};
    list();
    showAll();
    save();
    $('saveF').hidden = true;
  };
  $('bDel').onclick = () => {
    delete state.user[state.cur];
    store.set('crt.user', state.user);
    $('saveF').hidden = true;
    preset('Colour monitor, well kept');
  };
  $('bIO').onclick = () => {
    const h = $('io').hidden;
    $('io').hidden = !h;
    $('bIO').setAttribute('aria-pressed', String(h));
    if (h) {
      $('json').value = JSON.stringify({ name: state.cur, settings: diff() }, null, 1);
      $('iom').textContent = '';
    }
  };
  $('bCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('json').value);
      $('iom').textContent = 'Copied.';
    } catch {
      $('json').select();
      $('iom').textContent = 'Select the text and copy it.';
    }
  };
  $('bLoad').onclick = () => {
    try {
      const j = JSON.parse($('json').value),
        s = j.settings || j;
      if (typeof s !== 'object' || !s) throw Error('not a preset');
      const ok: Preset = {};
      for (const k in s) {
        const v = clean(k, s[k]);
        if (v !== undefined && isSetting(k)) assign(ok, k, v);
      }
      let n = String(j.name || 'Imported').slice(0, 40);
      if (n in PRESETS) n += ' (imported)';
      state.user[n] = ok;
      store.set('crt.user', state.user);
      preset(n);
      $('iom').textContent = `Loaded ${Object.keys(ok).length} settings as "${n}".`;
    } catch {
      $('iom').textContent = 'That is not valid JSON.';
    }
  };
  $('find').oninput = () => {
    const q = $('find').value.trim().toLowerCase();
    document.querySelectorAll<HTMLDetailsElement>('#ctl details').forEach((d, i) => {
      let n = 0;
      d.querySelectorAll<HTMLElement>('.p').forEach((r) => {
        const h = !q || r.dataset.s!.includes(q);
        r.hidden = !h;
        if (h) n++;
      });
      d.hidden = !n;
      if (q) d.open = !!n;
      else d.open = i === 0;
    });
  };
}
