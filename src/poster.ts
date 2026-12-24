import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesUrl from 'world-atlas/countries-50m.json?url';
import type { AtlasData, MajorClade } from './types';
import { fmtYear } from './charts/ltt';
import { fmtMen } from './charts/geoExplorer';

const STACK_KEYS = ['R-Z2103', 'R-DF27', 'R-U152', 'R-S1194', 'R-DF19', 'R-L238', 'R-U106', 'R-L21'];

function drawRibbon(data: AtlasData) {
  const el = document.getElementById('p-ribbon')!;
  const W = 770;
  const H = 370;
  const m = { top: 22, right: 14, bottom: 30, left: 42 };

  const bins = data.ltt.bins.filter((b) => b <= 800);
  const keys = STACK_KEYS.filter((k) => data.ltt.series[k]);
  const rows: Record<string, number>[] = bins.map((b, i) => {
    const row: Record<string, number> = { year: b };
    let sum = 0;
    for (const k of keys) {
      row[k] = Math.max(0, data.ltt.series[k].ci_smoothed_per_century[i]);
      sum += row[k];
    }
    for (const k of keys) row[k] = sum > 0.05 ? (row[k] / sum) * 100 : 0;
    return row;
  });

  const stacked = d3.stack<Record<string, number>>().keys(keys)(rows);
  const x = d3.scaleLinear().domain([bins[0], bins[bins.length - 1]]).range([m.left, W - m.right]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - m.bottom, m.top]);

  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');

  const area = d3
    .area<d3.SeriesPoint<Record<string, number>>>()
    .x((d) => x(d.data.year))
    .y0((d) => y(d[0]))
    .y1((d) => y(d[1]))
    .curve(d3.curveMonotoneX);

  svg
    .append('g')
    .selectAll('path')
    .data(stacked)
    .join('path')
    .attr('d', area)
    .attr('fill', (d) => data.ltt.series[d.key].color)
    .attr('fill-opacity', 0.9)
    .attr('stroke', '#ffffff')
    .attr('stroke-width', 0.6);

  const actCuts = [
    [-4500, 'Act I · Steppe'],
    [-3000, 'Act II · Beaker'],
    [-1900, 'Act III · North Sea'],
    [-900, 'Act IV · Iron'],
    [-200, 'Act V · Insular'],
  ] as const;

  for (const [yr, lbl] of actCuts) {
    const xx = x(yr);
    svg.append('line').attr('x1', xx).attr('x2', xx).attr('y1', m.top).attr('y2', H - m.bottom).attr('stroke', 'rgba(255,255,255,0.55)').attr('stroke-dasharray', '3,3');
    svg.append('text').attr('x', xx + 4).attr('y', m.top - 6).attr('font-size', 9.5).attr('font-weight', 700).attr('fill', '#334155').text(lbl);
  }

  for (const layer of stacked) {
    let bestI = -1;
    let bestH = 0;
    for (let i = 5; i < layer.length - 5; i++) {
      const th = layer[i][1] - layer[i][0];
      if (th > bestH) {
        bestH = th;
        bestI = i;
      }
    }
    if (bestI >= 0 && bestH >= 12) {
      const pt = layer[bestI];
      const cx = Math.max(m.left + 58, Math.min(W - m.right - 58, x(pt.data.year)));
      const cy = y((pt[0] + pt[1]) / 2);
      svg
        .append('text')
        .attr('x', cx)
        .attr('y', cy + 4)
        .attr('text-anchor', 'middle')
        .attr('font-size', bestH >= 24 ? 12 : 10)
        .attr('font-weight', 800)
        .attr('fill', '#ffffff')
        .attr('paint-order', 'stroke')
        .attr('stroke', 'rgba(15,23,42,0.5)')
        .attr('stroke-width', 3)
        .text(`${data.ltt.series[layer.key].short_label} (${Math.round(bestH)}%)`);
    }
  }

  svg
    .append('g')
    .attr('transform', `translate(0,${H - m.bottom})`)
    .call(d3.axisBottom(x).ticks(8).tickFormat((d) => fmtYear(Number(d))))
    .selectAll('text')
    .attr('font-size', 10);
  svg
    .append('g')
    .attr('transform', `translate(${m.left},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat((d) => `${d}%`))
    .selectAll('text')
    .attr('font-size', 10);
}

function drawMap(data: AtlasData, countriesAtlas: unknown) {
  const legendEl = document.getElementById('p-map-legend')!;
  legendEl.innerHTML = data.ancient.buckets
    .slice(0, 9)
    .map((b) => `<span><span class="ldot" style="background:${b.color}"></span>${b.key}</span>`)
    .join('');

  const el = document.getElementById('p-map')!;
  const W = 710;
  const H = 355;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const world = feature(countriesAtlas as any, (countriesAtlas as any).objects.countries) as any;
  const proj = d3.geoMercator().center([18, 49]).scale(475).translate([W / 2, H / 2]);
  const path = d3.geoPath(proj);

  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');
  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8').attr('rx', 6);
  svg
    .append('g')
    .selectAll('path')
    .data(world.features)
    .join('path')
    .attr('d', path as never)
    .attr('fill', '#fdfcf9')
    .attr('stroke', '#cbd5e1')
    .attr('stroke-width', 0.65);

  svg
    .append('g')
    .selectAll('circle')
    .data(data.ancient.geocoded)
    .join('circle')
    .attr('cx', (d) => (proj([d.lon!, d.lat!]) || [-99, -99])[0])
    .attr('cy', (d) => (proj([d.lon!, d.lat!]) || [-99, -99])[1])
    .attr('r', 3.2)
    .attr('fill', (d) => d.color)
    .attr('fill-opacity', 0.78)
    .attr('stroke', '#ffffff')
    .attr('stroke-width', 0.45);

  // Empirical median centroid arrows matching the caption
  const med = (arr: number[]) => [...arr].sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  const cen = (fn: (a: (typeof data.ancient.geocoded)[number]) => boolean): [number, number] | null => {
    const pts = data.ancient.geocoded.filter((a) => a.lat != null && a.lon != null && fn(a));
    return pts.length >= 3 ? [med(pts.map((p) => p.lon!)), med(pts.map((p) => p.lat!))] : null;
  };
  const steppe = cen((a) => a.major_clade === 'R-Z2103' && (a.year_mean ?? 0) <= -2400) || [44, 49];
  const beaker = cen((a) => /bell beaker/i.test(a.culture || '')) || [10.5, 49.5];
  const routes = [
    { from: steppe, to: beaker, color: '#0f172a' },
    ...[
      { to: cen((a) => a.major_clade === 'R-Z2103' && (a.year_mean ?? 0) > -2400 && (a.year_mean ?? 0) <= 0), from: steppe, color: '#7C3AED' },
      { to: cen((a) => a.major_clade === 'R-L21' && (a.year_mean ?? 0) <= 0), from: beaker, color: '#16A34A' },
      { to: cen((a) => a.major_clade === 'R-DF27' && (a.year_mean ?? 0) <= 0), from: beaker, color: '#DC2626' },
      { to: cen((a) => a.major_clade === 'R-U152' && (a.year_mean ?? 0) <= 0), from: beaker, color: '#D97706' },
      { to: cen((a) => a.major_clade === 'R-U106' && (a.year_mean ?? 0) <= 500), from: beaker, color: '#2563EB' },
    ].filter((r): r is { from: [number, number]; to: [number, number]; color: string } => r.to !== null),
  ];
  const defs = svg.append('defs');
  for (const r of routes) {
    const mid = `pa-${r.color.replace('#', '')}`;
    defs.append('marker').attr('id', mid).attr('viewBox', '0 0 10 10').attr('refX', 7).attr('refY', 5).attr('markerWidth', 5.5).attr('markerHeight', 5.5).attr('orient', 'auto-start-reverse').append('path').attr('d', 'M 0 1.5 L 10 5 L 0 8.5 z').attr('fill', r.color);
    const p1 = proj(r.from);
    const p2 = proj(r.to);
    if (!p1 || !p2) continue;
    const mx = (p1[0] + p2[0]) / 2;
    const my = (p1[1] + p2[1]) / 2 - 18;
    svg.append('path').attr('d', `M ${p1[0]},${p1[1]} Q ${mx},${my} ${p2[0]},${p2[1]}`).attr('fill', 'none').attr('stroke', '#ffffff').attr('stroke-width', 4).attr('stroke-opacity', 0.7);
    svg.append('path').attr('d', `M ${p1[0]},${p1[1]} Q ${mx},${my} ${p2[0]},${p2[1]}`).attr('fill', 'none').attr('stroke', r.color).attr('stroke-width', 2.2).attr('stroke-dasharray', '5,3').attr('marker-end', `url(#${mid})`);
  }
}

function drawHeatmap(data: AtlasData) {
  const el = document.getElementById('p-heatmap')!;
  const pickCountries = [
    'Ireland', 'United Kingdom', 'Spain', 'Portugal', 'France', 'Belgium',
    'Netherlands', 'Germany', 'Switzerland', 'Italy', 'Denmark', 'Norway',
    'Czech Republic', 'Armenia', 'Turkey',
  ];
  const cols = data.heatmap.clades;
  const cellMap = new Map(data.heatmap.cells.map((c) => [`${c.country}|${c.clade}`, c]));
  const colMax = new Map<string, number>();
  for (const col of cols) {
    let mx = 0.01;
    for (const country of pickCountries) {
      const v = cellMap.get(`${country}|${col.clade}`)?.prevalence_pct ?? 0;
      if (v > mx) mx = v;
    }
    colMax.set(col.clade, mx);
  }

  const head = cols.map((c) => `<th><span class="ldot" style="background:${c.color}"></span>${c.label.replace('R-', '')}</th>`).join('');
  const rows = pickCountries
    .map((country) => {
      const tds = cols
        .map((col) => {
          const v = cellMap.get(`${country}|${col.clade}`)?.prevalence_pct;
          const mx = colMax.get(col.clade) || 1;
          const r = v && v > 0 ? Math.min(1, v / mx) : 0;
          const bg = r > 0 ? d3.color(col.color)?.copy({ opacity: 0.09 + r * 0.72 }).formatRgb() ?? 'transparent' : 'transparent';
          const fg = r > 0.56 ? '#ffffff' : '#0f172a';
          const txt = v == null ? '—' : v >= 1 ? `${v.toFixed(1)}%` : v > 0 ? `${v.toFixed(2)}%` : '0%';
          return `<td style="background:${bg};color:${fg};font-weight:${r > 0.45 ? 700 : 500};">${txt}</td>`;
        })
        .join('');
      return `<tr><td>${country}</td>${tds}</tr>`;
    })
    .join('');

  el.innerHTML = `<table class="hm-table"><thead><tr><th>Country</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

function drawBias(data: AtlasData) {
  const el = document.getElementById('p-bias')!;
  const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));
  const keys = ['R-L21', 'R-U106', 'R-DF27', 'R-U152', 'R-Z2103', 'R-DF19', 'R-S1194', 'R-L238', 'R-V88'];
  const items = keys
    .map((k) => cladeMap.get(k))
    .filter((c): c is MajorClade => Boolean(c))
    .map((c) => ({
      clade: c.clade,
      color: c.color,
      kits: c.global_testers,
      estMen: c.countries.filter((x) => !x.is_diaspora && x.est_living_men !== null).reduce((a, x) => a + (x.est_living_men || 0), 0),
    }));
  const sK = d3.sum(items, (d) => d.kits) || 1;
  const sM = d3.sum(items, (d) => d.estMen) || 1;
  const rows = items
    .map((d) => ({ ...d, kitPct: (d.kits / sK) * 100, menPct: (d.estMen / sM) * 100, delta: (d.estMen / sM) * 100 - (d.kits / sK) * 100 }))
    .sort((a, b) => b.menPct - a.menPct);

  const W = 710;
  const H = 355;
  const m = { top: 22, right: 160, bottom: 26, left: 66 };
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).style('width', '100%').style('height', '100%');

  const maxP = d3.max(rows, (d) => Math.max(d.kitPct, d.menPct)) || 40;
  const x = d3.scaleLinear().domain([0, maxP * 1.12]).nice().range([m.left, W - m.right]);
  const y = d3.scaleBand<string>().domain(rows.map((d) => d.clade)).range([m.top, H - m.bottom]).padding(0.2);

  const lg = svg.append('g').attr('transform', `translate(${m.left}, 11)`);
  lg.append('rect').attr('width', 10).attr('height', 7).attr('y', -6).attr('rx', 2).attr('fill', '#94a3b8');
  lg.append('text').attr('x', 14).attr('y', 0).attr('font-size', 9.5).attr('fill', '#475569').text('Top: FTDNA Kits (%)');
  ['#2563eb', '#dc2626', '#16a34a', '#d97706'].forEach((col, i) => {
    lg.append('rect').attr('x', 136 + i * 3).attr('width', 3).attr('height', 7).attr('y', -6).attr('fill', col);
  });
  lg.append('text').attr('x', 152).attr('y', 0).attr('font-size', 9.5).attr('font-weight', 700).attr('fill', '#0f172a').text('Bottom: Est. Old-World Living Men (%)');

  const bh = Math.max(8, Math.floor((y.bandwidth() - 2) / 2));
  for (const d of rows) {
    const y0 = y(d.clade)!;
    const kw = Math.max(2, x(d.kitPct) - m.left);
    const mw = Math.max(2, x(d.menPct) - m.left);
    svg.append('rect').attr('x', m.left).attr('y', y0).attr('width', kw).attr('height', bh).attr('fill', '#94a3b8').attr('rx', 2);
    svg.append('text').attr('x', m.left + kw + 4).attr('y', y0 + bh - 1).attr('font-size', 8.6).attr('font-weight', 600).attr('fill', '#64748b').text(`${d.kitPct.toFixed(1)}% kits`);
    const yBot = y0 + bh + 2;
    svg.append('rect').attr('x', m.left).attr('y', yBot).attr('width', mw).attr('height', bh).attr('fill', d.color).attr('rx', 2);
    const sign = d.delta >= 0 ? '+' : '';
    svg.append('text').attr('x', m.left + mw + 4).attr('y', yBot + bh - 1).attr('font-size', 9.2).attr('font-weight', 700).attr('fill', d.delta >= 1 ? '#15803d' : d.delta <= -1 ? '#b91c1c' : '#475569').text(`${d.menPct.toFixed(1)}% · ${fmtMen(d.estMen)} (${sign}${d.delta.toFixed(1)} pts)`);
  }

  svg.append('g').attr('transform', `translate(${m.left},0)`).call(d3.axisLeft(y).tickSize(0)).selectAll('text').attr('font-size', 10.5).attr('font-weight', 700);
  svg.append('g').attr('transform', `translate(0,${H - m.bottom})`).call(d3.axisBottom(x).ticks(5).tickFormat((d) => `${d}%`)).selectAll('text').attr('font-size', 10);
}

async function boot() {
  const [dataRes, topoRes] = await Promise.all([fetch('./data/r1b-macro-atlas.json'), fetch(countriesUrl)]);
  if (!dataRes.ok) throw new Error(`Failed to load atlas data: HTTP ${dataRes.status}`);
  if (!topoRes.ok) throw new Error(`Failed to load world map geometry: HTTP ${topoRes.status}`);
  const [data, countriesAtlas] = (await Promise.all([dataRes.json(), topoRes.json()])) as [AtlasData, unknown];
  document.getElementById('p-ver')!.textContent = `v${data.meta.discover_tree_version}`;
  document.getElementById('p-kpi-tot')!.textContent = data.meta.global_r1b_testers.toLocaleString();
  document.getElementById('p-kpi-clades')!.textContent = String(data.meta.discover_clades_loaded);
  document.getElementById('p-kpi-anc')!.textContent = data.meta.ancient_geocoded.toLocaleString();
  document.getElementById('p-ftr-date')!.textContent = `Discover v${data.meta.discover_tree_version} · ${data.meta.generated_at_utc.slice(0, 10)}`;

  drawRibbon(data);
  drawMap(data, countriesAtlas);
  drawHeatmap(data);
  drawBias(data);
  document.body.dataset.posterReady = 'true';
}

boot();
