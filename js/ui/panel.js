import { KEEP, PRESETS } from '../config/presets.js';
import { GROUPS, META } from '../config/settings.js';
import { host } from './host.js';
import { clean, diff, fmt, pos, preset, save, set, val } from './settings.js';
import { $, P, base, state, store } from './state.js';

/* panel */
export const E = {};
export function build() {
  const root = $('ctl');
  GROUPS.forEach(([t, list], gi) => {
    const d = document.createElement('details');
    d.open = gi === 0;
    d.innerHTML = '<summary></summary>';
    d.firstChild.textContent = t;
    for (const [id] of list) {
      const m = META[id],
        r = document.createElement('div');
      r.className = 'p' + (m.kind === 'sel' ? ' wide' : m.kind === 'check' ? ' chk' : '');
      r.dataset.s = (m.label + ' ' + t + ' ' + id).toLowerCase();
      const l = document.createElement('label');
      l.htmlFor = 's-' + id;
      l.textContent = m.label;
      r.append(l);
      let c, n;
      if (m.kind === 'num') {
        n = document.createElement('input');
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
        c = document.createElement('input');
        c.type = 'range';
        c.min = 0;
        c.max = 1;
        c.step = 'any';
        c.oninput = () => set(id, val(m, +c.value));
        c.ondblclick = () => set(id, base()[id]);
        c.title = 'Double-click to return to the preset value';
        c.onkeydown = (e) => {
          const s = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
          if (s) {
            e.preventDefault();
            set(
              id,
              m.log
                ? val(m, pos(m, P[id]) + s * 0.01)
                : +(P[id] + s * m.step * (e.shiftKey ? 10 : 1)).toFixed(4),
            );
          }
        };
        r.append(n, c);
      } else if (m.kind === 'check') {
        c = document.createElement('input');
        c.type = 'checkbox';
        c.onchange = () => set(id, c.checked);
        r.append(c);
      } else {
        c = document.createElement('select');
        for (const [k, v] of Object.entries(m.opts)) c.append(new Option(v, k));
        c.onchange = () => set(id, c.value);
        r.append(c);
      }
      c.id = 's-' + id;
      if (m.note) {
        const s = document.createElement('small');
        s.textContent = m.note;
        s.id = 'h-' + id;
        c.setAttribute('aria-describedby', s.id);
        r.append(s);
      }
      E[id] = { r, c, n, m };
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
export function show(id) {
  const e = E[id];
  if (!e) return;
  const v = P[id],
    m = e.m;
  if (m.kind === 'num') {
    const x = pos(m, v);
    e.c.value = x;
    e.c.style.setProperty('--f', x * 100 + '%');
    e.c.setAttribute('aria-valuetext', fmt(v));
    if (document.activeElement !== e.n || !e.n.matches(':focus')) e.n.value = fmt(v);
  } else if (m.kind === 'check') e.c.checked = v;
  else e.c.value = v;
  e.r.classList.toggle('mod', !KEEP.includes(id) && v !== base()[id]);
}
export const showAll = () => {
  for (const k in E) show(k);
};
export function list() {
  const s = $('preset');
  s.replaceChildren();
  const g = (t, o) => {
    const e = document.createElement('optgroup');
    e.label = t;
    for (const k in o) e.append(new Option(k, k));
    s.append(e);
  };
  g('Built in', PRESETS);
  if (Object.keys(state.user).length) g('Yours', state.user);
  s.value = state.cur;
  $('bDel').hidden = !(state.cur in state.user);
}
export const pan = (v) => {
  $('panel').hidden = !v;
  $('bPan').setAttribute('aria-pressed', v);
};
export function initPanel() {
  $('bPan').onclick = () => pan($('panel').hidden);
  $('bCls').onclick = () => pan(false);
  $('preset').onchange = (e) => preset(e.target.value);
  $('bReset').onclick = () => {
    preset(state.cur);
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
    $('bIO').setAttribute('aria-pressed', h);
    if (h) {
      $('json').value = JSON.stringify({ name: state.cur, settings: diff() }, null, 1);
      $('iom').textContent = '';
    }
  };
  $('bCopy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('json').value);
      $('iom').textContent = 'Copied.';
    } catch (e) {
      $('json').select();
      $('iom').textContent = 'Select the text and copy it.';
    }
  };
  $('bLoad').onclick = () => {
    try {
      const j = JSON.parse($('json').value),
        s = j.settings || j;
      if (typeof s !== 'object' || !s) throw 0;
      const ok = {};
      for (const k in s) {
        const v = clean(k, s[k]);
        if (v !== undefined) ok[k] = v;
      }
      let n = String(j.name || 'Imported').slice(0, 40);
      if (n in PRESETS) n += ' (imported)';
      state.user[n] = ok;
      store.set('crt.user', state.user);
      preset(n);
      $('iom').textContent = `Loaded ${Object.keys(ok).length} settings as "${n}".`;
    } catch (e) {
      $('iom').textContent = 'That is not valid JSON.';
    }
  };
  $('find').oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll('#ctl details').forEach((d, i) => {
      let n = 0;
      d.querySelectorAll('.p').forEach((r) => {
        const h = !q || r.dataset.s.includes(q);
        r.hidden = !h;
        n += h;
      });
      d.hidden = !n;
      if (q) d.open = !!n;
      else d.open = i === 0;
    });
  };
}
