// Wastewater treatment (BSM1) digital twin · chart.js
// Canvas charts of the trends and the labs.
function nice(lo, hi, n = 5) {
  const span = hi - lo || 1,
    step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0) || mag * 10;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

// line chart on a canvas (axes, series, limits, event lines)
export function drawChart(n, e) {
  if (!n || n.offsetParent === null) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = n.clientWidth;
  const h = n.clientHeight;
  n.width = Math.round(w * dpr);
  n.height = Math.round(h * dpr);
  const g = n.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  let a = 52;
  let R = 12;
  const T = e.title ? 22 : 10;
  let B = 30;
  const all = e.series.flatMap((sery) => sery.pts).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!all.length) {
    g.fillStyle = '#646569';
    g.font = '13px "Red Hat Text",sans-serif';
    g.fillText(e.empty || 'Run the experiment to see results here.', a, h / 2);
    return;
  }
  let [u, d] = e.xr || [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  let [f, v] = e.yr || [
    Math.min(...all.map((p) => p[1]), ...(e.hlines || []).map((h) => h.y)),
    Math.max(...all.map((p) => p[1]), ...(e.hlines || []).map((h) => h.y)),
  ];
  if (d === u) d = u + 1;
  if (v - f < 1e-9) {
    f -= 0.5;
    v += 0.5;
  }
  if (!e.yr) {
    const p = (v - f) * 0.08;
    f -= p;
    v += p;
  }
  const fn = (x) => a + ((x - u) / (d - u)) * (w - a - R);
  const fn2 = (y) => h - B - ((y - f) / (v - f)) * (h - B - T);
  g.font = '500 10.5px "Red Hat Mono",monospace';
  g.strokeStyle = '#2827281a';
  g.fillStyle = '#646569';
  for (const v2 of nice(f, v)) {
    g.beginPath();
    g.moveTo(a, fn2(v2));
    g.lineTo(w - R, fn2(v2));
    g.stroke();
    g.textAlign = 'right';
    g.fillText(+v2.toPrecision(6), a - 5, fn2(v2) + 3);
  }
  for (const v of nice(u, d, 6)) {
    g.textAlign = 'center';
    g.fillText(+v.toPrecision(6), fn(v), h - B + 14);
  }
  g.strokeStyle = '#28272855';
  g.beginPath();
  g.moveTo(a, T);
  g.lineTo(a, h - B);
  g.lineTo(w - R, h - B);
  g.stroke();
  g.font = '600 11px "Red Hat Text",sans-serif';
  g.fillStyle = '#282728';
  if (e.title) {
    g.textAlign = 'left';
    g.fillText(e.title, a, 14);
  }
  g.textAlign = 'center';
  g.fillStyle = '#646569';
  g.fillText(e.xlab || '', (a + w - R) / 2, h - 3);
  g.save();
  g.translate(11, (T + h - B) / 2);
  g.rotate(-Math.PI / 2);
  g.fillText(e.ylab || '', 0, 0);
  g.restore();
  for (const v of e.vlines || []) {
    g.strokeStyle = v.color || '#9b000066';
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(fn(v.x), T);
    g.lineTo(fn(v.x), h - B);
    g.stroke();
    g.setLineDash([]);
    if (v.label) {
      g.fillStyle = v.color || '#9b0000';
      g.textAlign = 'left';
      g.font = '600 10px "Red Hat Text",sans-serif';
      g.fillText(v.label, fn(v.x) + 3, T + 10);
    }
  }
  for (const h of e.hlines || []) {
    g.strokeStyle = h.color || '#282728aa';
    g.setLineDash([5, 4]);
    g.beginPath();
    g.moveTo(a, fn2(h.y));
    g.lineTo(w - R, fn2(h.y));
    g.stroke();
    g.setLineDash([]);
    if (h.label) {
      g.fillStyle = h.color || '#282728';
      g.textAlign = 'right';
      g.font = '600 10px "Red Hat Text",sans-serif';
      g.fillText(h.label, w - R - 2, fn2(h.y) - 3);
    }
  }
  g.save();
  g.beginPath();
  g.rect(a, T - 2, w - a - R, h - B - T + 4);
  g.clip();
  for (const s of e.series) {
    g.strokeStyle = g.fillStyle = s.color || '#c5050c';
    g.lineWidth = s.width || 1.6;
    g.setLineDash(s.dash || []);
    if (s.dots) {
      for (const p of s.pts) {
        g.beginPath();
        g.arc(fn(p[0]), fn2(p[1]), s.r || 2.4, 0, 7);
        g.fill();
      }
    } else if (s.bars) {
      for (const p of s.pts) g.fillRect(fn(p[0]) - 6, Math.min(fn2(0), fn2(p[1])), 12, Math.abs(fn2(p[1]) - fn2(0)));
    } else {
      g.beginPath();
      let w = false;
      for (const p of s.pts) {
        if (!Number.isFinite(p[1])) {
          w = false;
          continue;
        }
        if (w) {
          g.lineTo(fn(p[0]), fn2(p[1]));
        } else {
          g.moveTo(fn(p[0]), fn2(p[1]));
        }
        w = true;
      }
      g.stroke();
    }
    if (s.marks)
      for (const p of s.marks) {
        g.beginPath();
        g.arc(fn(p[0]), fn2(p[1]), 5, 0, 7);
        g.lineWidth = 2;
        g.stroke();
      }
  }
  g.restore();
  g.setLineDash([]);
  g.lineWidth = 1;
  const leg = e.series.filter((s) => s.label);
  if (leg.length) {
    g.font = '600 10.5px "Red Hat Text",sans-serif';
    let x = a + 8;
    const y = T + 6;
    for (const s of leg) {
      const w = g.measureText(s.label).width;
      g.fillStyle = '#ffffffd9';
      g.fillRect(x - 3, y - 4, w + 26, 15);
      g.fillStyle = g.strokeStyle = s.color;
      g.setLineDash(s.dash || []);
      g.lineWidth = 2;
      if (s.dots) {
        g.beginPath();
        g.arc(x + 8, y + 3, 3, 0, 7);
        g.fill();
      } else {
        g.beginPath();
        g.moveTo(x, y + 3);
        g.lineTo(x + 16, y + 3);
        g.stroke();
      }
      g.setLineDash([]);
      g.fillStyle = '#282728';
      g.textAlign = 'left';
      g.fillText(s.label, x + 20, y + 7);
      x += w + 32;
    }
    g.lineWidth = 1;
  }
}
