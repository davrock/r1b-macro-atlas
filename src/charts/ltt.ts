import * as d3 from 'd3';
import type { AtlasData, LttSeries } from '../types';
import { PALEOCLIMATE_HORIZONS } from '../utils/editorialAtlas';

export function fmtYear(y: number | null): string {
  if (y === null || y === undefined) return '—';
  if (y < 0) return `${Math.abs(Math.round(y)).toLocaleString()} BCE`;
  if (y === 0) return '1 CE';
  return `${Math.round(y)} CE`;
}

type SmoothMode = 'ci' | 'light' | 'raw';
type MetricMode = 'share' | 'splits' | 'rate';

const STACK_KEYS = ['R-V88', 'R-Z2103', 'R-DF27', 'R-U152', 'R-S1194', 'R-DF19', 'R-L238', 'R-U106', 'R-L21'];

interface StoryAct {
  id: string;
  num: string;
  title: string;
  rangeLabel: string;
  start: number;
  end: number;
  mapCutoff: number;
  mapBucket: string | null;
  accentColor: string;
  headline: string;
  narrative: string;
  caveat?: string;
}

const STORY_ACTS: StoryAct[] = [
  {
    id: 'act1',
    num: 'Act I',
    title: 'Steppe Dawn',
    rangeLabel: '4500–3100 BCE',
    start: -4500,
    end: -3100,
    mapCutoff: -3000,
    mapBucket: 'R-Z2103',
    accentColor: '#7C3AED',
    headline: 'R-Z2103 breaks out first on the Pontic-Caspian Steppe',
    narrative:
      'After R-M269 survived an 8,191-year sleeper bottleneck, its eastern son <strong>R-Z2103</strong> ignites the Yamnaya horizon across the Volga, Pontic Steppe, and Caucasus — driving roughly two-thirds of all macro R1b branching while the western R-L151 giants have not yet radiated.',
  },
  {
    id: 'act2',
    num: 'Act II',
    title: 'Bell Beaker Boom',
    rangeLabel: '3000–2000 BCE',
    start: -3000,
    end: -2000,
    mapCutoff: -2000,
    mapBucket: null,
    accentColor: '#D97706',
    headline: 'Synchronized western explosion across Europe',
    narrative:
      'In a single millennium, R1b records its all-time macro super-peak (<strong>362 splits</strong>). Iberian <strong>R-DF27</strong> (59% of its entire macro tree), Alpine <strong>R-U152</strong> (57%), Rhine–North Sea <strong>R-S1194</strong> (78%), Insular <strong>R-L21</strong>, and Germanic <strong>R-U106</strong> radiate simultaneously with the Bell Beaker &amp; Corded Ware waves.',
  },
  {
    id: 'act3',
    num: 'Act III',
    title: 'North Sea Ascent',
    rangeLabel: '1900–1000 BCE',
    start: -1900,
    end: -1000,
    mapCutoff: -1000,
    mapBucket: 'R-U106',
    accentColor: '#2563EB',
    headline: 'The baton shifts north to R-U106 &amp; R-DF19',
    narrative:
      'As Iberian R-DF27 and Alpine R-U152 cool off during the Middle and Late Bronze Age, <strong>R-U106</strong> overtakes every other R1b lineage (44% of its macro backbone forms here), joined by North Sea cousin <strong>R-DF19</strong> hitting its primary expansion window (56% of its macro clades).',
  },
  {
    id: 'act4',
    num: 'Act IV',
    title: 'Iron Age Holdout',
    rangeLabel: '900–300 BCE',
    start: -900,
    end: -300,
    mapCutoff: -300,
    mapBucket: 'R-U106',
    accentColor: '#0891B2',
    headline: 'R-U106 &amp; Nordic R-L238 carry half of R1b’s momentum',
    narrative:
      'During the Early and Middle Iron Age, macro branching slows across southern Europe (DF27 &amp; U152 go nearly flat), while <strong>R-U106</strong> generates almost half of all new macro R1b branches and Scandinavian <strong>R-L238</strong> logs its sharpest relative growth pulse.',
  },
  {
    id: 'act5',
    num: 'Act V',
    title: 'Insular Clan Surge',
    rangeLabel: '200 BCE–500 CE',
    start: -200,
    end: 500,
    mapCutoff: 500,
    mapBucket: 'R-L21',
    accentColor: '#16A34A',
    headline: 'Late Antiquity clan booms lift R-L21 to 75% of macro splits',
    narrative:
      'Around 200–400 CE, massive Gaelic and Insular Celtic founder starbursts under <strong>R-L21</strong> (such as M222 and DF13 sub-dynasties) produce three-quarters of all late macro R1b splits.',
    caveat:
      'Methodological note: Ireland &amp; the UK test ~20–44× more per capita on FTDNA than continental Europe, making it far easier for a 300 CE Insular clan to clear the ≥3,000-kit macro threshold than a 300 CE French or Italian lineage.',
  },
];

const ERAS = [
  { start: -4500, end: -3100, label: 'Act I · Steppe', fill: 'rgba(124, 58, 237, 0.05)' },
  { start: -3000, end: -2000, label: 'Act II · Bell Beaker', fill: 'rgba(217, 119, 6, 0.06)' },
  { start: -1900, end: -1000, label: 'Act III · North Sea', fill: 'rgba(37, 99, 235, 0.05)' },
  { start: -900, end: -300, label: 'Act IV · Iron Age', fill: 'rgba(8, 145, 178, 0.05)' },
  { start: -200, end: 500, label: 'Act V · Late Antiquity', fill: 'rgba(22, 163, 74, 0.05)' },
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
  onJumpAncientEra?: (cutoffYear: number, bucketKey: string | null) => void,
) {
  const pillsEl = document.getElementById('ltt-pills')!;
  const showRawEl = document.getElementById('ltt-show-raw') as HTMLInputElement;
  const showAncEl = document.getElementById('ltt-show-ancient') as HTMLInputElement;
  const showClimateEl = document.getElementById('ltt-show-climate') as HTMLInputElement | null;
  const capEraEl = document.getElementById('ltt-cap-800') as HTMLInputElement;
  const btnCi = document.getElementById('ltt-smooth-ci') as HTMLButtonElement | null;
  const btnLight = document.getElementById('ltt-smooth-light') as HTMLButtonElement | null;
  const btnRaw = document.getElementById('ltt-smooth-raw') as HTMLButtonElement | null;
  const btnMetricShare = document.getElementById('ltt-metric-share') as HTMLButtonElement | null;
  const btnMetricSplits = document.getElementById('ltt-metric-splits') as HTMLButtonElement | null;
  const btnMetricRate = document.getElementById('ltt-metric-rate') as HTMLButtonElement | null;
  const titleEl = document.getElementById('ltt-chart-title');
  const badgeEl = document.getElementById('ltt-mode-badge');
  const nCladesEl = document.getElementById('ltt-n-clades');
  if (nCladesEl) nCladesEl.textContent = String(data.ltt.clades_plotted);

  const actStripEl = document.getElementById('story-act-strip');
  const spotlightEl = document.getElementById('story-spotlight');
  const playStoryBtn = document.getElementById('story-play-btn') as HTMLButtonElement | null;
  const prevStoryBtn = document.getElementById('story-prev-btn') as HTMLButtonElement | null;
  const nextStoryBtn = document.getElementById('story-next-btn') as HTMLButtonElement | null;
  const clearStoryBtn = document.getElementById('story-clear-btn') as HTMLButtonElement | null;

  let smoothMode: SmoothMode = 'ci';
  let metricMode: MetricMode = 'share';
  let activeActIdx: number | null = null;
  let storyTimer: number | null = null;

  const seriesList = Object.values(data.ltt.series).filter((s) => s.clade_count > 0);
  const availableStackKeys = STACK_KEYS.filter((k) => data.ltt.series[k] && data.ltt.series[k].clade_count > 0);
  const activeKeys = new Set<string>(['ALL', ...availableStackKeys]);
  const allS = data.ltt.series['ALL'];

  // Precompute per-Act live branch statistics directly from Discover JSON
  const actStats = STORY_ACTS.map((act) => {
    const idxs = data.ltt.bins
      .map((b, i) => (b >= act.start && b <= act.end ? i : -1))
      .filter((i) => i >= 0);
    const totalRaw = idxs.reduce((acc, i) => acc + allS.raw_per_century[i], 0);
    const ranks = STACK_KEYS.map((key) => {
      const s = data.ltt.series[key];
      if (!s) return { key, label: key, color: '#64748b', raw: 0, sm: 0, pctOfEra: 0, pctOfOwn: 0 };
      const raw = idxs.reduce((acc, i) => acc + s.raw_per_century[i], 0);
      const sm = idxs.reduce((acc, i) => acc + s.ci_smoothed_per_century[i], 0);
      return {
        key,
        label: s.short_label,
        color: s.color,
        raw,
        sm,
        pctOfEra: totalRaw > 0 ? (raw / totalRaw) * 100 : 0,
        pctOfOwn: s.clade_count > 0 ? (raw / s.clade_count) * 100 : 0,
      };
    }).sort((a, b) => b.raw - a.raw || b.sm - a.sm);


    return { act, totalRaw, ranks,
      // Read live: burials arrive after the first render.
      get eraAncientCount() {
        return data.ancient.geocoded.filter((a) => a.year_mean !== null && a.year_mean >= act.start && a.year_mean <= act.end).length;
      },
    };
  });

  function stopStoryPlay() {
    if (storyTimer !== null) {
      window.clearInterval(storyTimer);
      storyTimer = null;
      if (playStoryBtn) playStoryBtn.innerHTML = '&#9654; Play 5-Act Story';
    }
  }

  function renderStoryBoard() {
    if (!actStripEl || !spotlightEl) return;

    actStripEl.innerHTML = actStats
      .map(({ act, totalRaw, ranks }, idx) => {
        const isActive = activeActIdx === idx;
        const top = ranks[0];
        const sumForBar = ranks.reduce((a, r) => a + (r.raw > 0 ? r.raw : r.sm), 0) || 1;
        const segs = ranks
          .filter((r) => (r.raw > 0 ? r.raw : r.sm) > 0.5)
          .map((r) => {
            const w = ((r.raw > 0 ? r.raw : r.sm) / sumForBar) * 100;
            return `<span class="act-mini-seg" style="width:${w.toFixed(1)}%;background:${r.color};" title="${r.label}: ${r.raw} splits"></span>`;
          })
          .join('');
        return `
          <button type="button" class="act-card ${isActive ? 'active' : ''}" data-act-idx="${idx}" aria-pressed="${isActive}" style="--act-color:${act.accentColor};">
            <div class="act-kicker">
              <span>${act.num}</span>
              <span class="act-years">${act.rangeLabel}</span>
            </div>
            <div class="act-title">${act.title}</div>
            <div class="act-leader">Led by <strong>${top.label}</strong> (${top.raw}/${totalRaw} splits)</div>
            <div class="act-mini-stack" aria-hidden="true">${segs}</div>
          </button>`;
      })
      .join('');

    actStripEl.querySelectorAll<HTMLButtonElement>('[data-act-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopStoryPlay();
        const idx = Number(btn.dataset.actIdx);
        activeActIdx = activeActIdx === idx ? null : idx;
        renderStoryBoard();
        render();
      });
    });

    if (clearStoryBtn) clearStoryBtn.hidden = activeActIdx === null;

    if (activeActIdx === null) {
      spotlightEl.hidden = true;
      return;
    }
    spotlightEl.hidden = false;

    const { act, totalRaw, ranks, eraAncientCount } = actStats[activeActIdx];
    const maxRaw = Math.max(1, ranks[0]?.raw || 1);
    const rankHtml = ranks
      .filter((r) => r.raw > 0)
      .slice(0, 5)
      .map(
        (r) => `
        <div class="act-rank-row">
          <span style="font-family:var(--font-mono);font-weight:700;color:${r.color};">${r.label}</span>
          <div class="act-rank-bar-bg"><div class="act-rank-bar-fill" style="width:${((r.raw / maxRaw) * 100).toFixed(1)}%;background:${r.color};"></div></div>
          <span><strong>${r.raw}</strong> <span class="muted">(${r.pctOfEra.toFixed(0)}%)</span></span>
        </div>`,
      )
      .join('');

    spotlightEl.style.setProperty('--act-color', act.accentColor);
    spotlightEl.innerHTML = `
      <div>
        <div class="act-kicker" style="margin-bottom:0.2rem;color:${act.accentColor};">${act.num} &middot; ${act.rangeLabel} &middot; ${totalRaw} macro splits &middot; ${eraAncientCount} geocoded burials</div>
        <h4 class="act-spotlight-title">${act.headline}</h4>
        <p class="act-spotlight-copy">${act.narrative}</p>
        ${act.caveat ? `<p class="act-spotlight-caveat">${act.caveat}</p>` : ''}
      </div>
      <div class="act-spotlight-side">
        <div class="mini-kicker">Top Branching Clades in ${act.num}</div>
        <div class="act-rank-list">${rankHtml}</div>
        <div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-top:0.2rem;">
          <button type="button" class="btn-secondary" id="spotlight-jump-map" style="padding:0.35rem 0.65rem;font-size:0.78rem;">Watch ${act.rangeLabel} on Ancient DNA Map &rarr;</button>
        </div>
      </div>
    `;

    document.getElementById('spotlight-jump-map')?.addEventListener('click', () => {
      onJumpAncientEra?.(act.mapCutoff, act.mapBucket);
    });
  }

  prevStoryBtn?.addEventListener('click', () => {
    stopStoryPlay();
    activeActIdx = activeActIdx === null ? STORY_ACTS.length - 1 : (activeActIdx - 1 + STORY_ACTS.length) % STORY_ACTS.length;
    renderStoryBoard();
    render();
  });

  nextStoryBtn?.addEventListener('click', () => {
    stopStoryPlay();
    activeActIdx = activeActIdx === null ? 0 : (activeActIdx + 1) % STORY_ACTS.length;
    renderStoryBoard();
    render();
  });

  clearStoryBtn?.addEventListener('click', () => {
    stopStoryPlay();
    activeActIdx = null;
    renderStoryBoard();
    render();
  });

  playStoryBtn?.addEventListener('click', () => {
    if (storyTimer !== null) {
      stopStoryPlay();
      return;
    }
    activeActIdx = 0;
    renderStoryBoard();
    render();
    playStoryBtn.innerHTML = '&#9208; Pause Story';
    storyTimer = window.setInterval(() => {
      if (activeActIdx === null || activeActIdx >= STORY_ACTS.length - 1) {
        stopStoryPlay();
        return;
      }
      activeActIdx += 1;
      renderStoryBoard();
      render();
    }, 3200);
  });

  const pillButtons = new Map<string, HTMLButtonElement>();
  function syncPillStates() {
    const allStackSelected = availableStackKeys.every((k) => activeKeys.has(k));
    for (const [key, btn] of pillButtons.entries()) {
      const isActive = key === 'ALL' && metricMode === 'share' ? allStackSelected : activeKeys.has(key);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
  }

  pillsEl.innerHTML = '';
  for (const s of seriesList) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill-btn';
    btn.style.setProperty('--chip-color', s.color);
    btn.innerHTML = `<span class="swatch" style="background:${s.color}"></span>${s.short_label} (${s.clade_count})`;
    btn.addEventListener('click', () => {
      if (s.key === 'ALL' && metricMode === 'share') {
        for (const k of availableStackKeys) activeKeys.add(k);
        activeKeys.add('ALL');
      } else if (metricMode === 'share') {
        const currentStackCount = availableStackKeys.filter((k) => activeKeys.has(k)).length;
        if (activeKeys.has(s.key)) {
          if (currentStackCount > 1) activeKeys.delete(s.key);
        } else {
          activeKeys.add(s.key);
        }
      } else {
        if (activeKeys.has(s.key) && activeKeys.size > 1) {
          activeKeys.delete(s.key);
        } else {
          activeKeys.add(s.key);
        }
      }
      syncPillStates();
      render();
    });
    pillButtons.set(s.key, btn);
    pillsEl.appendChild(btn);
  }
  syncPillStates();

  // Dynamic data-driven analytical takeaways computed directly from live Discover numbers
  const insightsEl = document.getElementById('ltt-insights')!;
  const topPeak = data.ltt.detected_peaks[0];
  const mcMap = new Map(data.major_clades.map((c) => [c.clade, c]));
  const m269 = mcMap.get('R-M269');
  const l151 = mcMap.get('R-L151');

  insightsEl.innerHTML = `
    <li><strong>The Great R-M269 Bottleneck &rarr; Steppe Breakout:</strong> <code>R-M269</code> survived an unbroken <strong>${m269?.bottleneck_yrs?.toLocaleString() ?? '8,191'}-year bottleneck</strong> (${fmtYear(m269?.formed_mean ?? -12646)} &rarr; ${fmtYear(m269?.tmrca_mean ?? -4455)}) before <code>R-Z2103</code> claimed Act I on the Steppe and Western <code>R-L151</code> ignited at <strong>${fmtYear(l151?.tmrca_mean ?? -3008)}</strong>.</li>
    <li><strong>Bell Beaker Super-Peak (2200 BCE):</strong> All-R1b macro branching hits <strong>${topPeak?.smoothed_splits.toFixed(1) ?? '36.9'}</strong> CI-smoothed splits/century (<strong>${topPeak?.raw_splits ?? 45}</strong> raw TMRCAs in the 2200 BCE bin) as <code>L21</code>, <code>DF27</code>, <code>U106</code>, <code>U152</code>, and <code>S1194</code> expand in lockstep.</li>
    <li><strong>North Sea Overtake (1900–300 BCE):</strong> In the Share-of-Growth view, watch the blue <code>R-U106</code> band swell from ~14% during Bell Beaker to nearly <strong>50% of all R1b macro branching in the Iron Age</strong>, joined by <code>R-DF19</code> and Nordic <code>R-L238</code>.</li>
    <li><strong>Sampling Horizon Transparency:</strong> Because this Macro Atlas expands clades down to &ge;${data.meta.expand_policy.default_min_testers.toLocaleString()} testers (&ge;${data.meta.expand_policy.basal_min_testers} for basal/eastern branches), medieval drop-offs reflect the macro size cutoff — for complete leaf-level medieval pulses, see <a href="https://davrock.github.io/r-s1194-atlas/" target="_blank" rel="noopener">R-S1194</a>.</li>
  `;

  function updateHeaders() {
    if (titleEl) {
      titleEl.textContent =
        metricMode === 'share'
          ? 'Passing the Baton — Each Major Clade’s % Share of R1b Branching Over Time'
          : metricMode === 'rate'
            ? 'Growth Velocity λ(t) — % of Active Macro Lineages Splitting per Century'
            : `New Macro R1b Branches Formed per Century (FTDNA Discover v${data.meta.discover_tree_version})`;
    }
    if (badgeEl) {
      if (metricMode === 'share') {
        badgeEl.textContent =
          smoothMode === 'ci'
            ? '100% stacked share · Full 68% CI · Hover to scrub century leaderboard'
            : smoothMode === 'light'
              ? '100% stacked share · 100-yr pulses (CI-stabilized in sparse eras)'
              : 'Exact century % share · Hatched slots = 0 splits dated to century';
      } else {
        const mPrefix = metricMode === 'rate' ? 'Normalized by active branches · ' : '';
        badgeEl.textContent =
          smoothMode === 'ci'
            ? `${mPrefix}Smoothed by FTDNA's full 68% CI`
            : smoothMode === 'light'
              ? `${mPrefix}Light 100-yr Gaussian pulses`
              : `${mPrefix}Exact un-smoothed century counts`;
      }
    }
    const rawChip = showRawEl.closest('.toggle-chip, .toggle-row') as HTMLElement | null;
    if (rawChip) rawChip.hidden = metricMode !== 'splits';
    pillsEl.style.opacity = '1';
    syncPillStates();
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
    btnMetricShare?.classList.toggle('active', mode === 'share');
    btnMetricSplits?.classList.toggle('active', mode === 'splits');
    btnMetricRate?.classList.toggle('active', mode === 'rate');
    updateHeaders();
    render();
  }

  btnCi?.addEventListener('click', () => setSmoothMode('ci'));
  btnLight?.addEventListener('click', () => setSmoothMode('light'));
  btnRaw?.addEventListener('click', () => setSmoothMode('raw'));
  btnMetricShare?.addEventListener('click', () => setMetricMode('share'));
  btnMetricSplits?.addEventListener('click', () => setMetricMode('splits'));
  btnMetricRate?.addEventListener('click', () => setMetricMode('rate'));

  function render() {
    const cap800 = capEraEl.checked;
    const maxYear = cap800 ? 800 : 1500;
    const bins = data.ltt.bins.filter((b) => b <= maxYear);
    const n = bins.length;
    if (metricMode === 'share') {
      renderShareChart(bins, n, showAncEl.checked);
    } else {
      renderLineChart(bins, n, showRawEl.checked, showAncEl.checked);
    }
    renderCumChart(bins, n);
  }

  function drawActSpotlightOverlay(
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    x: d3.ScaleLinear<number, number>,
    m: { top: number; right: number; bottom: number; left: number },
    W: number,
    H: number,
    bins: number[],
  ) {
    if (showClimateEl?.checked) {
      const cg = svg.append('g');
      const horizons = PALEOCLIMATE_HORIZONS.filter((h) => !h.globalOnly);
      let lastLabelX = -1e9;
      for (const h of horizons) {
        const x0 = x(Math.max(h.start, bins[0]));
        const x1 = x(Math.min(h.end, bins[bins.length - 1]));
        if (x1 <= x0 - 1 || h.end < bins[0] || h.start > bins[bins.length - 1]) continue;
        const bw = Math.max(3, x1 - x0);
        cg.append('rect')
          .attr('x', x0)
          .attr('y', m.top)
          .attr('width', bw)
          .attr('height', H - m.top - m.bottom)
          .attr('fill', h.color)
          .attr('fill-opacity', 0.45)
          .style('cursor', 'help')
          .on('mousemove', (ev) =>
            showTip(ev, `<strong>${h.label}</strong> (${fmtYear(h.start)}–${fmtYear(h.end)})<br/>${h.note}`),
          )
          .on('mouseleave', hideTip);
        cg.append('line')
          .attr('x1', x0)
          .attr('x2', x0)
          .attr('y1', m.top)
          .attr('y2', H - m.bottom)
          .attr('stroke', h.stroke)
          .attr('stroke-width', 1.1)
          .attr('stroke-opacity', 0.55)
          .attr('stroke-dasharray', '3,3')
          .style('pointer-events', 'none');
        const lx = x0 + bw / 2;
        if (lx - lastLabelX >= 76 && lx >= m.left + 32 && lx <= W - m.right - 32) {
          lastLabelX = lx;
          cg.append('text')
            .attr('x', lx)
            .attr('y', m.top + 11)
            .attr('text-anchor', 'middle')
            .attr('font-size', 8.8)
            .attr('font-weight', 700)
            .attr('fill', h.stroke)
            .style('paint-order', 'stroke')
            .attr('stroke', 'rgba(255,255,255,0.88)')
            .attr('stroke-width', 2.6)
            .style('pointer-events', 'none')
            .text(h.shortLabel);
        }
      }
    }
    if (activeActIdx === null) return;
    const act = STORY_ACTS[activeActIdx];
    const xStart = x(Math.max(act.start, bins[0]));
    const xEnd = x(Math.min(act.end, bins[bins.length - 1]));
    if (xEnd <= xStart) return;

    const g = svg.append('g').style('pointer-events', 'none');
    // Subtle translucent veil outside the active Act
    if (xStart > m.left) {
      g.append('rect')
        .attr('x', m.left)
        .attr('y', m.top)
        .attr('width', xStart - m.left)
        .attr('height', H - m.top - m.bottom)
        .attr('fill', '#ffffff')
        .attr('fill-opacity', 0.44);
    }
    if (xEnd < W - m.right) {
      g.append('rect')
        .attr('x', xEnd)
        .attr('y', m.top)
        .attr('width', W - m.right - xEnd)
        .attr('height', H - m.top - m.bottom)
        .attr('fill', '#ffffff')
        .attr('fill-opacity', 0.44);
    }

    // Editorial frame + top badge over the active Act
    g.append('rect')
      .attr('x', xStart)
      .attr('y', m.top)
      .attr('width', xEnd - xStart)
      .attr('height', H - m.top - m.bottom)
      .attr('fill', 'none')
      .attr('stroke', act.accentColor)
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '5,3');

    g.append('rect')
      .attr('x', xStart)
      .attr('y', m.top)
      .attr('width', xEnd - xStart)
      .attr('height', 4)
      .attr('fill', act.accentColor);
  }

  function drawAncientRail(
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    x: d3.ScaleLinear<number, number>,
    m: { top: number; right: number; bottom: number; left: number },
    bins: number[],
    filterByPills: boolean,
  ) {
    const visibleAnc = data.ancient.geocoded.filter(
      (a) =>
        a.year_mean !== null &&
        a.year_mean >= bins[0] &&
        a.year_mean <= bins[bins.length - 1] &&
        (!filterByPills || activeKeys.has(a.major_clade)),
    );
    svg
      .append('g')
      .selectAll('circle')
      .data(visibleAnc)
      .join('circle')
      .attr('cx', (d) => x(d.year_mean!))
      .attr('cy', (_, i) => m.top - 16 + (i % 3) * 5)
      .attr('r', 3.2)
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', 0.82)
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 0.65)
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
      .text(`Ancient DNA rail (${visibleAnc.length.toLocaleString()} dated R1b burials in view)`);
  }

  function renderShareChart(bins: number[], n: number, showAnc: boolean) {
    const container = document.getElementById('ltt-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 920, 280);
    const H = 395;
    const m = { top: 44, right: 24, bottom: 44, left: 56 };

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const keys = availableStackKeys.filter((k) => activeKeys.has(k));
    const effectiveKeys = keys.length > 0 ? keys : availableStackKeys;
    const binSupport: number[] = [];
    const binRawSum: number[] = [];

    const rows: Record<string, number>[] = bins.map((b, i) => {
      const row: Record<string, number> = { year: b };
      const rawVals: Record<string, number> = {};
      const lightVals: Record<string, number> = {};
      const ciVals: Record<string, number> = {};
      let sumRaw = 0;
      let sumLight = 0;
      let sumCi = 0;

      for (const k of effectiveKeys) {
        const s = data.ltt.series[k];
        rawVals[k] = Math.max(0, s.raw_per_century[i]);
        lightVals[k] = Math.max(0, s.light_smoothed_per_century[i]);
        ciVals[k] = Math.max(0, s.ci_smoothed_per_century[i]);
        sumRaw += rawVals[k];
        sumLight += lightVals[k];
        sumCi += ciVals[k];
      }

      binRawSum.push(sumRaw);
      if (smoothMode === 'raw') {
        binSupport.push(sumRaw);
        for (const k of effectiveKeys) {
          row[k] = sumRaw > 0 ? (rawVals[k] / sumRaw) * 100 : 0;
        }
      } else if (smoothMode === 'light') {
        binSupport.push(sumLight);
        // Empirical-Bayes stabilization toward the 68% CI share in sparse bins (sumLight < 2.5)
        // prevents abrupt 0% voids and N=1 volcano spikes while keeping pure 100-yr pulses everywhere sumLight >= 2.5
        const blend = Math.min(1, sumLight / 2.5);
        for (const k of effectiveKeys) {
          const lShare = sumLight > 0 ? (lightVals[k] / sumLight) * 100 : 0;
          const cShare = sumCi > 0 ? (ciVals[k] / sumCi) * 100 : 0;
          row[k] =
            sumLight > 0 && sumCi > 0
              ? blend * lShare + (1 - blend) * cShare
              : sumLight > 0
                ? lShare
                : cShare;
        }
      } else {
        binSupport.push(sumCi);
        for (const k of effectiveKeys) {
          row[k] = sumCi > 0.001 ? (ciVals[k] / sumCi) * 100 : 0;
        }
      }
      return row;
    });

    const stacked = d3.stack<Record<string, number>>().keys(effectiveKeys)(rows);
    const x = d3.scaleLinear().domain([bins[0], bins[n - 1]]).range([m.left, W - m.right]);
    const y = d3.scaleLinear().domain([0, 100]).range([H - m.bottom, m.top]);

    // Subtle hatched pattern for empty-data slots (0 splits dated to a century in Exact counts mode)
    const defs = svg.append('defs');
    const emptyPat = defs
      .append('pattern')
      .attr('id', 'ltt-empty-slot-hatch')
      .attr('width', 8)
      .attr('height', 8)
      .attr('patternUnits', 'userSpaceOnUse')
      .attr('patternTransform', 'rotate(45)');
    emptyPat.append('rect').attr('width', 8).attr('height', 8).attr('fill', '#f8fafc');
    emptyPat.append('line').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 8).attr('stroke', '#e2e8f0').attr('stroke-width', 2);

    // Light backdrop across plot area so sparse-filtered subsets never look broken
    svg
      .append('rect')
      .attr('x', m.left)
      .attr('y', m.top)
      .attr('width', W - m.left - m.right)
      .attr('height', H - m.top - m.bottom)
      .attr('fill', '#f8fafc');

    if (smoothMode === 'raw') {
      // Discrete 100% stacked century bars + hatched empty-century slots
      const stepPx = (W - m.left - m.right) / Math.max(1, n - 1);
      const barBounds = bins.map((b, i) => {
        const x0 = i === 0 ? m.left : x(b) - stepPx / 2 + 0.5;
        const x1 = i === n - 1 ? W - m.right : x(b) + stepPx / 2 - 0.5;
        return { x0, w: Math.max(2, x1 - x0) };
      });

      const emptyG = svg.append('g');
      for (let i = 0; i < n; i++) {
        if (binRawSum[i] === 0) {
          emptyG
            .append('rect')
            .attr('x', barBounds[i].x0)
            .attr('y', m.top)
            .attr('width', barBounds[i].w)
            .attr('height', H - m.top - m.bottom)
            .attr('fill', 'url(#ltt-empty-slot-hatch)')
            .attr('stroke', '#e2e8f0')
            .attr('stroke-width', 0.5);
        }
      }

      const barsG = svg.append('g');
      for (const layer of stacked) {
        const col = data.ltt.series[layer.key].color;
        for (let i = 0; i < n; i++) {
          const v0 = layer[i][0];
          const v1 = layer[i][1];
          if (v1 - v0 <= 0.01) continue;
          barsG
            .append('rect')
            .attr('x', barBounds[i].x0)
            .attr('y', y(v1))
            .attr('width', barBounds[i].w)
            .attr('height', Math.max(0.5, y(v0) - y(v1)))
            .attr('fill', col)
            .attr('fill-opacity', 0.8)
            .attr('stroke', '#ffffff')
            .attr('stroke-width', 0.55);
        }
      }
    } else {
      const areaGen = d3
        .area<d3.SeriesPoint<Record<string, number>>>()
        .x((d) => x(d.data.year))
        .y0((d) => y(d[0]))
        .y1((d) => y(d[1]))
        .curve(d3.curveMonotoneX);

      // Stacked ribbons
      svg
        .append('g')
        .selectAll('path')
        .data(stacked)
        .join('path')
        .attr('d', areaGen)
        .attr('fill', (d) => data.ltt.series[d.key].color)
        .attr('fill-opacity', 0.78)
        .attr('stroke', '#ffffff')
        .attr('stroke-width', 0.7);
    }

    // Subtle era boundary ticks inside chart
    for (const act of STORY_ACTS) {
      const bx = x(act.start);
      if (bx > m.left + 10 && bx < W - m.right - 10) {
        svg
          .append('line')
          .attr('x1', bx)
          .attr('x2', bx)
          .attr('y1', m.top)
          .attr('y2', H - m.bottom)
          .attr('stroke', 'rgba(255,255,255,0.45)')
          .attr('stroke-dasharray', '3,3')
          .style('pointer-events', 'none');
      }
    }

    // Direct in-ribbon labels with sample-size guard and bounding-box collision avoidance
    const labelG = svg.append('g').style('pointer-events', 'none');
    const padEdge = Math.min(4, Math.floor(bins.length / 10));
    const minSupport = smoothMode === 'raw' ? 3 : smoothMode === 'light' ? 2.5 : 0.3;

    type LabelCand = { i: number; thick: number; score: number };
    const layerCands = stacked
      .map((layer) => {
        const cands: LabelCand[] = [];
        for (let i = padEdge; i < layer.length - padEdge; i++) {
          if (binSupport[i] < minSupport) continue;
          const thick = layer[i][1] - layer[i][0];
          if (thick < 12) continue;
          const prevT = i > 0 ? layer[i - 1][1] - layer[i - 1][0] : 0;
          const nextT = i < layer.length - 1 ? layer[i + 1][1] - layer[i + 1][0] : 0;
          const score = thick + 0.35 * Math.min(prevT, nextT);
          cands.push({ i, thick, score });
        }
        cands.sort((a, b) => b.score - a.score);
        return { layer, cands, bestScore: cands[0]?.score ?? 0 };
      })
      .filter((item) => item.cands.length > 0)
      .sort((a, b) => b.bestScore - a.bestScore);

    const placedBoxes: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
    for (const { layer, cands } of layerCands) {
      const lbl = data.ltt.series[layer.key].short_label;
      for (const c of cands) {
        const pt = layer[c.i];
        const fontSize = c.thick >= 22 ? 12 : 10;
        const textStr = `${lbl} (${Math.round(c.thick)}%)`;
        const halfW = (textStr.length * fontSize * 0.58) / 2 + 8;
        const halfH = fontSize * 0.72 + 4;
        const cx = Math.max(m.left + halfW + 4, Math.min(W - m.right - halfW - 4, x(pt.data.year)));
        const cy = y((pt[0] + pt[1]) / 2);
        if (cy - halfH < m.top + 2 || cy + halfH > H - m.bottom - 2) continue;
        const box = { x0: cx - halfW, x1: cx + halfW, y0: cy - halfH, y1: cy + halfH };
        const collides = placedBoxes.some(
          (b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1),
        );
        if (collides) continue;
        placedBoxes.push(box);
        labelG
          .append('text')
          .attr('x', cx)
          .attr('y', cy + 4)
          .attr('text-anchor', 'middle')
          .attr('font-size', fontSize)
          .attr('font-weight', 800)
          .attr('fill', '#ffffff')
          .attr('paint-order', 'stroke')
          .attr('stroke', 'rgba(15,23,42,0.5)')
          .attr('stroke-width', 3)
          .text(textStr);
        break;
      }
    }

    // Spotlight overlay for active Act
    drawActSpotlightOverlay(svg, x, m, W, H, bins);

    // Ancient DNA rail (filtered by active clade pills)
    const allStackOn = availableStackKeys.every((k) => activeKeys.has(k));
    if (showAnc) drawAncientRail(svg, x, m, bins, !allStackOn);

    // Interactive vertical crosshair scrubber
    const crosshair = svg
      .append('line')
      .attr('y1', m.top)
      .attr('y2', H - m.bottom)
      .attr('stroke', '#0f172a')
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '3,2')
      .style('opacity', 0)
      .style('pointer-events', 'none');

    svg
      .append('rect')
      .attr('x', m.left)
      .attr('y', m.top)
      .attr('width', W - m.left - m.right)
      .attr('height', H - m.top - m.bottom)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')
      .on('mousemove', (ev) => {
        const [mx] = d3.pointer(ev);
        const yr = x.invert(mx);
        const idx = Math.max(0, Math.min(n - 1, Math.round((yr - bins[0]) / 100)));
        const snapYr = bins[idx];
        crosshair.attr('x1', x(snapYr)).attr('x2', x(snapYr)).style('opacity', 1);

        const row = rows[idx];
        const sorted = effectiveKeys
          .map((k) => ({
            k,
            lbl: data.ltt.series[k].short_label,
            col: data.ltt.series[k].color,
            pct: row[k],
            raw: data.ltt.series[k].raw_per_century[idx],
          }))
          .filter((item) => item.pct >= 1.5 || item.raw > 0)
          .sort((a, b) => b.pct - a.pct)
          .slice(0, 6);

        const lines = sorted.length
          ? sorted
              .map(
                (r) =>
                  `<div style="display:flex;justify-content:space-between;gap:10px;"><span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${r.col};margin-right:5px;"></span><b>${r.lbl}</b></span><span><b>${r.pct.toFixed(0)}%</b> <span style="opacity:0.75;">(${r.raw} raw)</span></span></div>`,
              )
              .join('')
          : `<div style="opacity:0.78;font-style:italic;">No macro splits dated to this century</div>`;
        showTip(
          ev,
          `<div style="margin-bottom:4px;"><strong>${fmtYear(snapYr)} Century</strong> &middot; ${allS.raw_per_century[idx]} raw splits</div>${lines}`,
        );
      })
      .on('mouseleave', () => {
        crosshair.style('opacity', 0);
        hideTip();
      });

    // Axes
    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(W < 520 ? 4 : W < 900 ? 6 : 10)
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
          .tickFormat((d) => `${d}%`),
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
      .text('% Share of R1b Macro Branching');
  }

  function renderLineChart(bins: number[], n: number, showRaw: boolean, showAnc: boolean) {
    const container = document.getElementById('ltt-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 920, 280);
    const H = 395;
    const m = { top: 44, right: 24, bottom: 44, left: 58 };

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
      if (x1 - x0 > 68) {
        eraG
          .append('text')
          .attr('x', (x0 + x1) / 2)
          .attr('y', m.top + 14)
          .attr('text-anchor', 'middle')
          .attr('fill', '#64748b')
          .attr('font-size', 10)
          .attr('font-weight', 600)
          .text(era.label);
      }
    }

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
        .attr('r', s.key === 'ALL' ? 3.5 : 2.8)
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

    drawActSpotlightOverlay(svg, x, m, W, H, bins);
    if (showAnc) drawAncientRail(svg, x, m, bins, !activeKeys.has('ALL'));

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(W < 520 ? 4 : W < 900 ? 6 : 10)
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
      .text(metricMode === 'rate' ? 'Branching Velocity λ (% / century)' : 'Macro Branches Formed / Century');
  }

  function renderCumChart(bins: number[], n: number) {
    const container = document.getElementById('ltt-cum-chart')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 500, 280);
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
          .ticks(W < 420 ? 4 : 6)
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
  showClimateEl?.addEventListener('change', render);
  capEraEl.addEventListener('change', render);

  renderStoryBoard();
  updateHeaders();
  render();

  return {
    rerender: render,
    refreshAncient() {
      renderStoryBoard();
      render();
    },
  };
}
