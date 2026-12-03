const KEY = 'gbe-shopfloor-v1';
const H = 36e5;
const $ = (s) => document.querySelector(s);

let S;
let authed = false;
let tab = 'home';
let day = 0;
let flt = 'all';
let q = '';
let sheet = null;
let pend = '';

const MACH = ['VMC 1', 'VMC 2', 'VMC 3', 'VMC 4'];
const MS = { run: 'Running', stop: 'Stopped', idle: 'Idle' };
const RS = ['Setup', 'Tool change', 'Waiting for material', 'Waiting for program', 'Inspection', 'Breakdown', 'Break', 'Other'];
const LB = { in: 'In stock', out: 'Out', overdue: 'Overdue', broken: 'Broken' };

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function uid() {
  return Math.random().toString(36).slice(2, 8);
}

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

function dk(i) {
  const d = new Date();
  d.setDate(d.getDate() + i);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ago(t) {
  const m = Math.max(1, Math.round((Date.now() - t) / 6e4));
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ${h % 24}h ago`;
}

async function seed() {
  const names = ['Ahmed K.', 'Bilal R.', 'Faisal M.', 'Imran S.', 'Joseph D.', 'Ravi P.', 'Sajid A.', 'Tariq H.', 'Umar N.', 'Vijay S.'];
  const w = names.map((n) => ({ id: uid(), name: n }));
  const tl = [
    ['Face mill Ø63', 'Milling', 420],
    ['End mill Ø10 carbide', 'Milling', 185],
    ['Drill Ø8.5 HSS-Co', 'Drilling', 95],
    ['Tap M10', 'Threading', 120],
    ['Boring bar Ø20', 'Boring', 650],
    ['Insert box CNMG', 'Inserts', 310],
    ['Ball nose Ø6', 'Milling', 160],
    ['Collet set ER32', 'Holding', 540]
  ];
  const t = tl.map((x, i) => ({
    id: uid(),
    code: 'T-0' + (i + 1),
    name: x[0],
    cat: x[1],
    cost: x[2],
    cond: 'good',
    out: null
  }));

  t[1].out = { wid: w[1].id, m: 'VMC 2', job: 'J-2041', t: Date.now() - 2 * H };
  t[3].out = { wid: w[5].id, m: 'VMC 3', job: 'J-2043', t: Date.now() - 5 * H };
  t[4].out = { wid: w[6].id, m: 'VMC 1', job: 'J-2038', t: Date.now() - 30 * H };

  return {
    pw: await sha('admin1234'),
    logo: '',
    od: 12,
    workers: w,
    tools: t,
    days: {},
    log: [{ t: Date.now() - 2 * H, d: dk(0), m: '<b>Bilal R.</b> took End mill Ø10 carbide to VMC 2' }]
  };
}

function save() {
  snap();
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    return true;
  } catch (e) {
    return false;
  }
}

function dkt(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function cur() {
  const o = S.tools.filter((t) => t.out);
  return {
    mu: MACH.map((m) => {
      const u = mstat(m);
      return { m, u: u.tr ? u.u : null };
    }),
    out: o.length,
    od: o.filter((t) => st(t) === 'overdue').length,
    val: S.tools.reduce((a, t) => a + t.cost, 0),
    list: o.map((t) => ({
      name: t.name,
      code: t.code,
      who: wn(t.out.wid),
      m: t.out.m,
      job: t.out.job,
      h: Math.round((Date.now() - t.out.t) / H)
    }))
  };
}

function snap() {
  S.days = S.days || {};
  S.days[dk(0)] = cur();
  const ks = Object.keys(S.days).sort();
  while (ks.length > 400) delete S.days[ks.shift()];
}

function avg(a) {
  return a.reduce((x, y) => x + y, 0) / (a.length || 1);
}

function mst(m) {
  const l = S.ev || [];
  for (let i = 0; i < l.length; i++) {
    if (l[i].m === m) return l[i];
  }
  return null;
}

function mev(m, s, o) {
  S.ev.unshift(Object.assign({ m, s, t: Date.now() }, o));
  S.ev.length = Math.min(S.ev.length, 1000);
  save();
}

function mstat(m) {
  let t0 = new Date();
  t0.setHours(0, 0, 0, 0);
  t0 = t0.getTime();
  const ev = (S.ev || []).filter((e) => e.m === m).reverse();
  const r = { run: 0, stop: 0, idle: 0, why: {} };
  const now = Date.now();

  for (let i = 0; i < ev.length; i++) {
    const a = Math.max(ev[i].t, t0);
    const b = i + 1 < ev.length ? ev[i + 1].t : now;
    if (b > a) {
      const dd = b - a;
      r[ev[i].s] += dd;
      if (ev[i].s === 'stop') {
        const w = ev[i].r || 'Other';
        r.why[w] = (r.why[w] || 0) + dd;
      }
    }
  }
  r.tr = r.run + r.stop + r.idle;
  r.u = r.tr ? Math.round((r.run / r.tr) * 100) : 0;
  return r;
}

function demoEv() {
  const w = S.workers;
  const n = Date.now();
  const E = (m, s, h, o) => Object.assign({ m, s, t: n - h * H }, o || {});
  const id = (i) => (w[i] || {}).id;

  return [
    E('VMC 2', 'stop', 0.3, { r: 'Tool change', job: 'J-2041', wid: id(1) }),
    E('VMC 3', 'run', 0.5, { job: 'J-2043', wid: id(5) }),
    E('VMC 3', 'idle', 1),
    E('VMC 1', 'run', 3, { job: 'J-2038', wid: id(6) }),
    E('VMC 2', 'run', 5, { job: 'J-2041', wid: id(1) }),
    E('VMC 3', 'run', 7, { job: 'J-2040', wid: id(5) })
  ];
}

function machH() {
  return MACH.map((m) => {
    const e = mst(m);
    const z = e ? e.s : 'idle';
    const u = mstat(m);
    return `
      <button class="tag ${z === 'stop' ? 'out' : z === 'idle' ? 'idle' : ''}" data-mach="${m}">
        <span class="hole"></span>
        <span class="tb">
          <b>${m}</b>
          <small class="who">
            <span>${z === 'idle' ? 'No job' : esc(e.job || 'No job number')}</span>
            <span>${z === 'idle' ? '' : esc(wn(e.wid))}</span>
          </small>
          <small>
            <span>Today: ${u.tr ? u.u + '% utilization' : 'no data yet'}</span>
          </small>
        </span>
        <span class="chip ${z === 'run' ? '' : z === 'stop' ? 'out' : 'idle'}">
          ${MS[z]}${z === 'stop' ? ': ' + esc(e.r) : ''}
        </span>
      </button>`;
  }).join('');
}

function machV() {
  const rs = MACH.map((m) => {
    const e = mst(m);
    return e ? e.s : 'idle';
  });
  const us = MACH.map((m) => mstat(m))
    .filter((u) => u.tr)
    .map((u) => u.u);

  return `
    <div class="sum">
      <div><b>${rs.filter((x) => x === 'run').length}</b><span>Running</span></div>
      <div><b>${rs.filter((x) => x === 'stop').length}</b><span>Stopped</span></div>
      <div><b>${us.length ? Math.round(avg(us)) + '%' : '–'}</b><span>Utilization</span></div>
    </div>
    <h2>Machines</h2>
    ${machH()}
    <p class="note">Tap a machine to start a job, pause it with a reason, or finish it.</p>
  `;
}

function plain(s) {
  return String(s)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'");
}

async function pdf(kind) {
  const J = window.jspdf && window.jspdf.jsPDF;
  if (!J) {
    alert('PDF library failed to load. Check your internet connection.');
    return;
  }

  const d = new J({ unit: 'mm', format: 'a4' });
  const W = 210;
  const M = 14;
  let y = 0;
  const GR = [14, 122, 92];
  const INK = [30, 39, 48];
  const MU = [100, 114, 126];
  const k = dk(-day);
  let TT = '';
  let out = 'report';
  const now = new Date().toLocaleString('en-GB');

  function need(h) {
    if (y + h > 282) {
      d.addPage();
      y = 18;
    }
  }

  function tx(t, x, yy, sz, b, c, al) {
    d.setFont('helvetica', b ? 'bold' : 'normal');
    d.setFontSize(sz);
    d.setTextColor.apply(d, c || INK);
    d.text(plain(t), x, yy, al ? { align: al } : undefined);
  }

  function fit(v, bx, by, s) {
    try {
      const p = d.getImageProperties(v);
      const r = Math.min(s / p.width, s / p.height);
      d.addImage(
        v,
        /^data:image\/png/.test(v) ? 'PNG' : 'JPEG',
        bx + (s - p.width * r) / 2,
        by + (s - p.height * r) / 2,
        p.width * r,
        p.height * r
      );
      return true;
    } catch (e) {
      return false;
    }
  }

  function begin(title, period) {
    TT = title;
    d.setFillColor.apply(d, GR);
    d.rect(0, 0, W, 30, 'F');
    tx('Green Bridge Engineering', M, 13, 17, 1, [255, 255, 255]);
    tx(title, M, 21, 11, 0, [255, 255, 255]);
    d.setFillColor(255, 255, 255);
    d.roundedRect(W - M - 22, 4, 22, 22, 3, 3, 'F');
    if (!(S.logo && fit(S.logo, W - M - 20, 6, 18))) {
      tx('GB', W - M - 11, 17, 14, 1, GR, 'center');
    }
    tx(period, M, 38, 9, 0, MU);
    tx('Generated ' + now, W - M, 38, 9, 0, MU, 'right');
    y = 46;
  }

  function sec(t) {
    need(18);
    tx(t, M, y, 12, 1, GR);
    d.setDrawColor.apply(d, GR);
    d.setLineWidth(0.4);
    d.line(M, y + 2, W - M, y + 2);
    y += 9;
  }

  function kpis(a) {
    need(26);
    const n = a.length;
    const gw = (W - 2 * M - (n - 1) * 4) / n;
    a.forEach((x, i) => {
      const bx = M + i * (gw + 4);
      d.setFillColor(240, 243, 245);
      d.roundedRect(bx, y, gw, 19, 2, 2, 'F');
      tx(x[0], bx + 3, y + 6, 8, 0, MU);
      tx(x[1], bx + 3, y + 15, 15, 1);
    });
    y += 26;
  }

  function table(cols, rows, rh) {
    rh = rh || 7;
    const tw = cols.reduce((a, c) => a + c.w, 0);

    function hr() {
      need(rh + 8);
      d.setFillColor.apply(d, GR);
      d.rect(M, y, tw, 7, 'F');
      let x = M;
      cols.forEach((c) => {
        tx(c.h, c.a === 'r' ? x + c.w - 2 : x + 2, y + 4.8, 9, 1, [255, 255, 255], c.a === 'r' ? 'right' : 'left');
        x += c.w;
      });
      y += 7;
    }

    hr();
    if (!rows.length) {
      tx('No records', M + 2, y + 5, 9, 0, MU);
      y += rh + 4;
      return;
    }

    rows.forEach((r, i) => {
      if (y + rh > 282) {
        d.addPage();
        y = 18;
        hr();
      }
      if (i % 2) {
        d.setFillColor(245, 247, 248);
        d.rect(M, y, tw, rh, 'F');
      }
      let x = M;
      cols.forEach((c, j) => {
        const v = r[j];
        if (c.img) {
          if (v) fit(v, x + 2, y + 1, rh - 2);
        } else {
          d.setFont('helvetica', 'normal');
          d.setFontSize(9);
          let t = String(v == null ? '' : plain(v));
          const L = d.splitTextToSize(t, c.w - 4);
          if (L.length > 1) t = L[0].replace(/\s+$/, '') + '...';
          tx(t, c.a === 'r' ? x + c.w - 2 : x + 2, y + rh / 2 + 1.3, 9, c.b, null, c.a === 'r' ? 'right' : 'left');
        }
        x += c.w;
      });
      y += rh;
    });

    d.setDrawColor(226, 231, 235);
    d.setLineWidth(0.2);
    d.line(M, y, M + tw, y);
    y += 7;
  }

  const ut = (a) => a.filter((x) => x.u != null).map((x) => x.u);

  if (kind === 'day') {
    const sn = day === 0 ? cur() : S.days[k];
    begin('Daily report', k);
    if (!sn) {
      sec('Summary');
      tx('No record for this day.', M, y, 10, 0, MU);
      y += 10;
    } else {
      const uu = ut(sn.mu || []);
      kpis([
        ['Tools out', sn.out],
        ['Overdue', sn.od],
        ['Stock value', sn.val.toLocaleString('en-US')],
        ['Utilization', uu.length ? Math.round(avg(uu)) + '%' : '-']
      ]);
      sec('Tools out at end of day');
      table(
        [
          { h: 'Tool', w: 62 },
          { h: 'Code', w: 20 },
          { h: 'Taken by', w: 34 },
          { h: 'Machine', w: 22 },
          { h: 'Job', w: 24 },
          { h: 'Hours', w: 20, a: 'r' }
        ],
        sn.list.map((r) => [r.name, r.code, r.who, r.m, r.job || '-', r.h])
      );
      if (sn.mu) {
        sec('Machine utilization');
        table(
          [
            { h: 'Machine', w: 100 },
            { h: 'Utilization', w: 82, a: 'r' }
          ],
          sn.mu.map((x) => [x.m, x.u == null ? 'no data' : x.u + '%'])
        );
      }
    }
    sec('Activity');
    table(
      [
        { h: 'Time', w: 24 },
        { h: 'Event', w: 158 }
      ],
      S.log
        .filter((l) => (l.d || dkt(l.t)) === k)
        .map((l) => [new Date(l.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), l.m])
    );
    out = 'daily-' + k;
  } else if (kind === 'wk' || kind === 'mo' || kind === 'yr') {
    const N = kind === 'wk' ? 7 : kind === 'mo' ? 30 : 365;
    const nm = { wk: 'Weekly', mo: 'Monthly', yr: 'Annual' }[kind];
    const ks = [];
    for (let q2 = N - 1; q2 >= 0; q2--) ks.push(dk(-q2));
    const ds = ks.map((z) => ({ k: z, s: z === dk(0) ? cur() : S.days[z] })).filter((x) => x.s);
    const lg = S.log.filter((l) => {
      const z = l.d || dkt(l.t);
      return z >= ks[0] && z <= ks[N - 1];
    });
    let all = [];
    ds.forEach((x) => {
      all = all.concat(ut(x.s.mu || []));
    });

    begin(nm + ' report', ks[0] + ' to ' + ks[N - 1]);
    kpis([
      ['Days recorded', ds.length + ' of ' + N],
      ['Avg tools out', ds.length ? avg(ds.map((x) => x.s.out)).toFixed(1) : '-'],
      ['Most overdue', ds.length ? Math.max.apply(null, ds.map((x) => x.s.od)) : '-'],
      ['Utilization', all.length ? Math.round(avg(all)) + '%' : '-']
    ]);

    sec('Machine utilization');
    table(
      [
        { h: 'Machine', w: 100 },
        { h: 'Average', w: 82, a: 'r' }
      ],
      MACH.map((m) => {
        const v = [];
        ds.forEach((x) => {
          (x.s.mu || []).forEach((r) => {
            if (r.m === m && r.u != null) v.push(r.u);
          });
        });
        return [m, v.length ? Math.round(avg(v)) + '%' : 'no data'];
      })
    );

    const cnt = (re) => lg.filter((l) => re.test(l.m)).length;
    sec('Tool activity');
    table(
      [
        { h: 'Measure', w: 100 },
        { h: 'Count', w: 82, a: 'r' }
      ],
      [
        ['Checkouts', cnt(/ took /)],
        ['Returns', cnt(/ returned /)],
        ['Returned worn', cnt(/\(worn\)/)],
        ['Returned broken', cnt(/\(broken\)/)]
      ]
    );

    const ps = {};
    lg.forEach((l) => {
      const m2 = / paused: (.*)$/.exec(l.m);
      if (m2) ps[m2[1]] = (ps[m2[1]] || 0) + 1;
    });
    sec('Machine pauses by reason');
    table(
      [
        { h: 'Reason', w: 100 },
        { h: 'Count', w: 82, a: 'r' }
      ],
      Object.keys(ps)
        .sort((a, b) => ps[b] - ps[a])
        .map((r) => [r, ps[r]])
    );

    const gr = {};
    ds.forEach((x) => {
      const g = kind === 'yr' ? x.k.slice(0, 7) : x.k;
      (gr[g] = gr[g] || []).push(x.s);
    });
    sec(kind === 'yr' ? 'By month' : 'By day');
    table(
      [
        { h: 'Period', w: 46 },
        { h: 'Avg tools out', w: 42, a: 'r' },
        { h: 'Most overdue', w: 42, a: 'r' },
        { h: 'Utilization', w: 52, a: 'r' }
      ],
      Object.keys(gr)
        .sort()
        .map((g) => {
          const a = gr[g];
          let u = [];
          a.forEach((s) => {
            u = u.concat(ut(s.mu || []));
          });
          return [
            g,
            Math.round(avg(a.map((s) => s.out))),
            Math.max.apply(null, a.map((s) => s.od)),
            u.length ? Math.round(avg(u)) + '%' : '-'
          ];
        })
    );
    out = nm.toLowerCase() + '-' + dk(0);
  } else {
    begin('Tool inventory', dk(0));
    kpis([
      ['Tools', S.tools.length],
      ['Out now', S.tools.filter((t) => t.out).length],
      ['Overdue', S.tools.filter((t) => st(t) === 'overdue').length],
      ['Total value', S.tools.reduce((a, t) => a + t.cost, 0).toLocaleString('en-US')]
    ]);
    sec('All tools');
    table(
      [
        { h: 'Photo', w: 18, img: 1 },
        { h: 'Tool', w: 54, b: 1 },
        { h: 'Code', w: 18 },
        { h: 'Category', w: 28 },
        { h: 'Cost', w: 20, a: 'r' },
        { h: 'Status', w: 44 }
      ],
      S.tools.map((t) => [
        t.img || '',
        t.name,
        t.code,
        t.cat,
        t.cost,
        LB[st(t)] + (t.out ? ': ' + wn(t.out.wid) + ', ' + t.out.m : '')
      ]),
      14
    );
    out = 'inventory-' + dk(0);
  }

  const n = d.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    d.setPage(i);
    d.setDrawColor(226, 231, 235);
    d.setLineWidth(0.2);
    d.line(M, 288, W - M, 288);
    tx('Green Bridge Engineering  |  Confidential', M, 293, 8, 0, MU);
    tx('Page ' + i + ' of ' + n, W - M, 293, 8, 0, MU, 'right');
    if (i > 1) {
      tx('Green Bridge Engineering  |  ' + TT, M, 10, 8, 0, MU);
      d.line(M, 12, W - M, 12);
    }
  }

  d.save('green-bridge-' + out + '.pdf');
}

function wn(id) {
  const w = S.workers.find((x) => x.id === id);
  return w ? w.name : 'Removed';
}

function st(t) {
  if (t.cond === 'broken') return 'broken';
  if (t.out) return Date.now() - t.out.t > S.od * H ? 'overdue' : 'out';
  return 'in';
}

function addLog(m) {
  S.log.unshift({ t: Date.now(), d: dk(0), m });
  S.log.length = Math.min(S.log.length, 4000);
}

function logoH() {
  return S.logo ? `<img class="logo" src="${S.logo}" alt="Company logo">` : '<div class="mark">GB</div>';
}

function tagH(t) {
  const s = st(t);
  return `
    <button class="tag ${s}" data-tool="${t.id}">
      ${t.img ? `<img class="thumb" src="${t.img}" alt="">` : '<span class="hole"></span>'}
      <span class="tb">
        <b>${esc(t.name)}</b>
        <small><span>${esc(t.code)}</span><span>${esc(t.cat)}</span></small>
        ${t.out ? `<small class="who"><span>${esc(wn(t.out.wid))}</span><span>${esc(t.out.m)}</span><span>${ago(t.out.t)}</span></small>` : ''}
      </span>
      <span class="chip ${s}">${LB[s]}${t.cond === 'worn' && s === 'in' ? ' (worn)' : ''}</span>
    </button>`;
}

function loginV() {
  return `
    <div class="login">
      ${logoH()}
      <h1>Green Bridge Engineering</h1>
      <div class="empty">Supervisor sign in</div>
      <input id="pw" type="password" placeholder="Password" autocomplete="current-password">
      <div class="err" id="err"></div>
      <button class="btn" data-act="login">Unlock</button>
    </div>`;
}

function homeV() {
  const out = S.tools.filter((t) => t.out);
  const od = S.tools.filter((t) => st(t) === 'overdue');
  const val = S.tools.reduce((a, t) => a + t.cost, 0);

  return `
    <div class="sum">
      <div><b>${out.length}</b><span>Tools out</span></div>
      <div class="${od.length ? 'bad' : ''}"><b>${od.length}</b><span>Overdue</span></div>
      <div><b>${val.toLocaleString()}</b><span>Stock value</span></div>
    </div>
    <h2>Machines</h2>
    ${machH()}
    <h2>Needs attention</h2>
    ${od.length ? od.map(tagH).join('') : '<p class="empty">Nothing overdue. Every tool is accounted for.</p>'}
    <h2>Out right now</h2>
    ${out.length ? out.map(tagH).join('') : '<p class="empty">All tools are in the crib.</p>'}
    <h2>Recent activity</h2>
    <div class="log">
      ${S.log.slice(0, 6).map((l) => `<p>${l.m} <small>${ago(l.t)}</small></p>`).join('') || '<p>No activity yet.</p>'}
    </div>`;
}

function toolsV() {
  const filters = [['all', 'All'], ['in', 'In stock'], ['out', 'Out'], ['overdue', 'Overdue']];
  return `
    <input class="srch" id="q" placeholder="Search tool name or code" value="${esc(q)}">
    <div class="fl">
      ${filters.map((f) => `<button data-flt="${f[0]}" class="${flt === f[0] ? 'on' : ''}">${f[1]}</button>`).join('')}
    </div>
    <div id="list">${listH()}</div>
    <button class="fab" data-act="addtool">+ Add tool</button>`;
}

function listH() {
  const l = S.tools.filter((t) => {
    const s = st(t);
    const matchFlt = flt === 'all' || flt === s || (flt === 'out' && s === 'overdue');
    const matchQ = (t.name + t.code + t.cat).toLowerCase().includes(q.toLowerCase());
    return matchFlt && matchQ;
  });
  return l.map(tagH).join('') || '<p class="empty">No tools match.</p>';
}

function reportV() {
  const d = [];
  for (let i = 0; i < 14; i++) {
    const x = new Date();
    x.setDate(x.getDate() - i);
    d.push(`<button data-day="${i}" class="${day === i ? 'on' : ''}"><span>${x.toLocaleDateString('en', { weekday: 'short' })}</span><b>${x.getDate()}</b></button>`);
  }

  const k = dk(-day);
  const sn = day === 0 ? cur() : S.days[k];
  const ev = S.log.filter((l) => (l.d || dkt(l.t)) === k);

  return `
    <div class="days">${d.join('')}</div>
    ${sn ? `
      <div class="sum">
        <div><b>${sn.out}</b><span>Tools out</span></div>
        <div class="${sn.od ? 'bad' : ''}"><b>${sn.od}</b><span>Overdue</span></div>
        <div><b>${sn.val.toLocaleString()}</b><span>Stock value</span></div>
      </div>
      <h2>Out at end of day</h2>
      ${sn.list.map((r) => `
        <div class="sh">
          <header><b>${esc(r.name)}</b><span>${esc(r.m)}</span></header>
          <span class="empty">${esc(r.who)}, job ${esc(r.job || 'none')}, ${r.h}h out</span>
        </div>`).join('') || '<p class="empty">No tools were out.</p>'}
    ` : '<p class="empty">No record for this day. Records are saved on days the app is opened.</p>'}
    ${sn && sn.mu ? `
      <h2>Machine utilization</h2>
      ${sn.mu.map((x) => `<div class="sh"><header><b>${x.m}</b><span>${x.u == null ? 'no data' : x.u + '%'}</span></header></div>`).join('')}
    ` : ''}
    <h2>Activity</h2>
    <div class="log">${ev.map((l) => `<p>${l.m}</p>`).join('') || '<p>No activity.</p>'}</div>
    <button class="btn" data-act="pdfday">Download day report (PDF)</button>
    <h2>Summary reports</h2>
    <div class="row3">
      <button class="btn alt" data-act="pdfwk">Weekly</button>
      <button class="btn alt" data-act="pdfmo">Monthly</button>
      <button class="btn alt" data-act="pdfyr">Annual</button>
    </div>
    <button class="btn alt" data-act="pdfall">Download full inventory (PDF)</button>`;
}

function sheetV() {
  let h = '';
  const s = sheet;

  if (s.t === 'tool') {
    const t = S.tools.find((x) => x.id === s.id);
    const z = st(t);
    h = `
      ${t.img ? `<img class="thumb" style="width:100%;height:180px;margin-bottom:10px" src="${t.img}" alt="">` : ''}
      <h3>${esc(t.name)}</h3>
      <div class="tb"><small><span>${esc(t.code)}</span><span>${esc(t.cat)}</span><span>Cost ${t.cost}</span></small></div>
      <label>${t.img ? 'Change photo' : 'Add photo'}</label>
      <input id="ph" type="file" accept="image/*" data-pt="${t.id}">`;

    if (t.cond === 'broken') {
      h += `<p class="empty">This tool was returned broken.</p><button class="btn" data-act="replace" data-id="${t.id}">Mark as replaced</button>`;
    } else if (t.out) {
      h += `
        <p><span class="chip ${z}">${LB[z]}</span></p>
        <p>With <b>${esc(wn(t.out.wid))}</b> on ${esc(t.out.m)}, job ${esc(t.out.job || 'none')}, taken ${ago(t.out.t)}.</p>
        <div class="row3">
          <button class="btn" data-ret="good" data-id="${t.id}">Good</button>
          <button class="btn alt" data-ret="worn" data-id="${t.id}">Worn</button>
          <button class="btn warn" data-ret="broken" data-id="${t.id}">Broken</button>
        </div>
        <p class="note">Choose the condition to return it.</p>`;
    } else {
      h += `
        <label>Who is taking it?</label>
        <select id="cw">${S.workers.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        <label>Machine</label>
        <select id="cm">${MACH.map((m) => `<option>${m}</option>`).join('')}</select>
        <label>Job number</label>
        <input id="cj" placeholder="e.g. J-2050">
        <button class="btn" data-act="checkout" data-id="${t.id}">Check out</button>`;
    }
  } else if (s.t === 'mach') {
    const mm = s.m;
    const me = mst(mm);
    const mz = me ? me.s : 'idle';
    const mu = mstat(mm);
    const why = Object.keys(mu.why).map((k) => `${k} ${Math.round(mu.why[k] / 6e4)} min`).join(', ');

    h = `
      <h3>${mm}</h3>
      <p><span class="chip ${mz === 'run' ? '' : mz === 'stop' ? 'out' : 'idle'}">${MS[mz]}${mz === 'stop' ? ': ' + esc(me.r) : ''}</span></p>
      ${mz !== 'idle' ? `<p>Job <b>${esc(me.job || 'none')}</b>, ${esc(wn(me.wid))}, since ${ago(me.t)}.</p>` : ''}
      ${mu.tr ? `<p class="empty">Today: ${Math.round(mu.run / 6e4)} min running, utilization ${mu.u}%${why ? '. Stops: ' + esc(why) : ''}</p>` : ''}`;

    if (mz === 'idle') {
      h += `
        <label>Operator</label>
        <select id="mw">${S.workers.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select>
        <label>Job number</label>
        <input id="mj" placeholder="e.g. J-2050">
        <button class="btn" data-act="mstart" data-m="${mm}">Start job</button>`;
    } else if (mz === 'run') {
      h += `
        <label>Reason for pausing</label>
        <select id="mr">${RS.map((x) => `<option>${x}</option>`).join('')}</select>
        <button class="btn alt" data-act="mstop" data-m="${mm}">Pause machine</button>
        <button class="btn" data-act="mfin" data-m="${mm}">Finish job</button>`;
    } else {
      h += `
        <button class="btn" data-act="mres" data-m="${mm}">Resume</button>
        <button class="btn alt" data-act="mfin" data-m="${mm}">Finish job</button>`;
    }
  } else if (s.t === 'add') {
    h = `
      <h3>Add tool</h3>
      <label>Name</label><input id="an" placeholder="e.g. End mill Ø12">
      <label>Category</label><input id="ac" placeholder="Milling, Drilling…">
      <label>Cost</label><input id="ao" type="number" inputmode="decimal" placeholder="0">
      <label>Photo</label>
      <div id="pv">${pend ? `<img class="thumb" style="width:100%;height:160px;margin-bottom:8px" src="${pend}" alt="">` : ''}</div>
      <input id="ph" type="file" accept="image/*">
      <a id="web" class="btn alt" style="display:block;text-align:center;text-decoration:none" target="_blank" rel="noopener" href="https://www.google.com/search?tbm=isch&q=cutting+tool">Find photo online</a>
      <p class="note">Opens image search in a new tab. Save the picture you like, then pick it above.</p>
      <button class="btn" data-act="saveadd">Save tool</button>`;
  } else {
    h = `
      <h3>Settings</h3>
      <label>Company logo</label><input id="lg" type="file" accept="image/*">
      <label>New password</label><input id="np" type="password" placeholder="Leave empty to keep">
      <label>Mark tool overdue after (hours)</label><input id="od" type="number" value="${S.od}">
      <button class="btn" data-act="savesettings">Save settings</button>
      <h3 style="margin-top:22px">Workers</h3>
      ${S.workers.map((w) => `<div class="wl" style="cursor:default"><span>${esc(w.name)}</span><button class="chip overdue" style="border:0;cursor:pointer" data-rw="${w.id}">Remove</button></div>`).join('')}
      <label>Add worker</label><input id="nw" placeholder="Full name">
      <button class="btn alt" data-act="addworker">Add worker</button>
      <button class="btn warn" data-act="logout">Sign out</button>
      <p class="note">Prototype: data is saved on this device only. Moving it to the company server makes it shared across phones.</p>`;
  }

  return `<div class="sheetbg" data-act="bg"><div class="sheet">${h}</div></div>`;
}

function shellV() {
  const T = { home: 'Overview', tools: 'Tool crib', mach: 'Machines', report: 'Reports' };
  const ic = { home: '⌂', tools: '⚙', mach: '▶', report: '▤' };
  const content = tab === 'home' ? homeV() : tab === 'tools' ? toolsV() : tab === 'mach' ? machV() : reportV();

  return `
    <div class="hdr">
      ${logoH()}
      <div><h1>Green Bridge</h1><small>${T[tab]}</small></div>
      <span class="sp"></span>
      <button class="ib" data-act="settings" aria-label="Settings">☰</button>
    </div>
    <main>${content}</main>
    <nav class="nav">
      ${['home', 'tools', 'mach', 'report'].map((k) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}"><span>${ic[k]}</span>${T[k]}</button>`).join('')}
    </nav>`;
}

function render() {
  $('#app').innerHTML = (authed ? shellV() : loginV()) + (authed && sheet ? sheetV() : '');
}

function shrink(file, cb, mx, ty) {
  const r = new FileReader();
  r.onload = () => {
    const im = new Image();
    im.onload = () => {
      const m = mx || 256;
      const k = Math.min(1, m / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = im.width * k;
      c.height = im.height * k;
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      cb(c.toDataURL(ty || 'image/png', 0.8));
    };
    im.src = r.result;
  };
  r.readAsDataURL(file);
}

async function act(e) {
  const el = e.target.closest('[data-act],[data-tab],[data-tool],[data-flt],[data-day],[data-mach],[data-ret],[data-rw]');
  if (!el) return;
  const d = el.dataset;
  const a = d.act;

  if (a === 'bg' && e.target !== el) return;

  if (a === 'login') {
    const h = await sha($('#pw').value);
    if (h === S.pw) {
      authed = true;
      try { sessionStorage.setItem('gbe-auth', '1'); } catch (x) {}
      render();
    } else {
      $('#err').textContent = 'Wrong password. Try again.';
    }
    return;
  }

  if (d.tab) { tab = d.tab; render(); return; }
  if (d.tool) { sheet = { t: 'tool', id: d.tool }; render(); return; }
  if (d.mach) { sheet = { t: 'mach', m: d.mach }; render(); return; }

  if (a === 'mstart') {
    const mw = $('#mw').value;
    const mj = $('#mj').value.trim();
    mev(d.m, 'run', { job: mj, wid: mw });
    addLog(`<b>${esc(wn(mw))}</b> started ${esc(mj || 'a job')} on ${d.m}`);
    save();
    sheet = null;
    render();
    return;
  }

  if (a === 'mstop') {
    const ml = mst(d.m);
    const mr = $('#mr').value;
    mev(d.m, 'stop', { job: ml.job, wid: ml.wid, r: mr });
    addLog(`${d.m} paused: ${esc(mr)}`);
    save();
    sheet = null;
    render();
    return;
  }

  if (a === 'mres') {
    const mq = mst(d.m);
    mev(d.m, 'run', { job: mq.job, wid: mq.wid });
    addLog(`${d.m} resumed`);
    save();
    sheet = null;
    render();
    return;
  }

  if (a === 'mfin') {
    const mf = mst(d.m);
    addLog(`${d.m} finished ${esc(mf.job || 'the job')}`);
    mev(d.m, 'idle', {});
    save();
    sheet = null;
    render();
    return;
  }

  if (d.flt) { flt = d.flt; render(); return; }
  if (d.day) { day = +d.day; render(); return; }
  if (a === 'close' || a === 'bg') { sheet = null; pend = ''; render(); return; }
  if (a === 'settings') { sheet = { t: 'set' }; render(); return; }
  if (a === 'addtool') { pend = ''; sheet = { t: 'add' }; render(); return; }

  if (a && a.indexOf('pdf') === 0) {
    pdf({ pdfday: 'day', pdfall: 'all', pdfwk: 'wk', pdfmo: 'mo', pdfyr: 'yr' }[a]);
    return;
  }

  if (a === 'logout') {
    authed = false;
    sheet = null;
    try { sessionStorage.removeItem('gbe-auth'); } catch (x) {}
    render();
    return;
  }

  if (a === 'checkout') {
    const t = S.tools.find((x) => x.id === d.id);
    const w = $('#cw').value;
    const m = $('#cm').value;
    const j = $('#cj').value.trim();
    t.out = { wid: w, m, job: j, t: Date.now() };
    addLog(`<b>${esc(wn(w))}</b> took ${esc(t.name)} to ${m}`);
    save();
    sheet = null;
    render();
    return;
  }

  if (d.ret) {
    const t2 = S.tools.find((x) => x.id === d.id);
    const who = wn(t2.out.wid);
    t2.cond = d.ret;
    t2.out = null;
    addLog(`<b>${esc(who)}</b> returned ${esc(t2.name)} (${d.ret})`);
    save();
    sheet = null;
    render();
    return;
  }

  if (a === 'replace') {
    const t3 = S.tools.find((x) => x.id === d.id);
    t3.cond = 'good';
    addLog(`${esc(t3.name)} replaced`);
    save();
    sheet = null;
    render();
    return;
  }

  if (a === 'saveadd') {
    const n = $('#an').value.trim();
    if (!n) return;
    S.tools.push({
      id: uid(),
      code: 'T-' + String(S.tools.length + 1).padStart(2, '0'),
      name: n,
      cat: $('#ac').value.trim() || 'General',
      cost: +$('#ao').value || 0,
      img: pend,
      cond: 'good',
      out: null
    });
    pend = '';
    save();
    sheet = null;
    render();
    return;
  }

  if (a === 'addworker') {
    const nw = $('#nw').value.trim();
    if (!nw) return;
    S.workers.push({ id: uid(), name: nw });
    save();
    render();
    return;
  }

  if (d.rw) {
    S.workers = S.workers.filter((w) => w.id !== d.rw);
    save();
    render();
    return;
  }

  if (a === 'savesettings') {
    const np = $('#np').value;
    if (np) S.pw = await sha(np);
    S.od = +$('#od').value || 12;
    const f = $('#lg').files[0];
    if (f) {
      shrink(f, (u) => {
        S.logo = u;
        save();
        sheet = null;
        render();
      });
    } else {
      save();
      sheet = null;
      render();
    }
  }
}

document.addEventListener('click', act);

document.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    q = e.target.value;
    $('#list').innerHTML = listH();
  }
  if (e.target.id === 'an') {
    $('#web').href = 'https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(e.target.value + ' cutting tool');
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id !== 'ph' || !el.files[0]) return;
  shrink(
    el.files[0],
    (u) => {
      if (el.dataset.pt) {
        const t = S.tools.find((x) => x.id === el.dataset.pt);
        t.img = u;
        if (!save()) alert('Storage is full. Remove some photos.');
        render();
      } else {
        pend = u;
        $('#pv').innerHTML = `<img class="thumb" style="width:100%;height:160px;margin-bottom:8px" src="${u}" alt="">`;
      }
    },
    360,
    'image/jpeg'
  );
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'pw') {
    document.querySelector('[data-act="login"]').click();
  }
});

(async function init() {
  try {
    const r = localStorage.getItem(KEY);
    if (r) S = JSON.parse(r);
  } catch (e) {}
  if (!S) S = await seed();
  if (!S.ev) S.ev = demoEv();
  save();
  try {
    authed = sessionStorage.getItem('gbe-auth') === '1';
  } catch (e) {}
  render();
})();
