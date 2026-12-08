import * as d3 from 'd3';
import type { AtlasData, LttSeries } from '../types';

export function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return '—';
  if (y < 0) return `${Math.abs(Math.round(y)).toLocaleString()} BCE`;
  if (y === 0) return '1 CE';
  return `${Math.round(y)} CE`;
}

type SmoothMode = 'ci' | 'light' | 'raw';
type MetricMode = 'splits' | 'rate';

const ERAS = [
  { start: -4500, end: -3000, label: 'Steppe Copper Age (Yamnaya)', fill: 'rgba(124, 58, 237, 0.06)' },
  { start: -3000, end: -2000, label: 'Corded Ware / Bell Beaker Boom', fill: 'rgba(217, 119, 6, 0.07)' },
  { start: -2000, end: -1200, label: 'Early/Mid Bronze Age', fill: 'rgba(234, 179, 8, 0.06)' },
  { start: -1200, end: -500, label: 'Late Bronze / Early Iron Age', fill: 'rgba(22, 163, 74, 0.05)' },
  { start: -500, end: 400, label: 'Classical / Roman Era', fill: 'rgba(37, 99, 235, 0.06)' },
  { start: 400, end: 1100, label: 'Migration / Early Medieval', fill: 'rgba(15, 23, 42, 0.05)' },
];

function getCurveValues(s: LttSeries, smooth: SmoothMode, metric: MetricMode, n: number): (number | null)[] {
  if (metric === 'rate') {
    if (smooth === 'light') return s.light_rate_per_100.slice(0, n);
    if (smooth === 'raw') return s.raw_rate_per_100.slice(0, n);
    return s.ci_rate_per_100.slice(0, n);
  }
  if (smooth === 'light') return s.light_smoothed_per_century.slice(0, n);
  if (smooth === 'raw') return s.raw_per_century.slice(0, n);
  return s.ci_smoothed_per_century.slice(0, n);
}

export function initLttModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
) {
  const pillsEl = document.getElementById('ltt-pills')!;
  const showRawEl = document.getElementById('ltt-show-raw') as HTMLInputElement;
  const showAncEl = document.getElementById('ltt-show-ancient') as HTMLInputElement;
  const capEraEl = document.getElementById('ltt-cap-800') as HTMLInputElement;
  const btnCi = document.getElementById('ltt-smooth-ci') as HTMLButtonElement | null;
  const btnLight = document.getElementById('ltt-smooth-light') as HTMLButtonElement | null;
  const btnRaw = document.getElementById('ltt-smooth-raw') as HTMLButtonElement | null;
  const btnMetricSplits = document.getElementById('ltt-metric-splits') as HTMLButtonElement | null;
  const btnMetricRate = document.getElementById('ltt-metric-rate') as HTMLButtonElement | null;
  const titleEl = document.getElementById('ltt-chart-title');
  const badgeEl = document.getElementById('ltt-mode-badge');
  const nCladesEl = document.getElementById('ltt-n-clades');
  if (nCladesEl) nCladesEl.textContent = String(data.ltt.clades_plotted);

  let smoothMode: SmoothMode = 'ci';
  let metricMode: MetricMode = 'splits';
  const activeKeys = new Set<string>(['ALL', 'R-L21', 'R-U106', 'R-DF27', 'R-U152', 'R-Z2103']);
  const seriesList = Object.values(data.ltt.series).filter((s) => s.clade_count > 0);

  pillsEl.innerHTML = '';
  for (const s of seriesList) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pill-btn ${activeKeys.has(s.key) ? 'active' : ''}`;
    btn.innerHTML = `<span class="swatch" style="background:${s.color}"></span>${s.short_label} (${s.clade_count})`;
    btn.addEventListener('click', () => {
      if (activeKeys.has(s.key) && activeKeys.size > 1) {
        activeKeys.delete(s.key);
        btn.classList.remove('active');
      } else {
        activeKeys.add(s.key);
        btn.classList.add('active');
      }
      render();
    });
    pillsEl.appendChild(btn);
  }

  // Dynamic data-driven analytical takeaways computed directly from live Discover numbers
  const insightsEl = document.getElementById('ltt-insights')!;
  const allS = data.ltt.series['ALL'];
  const topPeak = data.ltt.detected_peaks[0];
  const peakOf = (key: string) => {
    const s = data.ltt.series[key];
    if (!s) return null;
    let bestI = 0;
    let bestV = -1;
    for (let i = 0; i < data.ltt.bins.length; i++) {
      if (s.ci_smoothed_per_century[i] > bestV) {
        bestV = s.ci_smoothed_per_century[i];
        bestI = i;
      }
    }
    return { year: data.ltt.bins[bestI], val: bestV, count: s.clade_count };
  };
  const pL21 = peakOf('R-L21');
  const pU106 = peakOf('R-U106');
  const pDF27 = peakOf('R-DF27');
  const pU152 = peakOf('R-U152');
  const pZ2103 = peakOf('R-Z2103');

  const mcMap = new Map(data.major_clades.map((c) => [c.clade, c]));
  const m269 = mcMap.get('R-M269');
  const l151 = mcMap.get('R-L151');

  insightsEl.innerHTML = `
    <li><strong>The Great R-M269 Bottleneck &rarr; Steppe Breakout:</strong> <code>R-M269</code> survived an unbroken <strong>${m269?.bottleneck_yrs?.toLocaleString() ?? '8,191'}-year bottleneck</strong> (${fmtYear(m269?.formed_mean ?? -12646)} &rarr; ${fmtYear(m269?.tmrca_mean ?? -4455)}) before exploding into <code>R-Z2103</code> (peaking around <strong>${fmtYear(pZ2103?.year ?? -3800)}</strong>) and Western <code>R-L51 / R-L151</code> (TMRCA <strong>${fmtYear(l151?.tmrca_mean ?? -3008)}</strong>).</li>
    <li><strong>Bell Beaker &amp; Early Bronze Age Super-Peak:</strong> Across all ${allS.clade_count} dated macro branches in this window, R1b macro-lineage formation crests around <strong>${fmtYear(topPeak?.year ?? -2400)}</strong> (<strong>${topPeak?.smoothed_splits.toFixed(1) ?? '—'}</strong> CI-smoothed macro splits/century, <strong>${topPeak?.raw_splits ?? '—'}</strong> raw point TMRCAs) as <code>R-L21</code> (${fmtYear(pL21?.year ?? -2300)}), <code>R-U106</code> (${fmtYear(pU106?.year ?? -2300)}), <code>R-DF27</code> (${fmtYear(pDF27?.year ?? -2200)}), and <code>R-U152</code> (${fmtYear(pU152?.year ?? -2200)}) radiated simultaneously across Europe.</li>
    <li><strong>Regional Timing Differences:</strong> Toggle the lineage pills above to compare <code>R-Z2103</code> (Copper Age steppe head start) against the four Bell Beaker/Bronze Age western giants (<code>L21</code>, <code>U106</code>, <code>DF27</code>, <code>U152</code>) and mid-sized lineages (<code>DF19</code>, <code>S1194</code>, <code>L238</code>).</li>
    <li><strong>Important Sampling Horizon Note:</strong> Because this Macro Atlas expands clades down to &ge;${data.meta.expand_policy.default_min_testers.toLocaleString()} testers (&ge;${data.meta.expand_policy.basal_min_testers} for basal/eastern branches), post-500 CE drops reflect the <em>macro size cutoff</em> (young medieval branches rarely reach 3,000 kits yet), not a medieval collapse. For complete leaf-level medieval resolution, see a deep subclade atlas like <a href="https://davrock.github.io/r-s1194-atlas/" target="_blank" rel="noopener">R-S1194</a>.</li>
  `;

  function updateHeaders() {
    if (titleEl) {
      titleEl.textContent =
        metricMode === 'rate'
          ? 'Macro Branching Rate λ(t) — % of Active Macro Lineages Splitting per Century'
          : `New Macro R1b Branches Formed per Century (FTDNA Discover v${data.meta.discover_tree_version})`;
    }
    if (badgeEl) {
      const mPrefix = metricMode === 'rate' ? 'Normalized by active macro branches · ' : '';
      badgeEl.textContent =
        smoothMode === 'ci'
          ? `${mPrefix}Smoothed by FTDNA's full 68% CI`
          : smoothMode === 'light'
            ? `${mPrefix}Light 100-yr Gaussian pulses`
            : `${mPrefix}Exact un-smoothed century counts`;
    }
  }

  function setSmoothMode(mode: SmoothMode) {
    smoothMode = mode;
    btnCi?.classList.toggle('active', mode === 'ci');
    btnLight?.classList.toggle('active', mode === 'light');
    btnRaw?.classList.toggle('active', mode === 'raw');
    updateHeaders();
    render();
  }

  function setMetricMode(mode: MetricMode) {
    metricMode = mode;
    btnMetricSplits?.classList.toggle('active', mode === 'splits');
    btnMetricRate?.classList.toggle('active', mode === 'rate');
    updateHeaders();
    render();
  }

  btnCi?.addEventListener('click', () => setSmoothMode('ci'));
  btnLight?.addEventListener('click', () => setSmoothMode('light'));
  btnRaw?.addEventListener('click', () => setSmoothMode('raw'));
  btnMetricSplits?.addEventListener('click', () => setMetricMode('splits'));
  btnMetricRate?.addEventListener('click', () => setMetricMode('rate'));

  function render() {
    const cap800 = capEraEl.checked;
    const maxYear = cap800 ? 800 : 1500;
    const bins = data.ltt.bins.filter((b) => b <= maxYear);
    const n = bins.length;
    renderMainChart(bins, n, showRawEl.checked, showAncEl.checked);
    renderCumChart(bins, n);
  }

  function renderMainChart(bins: number[], n: number, showRaw: boolean, showAnc: boolean) {
    const container = document.getElementById('ltt-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 900, 620);
    const H = 380;
    const m = { top: 44, right: 24, bottom: 42, left: 58 };

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const x = d3.scaleLinear().domain([bins[0], bins[n - 1]]).range([m.left, W - m.right]);

    const activeSeries = seriesList.filter((s) => activeKeys.has(s.key));
    let maxY = 0;
    for (const s of activeSeries) {
      const vals = getCurveValues(s, smoothMode, metricMode, n);
      for (const v of vals) {
        if (v !== null && v > maxY) maxY = v;
      }
      if (showRaw && metricMode === 'splits' && s.key === 'ALL') {
        const rm = d3.max(s.raw_per_century.slice(0, n)) || 0;
        if (rm > maxY) maxY = rm;
      }
    }
    const y = d3.scaleLinear().domain([0, Math.max(maxY * 1.14, 4)]).nice().range([H - m.bottom, m.top]);

    // Historical era bands
    const eraG = svg.append('g');
    for (const era of ERAS) {
      const x0 = x(Math.max(era.start, bins[0]));
      const x1 = x(Math.min(era.end, bins[n - 1]));
      if (x1 <= x0) continue;
      eraG
        .append('rect')
        .attr('x', x0)
        .attr('y', m.top)
        .attr('width', x1 - x0)
        .attr('height', H - m.top - m.bottom)
        .attr('fill', era.fill);
      if (x1 - x0 > 75) {
        eraG
          .append('text')
          .attr('x', (x0 + x1) / 2)
          .attr('y', m.top + 13)
          .attr('text-anchor', 'middle')
          .attr('fill', '#64748b')
          .attr('font-size', 10)
          .attr('font-weight', 600)
          .text(era.label);
      }
    }

    // Horizontal gridlines
    svg
      .append('g')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-dasharray', '2,3')
      .selectAll('line')
      .data(y.ticks(5))
      .join('line')
      .attr('x1', m.left)
      .attr('x2', W - m.right)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d));

    // Grey raw century bars (ALL series only, splits mode)
    if (showRaw && metricMode === 'splits' && activeKeys.has('ALL')) {
      const barW = Math.max(4, (x(bins[1]) - x(bins[0])) * 0.68);
      svg
        .append('g')
        .selectAll('rect')
        .data(bins.map((b, i) => ({ year: b, raw: allS.raw_per_century[i], sm: allS.ci_smoothed_per_century[i] })))
        .join('rect')
        .attr('x', (d) => x(d.year) - barW / 2)
        .attr('y', (d) => y(d.raw))
        .attr('width', barW)
        .attr('height', (d) => Math.max(0, y(0) - y(d.raw)))
        .attr('fill', '#cbd5e1')
        .attr('fill-opacity', 0.65)
        .attr('rx', 1.5)
        .on('mousemove', (ev, d) => {
          showTip(
            ev,
            `<strong>${fmtYear(d.year)} Century</strong><br/>Raw macro splits: <b>${d.raw}</b><br/>CI-smoothed: <b>${d.sm.toFixed(2)}</b> / century`,
          );
        })
        .on('mouseleave', hideTip);
    }

    // Curves for active lineages
    const lineGen = d3
      .line<{ x: number; y: number | null }>()
      .defined((d) => d.y !== null)
      .x((d) => x(d.x))
      .y((d) => y(d.y!))
      .curve(smoothMode === 'raw' ? d3.curveLinear : d3.curveMonotoneX);

    for (const s of activeSeries) {
      const vals = getCurveValues(s, smoothMode, metricMode, n);
      const pts = bins.map((b, i) => ({ x: b, y: vals[i] }));

      if (s.key === 'ALL' && metricMode === 'splits') {
        const areaGen = d3
          .area<{ x: number; y: number | null }>()
          .defined((d) => d.y !== null)
          .x((d) => x(d.x))
          .y0(y(0))
          .y1((d) => y(d.y!))
          .curve(smoothMode === 'raw' ? d3.curveLinear : d3.curveMonotoneX);
        svg.append('path').datum(pts).attr('fill', s.color).attr('fill-opacity', 0.06).attr('d', areaGen);
      }

      svg
        .append('path')
        .datum(pts)
        .attr('fill', 'none')
        .attr('stroke', s.color)
        .attr('stroke-width', s.key === 'ALL' ? 2.8 : 2.1)
        .attr('d', lineGen);

      svg
        .append('g')
        .selectAll('circle')
        .data(pts.filter((p) => p.y !== null))
        .join('circle')
        .attr('cx', (d) => x(d.x))
        .attr('cy', (d) => y(d.y!))
        .attr('r', s.key === 'ALL' ? 3.3 : 2.6)
        .attr('fill', s.color)
        .attr('fill-opacity', 0.01)
        .style('cursor', 'pointer')
        .on('mousemove', (ev, d) => {
          const idx = bins.indexOf(d.x);
          const unit = metricMode === 'rate' ? '% of active branches / century' : 'macro branches / century';
          showTip(
            ev,
            `<strong>${s.label}</strong> &middot; ${fmtYear(d.x)}<br/>Value: <b>${d.y!.toFixed(2)}</b> ${unit}<br/>Raw TMRCAs in bin: <b>${s.raw_per_century[idx]}</b> &bull; Cumulative: <b>${s.cumulative_clades[idx]}</b>`,
          );
        })
        .on('mouseleave', hideTip);
    }

    // Ancient DNA top rail pins (binned / jittered slightly so dense eras stay readable)
    if (showAnc) {
      const visibleAnc = data.ancient.geocoded.filter(
        (a) =>
          a.year_mean !== null &&
          a.year_mean >= bins[0] &&
          a.year_mean <= bins[n - 1] &&
          (activeKeys.has('ALL') || activeKeys.has(a.major_clade)),
      );
      svg
        .append('g')
        .selectAll('circle')
        .data(visibleAnc)
        .join('circle')
        .attr('cx', (d) => x(d.year_mean!))
        .attr('cy', (_, i) => m.top - 16 + (i % 3) * 5)
        .attr('r', 3.4)
        .attr('fill', (d) => d.color)
        .attr('fill-opacity', 0.82)
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 0.7)
        .style('cursor', 'pointer')
        .on('mousemove', (ev, d) => {
          showTip(
            ev,
            `<strong>${d.name}</strong> (<code>${d.code}</code>)<br/>${fmtYear(d.year_mean)} &bull; <code>${d.haplogroup}</code><br/>${d.site || '—'}, ${d.country || '—'} (${d.culture || '—'})`,
          );
        })
        .on('mouseleave', hideTip);

      svg
        .append('text')
        .attr('x', m.left)
        .attr('y', m.top - 26)
        .attr('font-size', 10)
        .attr('font-weight', 600)
        .attr('fill', '#64748b')
        .text(`Ancient DNA rail (${visibleAnc.length} dated R1b burials in view)`);
    }

    // Axes
    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(10)
          .tickFormat((d) => fmtYear(Number(d))),
      )
      .selectAll('text')
      .attr('font-size', 11)
      .attr('fill', '#475569');

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(
        d3
          .axisLeft(y)
          .ticks(5)
          .tickFormat((d) => (metricMode === 'rate' ? `${d}%` : String(d))),
      )
      .selectAll('text')
      .attr('font-size', 11)
      .attr('fill', '#475569');

    svg
      .append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(m.top + H - m.bottom) / 2)
      .attr('y', 16)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .attr('fill', '#475569')
      .text(metricMode === 'rate' ? 'Branching Rate λ (% / century)' : 'Macro Branches Formed / Century');
  }

  function renderCumChart(bins: number[], n: number) {
    const container = document.getElementById('ltt-cum-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 500, 340);
    const H = 260;
    const m = { top: 18, right: 20, bottom: 34, left: 48 };

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const activeSeries = seriesList.filter((s) => activeKeys.has(s.key));
    const x = d3.scaleLinear().domain([bins[0], bins[n - 1]]).range([m.left, W - m.right]);
    const maxC = d3.max(activeSeries, (s) => d3.max(s.cumulative_clades.slice(0, n)) || 0) || 10;
    const y = d3.scaleLinear().domain([0, maxC * 1.1]).nice().range([H - m.bottom, m.top]);

    svg
      .append('g')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-dasharray', '2,3')
      .selectAll('line')
      .data(y.ticks(4))
      .join('line')
      .attr('x1', m.left)
      .attr('x2', W - m.right)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d));

    const lineGen = d3
      .line<{ x: number; y: number }>()
      .x((d) => x(d.x))
      .y((d) => y(d.y))
      .curve(d3.curveStepAfter);

    for (const s of activeSeries) {
      const pts = bins.map((b, i) => ({ x: b, y: s.cumulative_clades[i] }));
      svg
        .append('path')
        .datum(pts)
        .attr('fill', 'none')
        .attr('stroke', s.color)
        .attr('stroke-width', s.key === 'ALL' ? 2.4 : 1.8)
        .attr('d', lineGen);
    }

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(6)
          .tickFormat((d) => fmtYear(Number(d))),
      )
      .selectAll('text')
      .attr('font-size', 10)
      .attr('fill', '#475569');

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).ticks(4))
      .selectAll('text')
      .attr('font-size', 10)
      .attr('fill', '#475569');
  }

  showRawEl.addEventListener('change', render);
  showAncEl.addEventListener('change', render);
  capEraEl.addEventListener('change', render);

  updateHeaders();
  render();

  return { rerender: render };
}
