import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesAtlas from 'world-atlas/countries-50m.json';
import type { AncientSample, AtlasData } from '../types';
import { fmtYear } from './ltt';

type MapView = 'eurasia' | 'west-europe' | 'old-world';

const MAP_VIEWS: Record<MapView, { center: [number, number]; scale: number; label: string }> = {
  eurasia: { center: [19, 49], scale: 520, label: 'Europe & Pontic Steppe' },
  'west-europe': { center: [4, 49.5], scale: 1080, label: 'Western & Central Europe' },
  'old-world': { center: [26, 36], scale: 295, label: 'Full Old World (Europe, Steppe & Africa)' },
};

interface CultureBucketDef {
  id: string;
  label: string;
  era: string;
  test: (culture: string) => boolean;
}

const CULTURE_BUCKETS: CultureBucketDef[] = [
  { id: 'yamnaya', label: 'Yamnaya / Khvalynsk / Afanasievo', era: '4500–2500 BCE', test: (c) => /yamnaya|khvalynsk|afanasievo|mariupol|catacomb|poltavka|srubnaya/i.test(c) },
  { id: 'beaker', label: 'Bell Beaker', era: '2800–1900 BCE', test: (c) => /bell beaker/i.test(c) },
  { id: 'corded', label: 'Corded Ware / Únětice', era: '2900–1600 BCE', test: (c) => /corded ware|únětice|unetice|single grave/i.test(c) },
  { id: 'ba_brit', label: 'Bronze Age Britain & Ireland', era: '2400–800 BCE', test: (c) => /bronze age british|bronze age irish|wessex/i.test(c) },
  { id: 'celtic', label: 'Hallstatt / La Tène / Arras', era: '800–50 BCE', test: (c) => /arras|la t[eè]ne|hallstatt|durotrigian|gaul/i.test(c) },
  { id: 'ia_brit', label: 'Iron Age Britain & Ireland', era: '800 BCE–100 CE', test: (c) => /iron age british|iron age irish|pict/i.test(c) },
  { id: 'ia_north', label: 'Iron Age North Sea & Scandinavia', era: '500 BCE–400 CE', test: (c) => /iron age scandinavian|iron age low countries|germanic/i.test(c) },
  { id: 'roman', label: 'Roman / Early Christian', era: '1–500 CE', test: (c) => /roman|early christian|late antiquity/i.test(c) },
  { id: 'mig', label: 'Langobard / Avar / Migration', era: '400–800 CE', test: (c) => /langobard|longobard|avar|anglo-saxon|merovingian|alamanni|goth/i.test(c) },
  { id: 'viking', label: 'Viking Age', era: '750–1066 CE', test: (c) => /viking/i.test(c) },
  { id: 'med_ins', label: 'Medieval Britain & Ireland', era: '500–1500 CE', test: (c) => /medieval british|medieval irish|medieval scottish|medieval english/i.test(c) },
  { id: 'med_cont', label: 'Medieval Continental / Flemish', era: '500–1500 CE', test: (c) => /flemish|medieval german|medieval danish|medieval hungarian|medieval french|medieval spanish/i.test(c) },
];

export function initAncientMapModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
) {
  const sliderEl = document.getElementById('anc-slider') as HTMLInputElement;
  const yearLabelEl = document.getElementById('anc-year-label')!;
  const countLabelEl = document.getElementById('anc-count-label')!;
  const playBtn = document.getElementById('anc-play-btn') as HTMLButtonElement;
  const uncToggle = document.getElementById('anc-show-uncertain') as HTMLInputElement;
  const arrowsToggle = document.getElementById('anc-show-arrows') as HTMLInputElement | null;
  const searchEl = document.getElementById('anc-search-input') as HTMLInputElement | null;
  const legendEl = document.getElementById('anc-legend')!;
  const cultureGridEl = document.getElementById('anc-culture-grid');
  const detailEl = document.getElementById('anc-detail')!;

  document.getElementById('anc-geo-count')!.textContent = data.ancient.geocoded.length.toLocaleString();
  document.getElementById('anc-pend-count')!.textContent = data.ancient.pending_coords.length.toLocaleString();

  const bucketCounts = new Map<string, number>();
  for (const a of data.ancient.geocoded) {
    bucketCounts.set(a.major_clade, (bucketCounts.get(a.major_clade) || 0) + 1);
  }
  let selectedBucket: string | null = null;
  let selectedCultureId: string | null = null;
  let currentView: MapView = 'eurasia';

  // Map each geocoded sample to a culture horizon ID
  const sampleCultureMap = new Map<string, string>();
  for (const a of data.ancient.geocoded) {
    const cStr = a.culture || '';
    for (const cb of CULTURE_BUCKETS) {
      if (cb.test(cStr)) {
        sampleCultureMap.set(a.code, cb.id);
        break;
      }
    }
  }

  function renderCultureGrid() {
    if (!cultureGridEl) return;
    const cards = CULTURE_BUCKETS.map((cb) => {
      const members = data.ancient.geocoded.filter((a) => sampleCultureMap.get(a.code) === cb.id);
      if (members.length === 0) return '';
      const counts = new Map<string, { n: number; col: string }>();
      for (const m of members) {
        const prev = counts.get(m.major_clade);
        counts.set(m.major_clade, { n: (prev?.n || 0) + 1, col: m.color });
      }
      const ranked = [...counts.entries()].sort((a, b) => b[1].n - a[1].n);
      const top = ranked[0];
      const topPct = Math.round((top[1].n / members.length) * 100);
      const segs = ranked
        .map(
          ([k, v]) =>
            `<span class="act-mini-seg" style="width:${((v.n / members.length) * 100).toFixed(1)}%;background:${v.col};" title="${k}: ${v.n}/${members.length}"></span>`,
        )
        .join('');
      const isAct = selectedCultureId === cb.id;
      return `
        <button type="button" class="culture-chip ${isAct ? 'active' : ''}" data-cult="${cb.id}">
          <div class="culture-chip-top">
            <span>${cb.label}</span>
            <span class="muted">${members.length}</span>
          </div>
          <div class="culture-chip-sub">${cb.era} &middot; Top: <strong>${top[0]}</strong> (${topPct}%)</div>
          <div class="act-mini-stack" aria-hidden="true">${segs}</div>
        </button>`;
    }).join('');

    const clearBtn = selectedCultureId
      ? `<button type="button" class="culture-chip" data-cult="__CLEAR__" style="justify-content:center;align-items:center;border-style:dashed;"><strong style="color:var(--accent);">&times; Clear Culture Filter</strong></button>`
      : '';

    cultureGridEl.innerHTML = cards + clearBtn;
    cultureGridEl.querySelectorAll<HTMLButtonElement>('[data-cult]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.cult!;
        selectedCultureId = id === '__CLEAR__' || selectedCultureId === id ? null : id;
        if (selectedCultureId) sliderEl.value = sliderEl.max;
        renderCultureGrid();
        updateMap();
        renderGeoTable();
      });
    });
  }
  renderCultureGrid();

  function renderLegend() {
    const presentBuckets = data.ancient.buckets.filter((b) => bucketCounts.has(b.key));
    legendEl.innerHTML = [
      `<button type="button" class="legend-btn ${selectedBucket === null ? 'active' : ''}" data-bucket="__ALL__">All R1b clades (${data.ancient.geocoded.length.toLocaleString()})</button>`,
      ...presentBuckets.map(
        (b) =>
          `<button type="button" class="legend-btn ${selectedBucket === b.key ? 'active' : ''}" data-bucket="${b.key}"><span class="legend-dot" style="background:${b.color}"></span>${b.key} (${bucketCounts.get(b.key)})</button>`,
      ),
    ].join('');

    legendEl.querySelectorAll<HTMLButtonElement>('.legend-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.bucket!;
        selectedBucket = key === '__ALL__' || selectedBucket === key ? null : key;
        renderLegend();
        updateMap();
        renderGeoTable();
      });
    });
  }
  renderLegend();

  const pendBody = document.querySelector('#anc-pend-table tbody')!;
  pendBody.innerHTML = data.ancient.pending_coords
    .slice(0, 120)
    .map(
      (a) => `
      <tr>
        <td><code>${a.code}</code></td>
        <td>${fmtYear(a.year_mean)}</td>
        <td><a href="${a.discover_url}" target="_blank" rel="noopener"><code>${a.haplogroup}</code></a></td>
        <td><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.major_clade}</span></td>
        <td>${a.country || '—'}</td>
      </tr>`,
    )
    .join('');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const world = feature(countriesAtlas as any, (countriesAtlas as any).objects.countries) as any;

  // Compute empirical median centroids of major expansion waves for optional Migration Centroid Arrows
  function medianOf(arr: number[]): number {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  }
  function getCentroid(filterFn: (a: AncientSample) => boolean): [number, number] | null {
    const pts = data.ancient.geocoded.filter((a) => a.lat !== null && a.lon !== null && filterFn(a));
    if (pts.length < 3) return null;
    return [medianOf(pts.map((p) => p.lon!)), medianOf(pts.map((p) => p.lat!))];
  }

  const steppeHub = getCentroid((a) => a.major_clade === 'R-Z2103' && (a.year_mean ?? 0) <= -2400) || [44.0, 49.0];
  const beakerHub = getCentroid((a) => /bell beaker/i.test(a.culture || '')) || [10.5, 49.5];
  const l21Hub = getCentroid((a) => a.major_clade === 'R-L21' && (a.year_mean ?? 0) <= 0);
  const df27Hub = getCentroid((a) => a.major_clade === 'R-DF27' && (a.year_mean ?? 0) <= 0);
  const u152Hub = getCentroid((a) => a.major_clade === 'R-U152' && (a.year_mean ?? 0) <= 0);
  const u106Hub = getCentroid((a) => a.major_clade === 'R-U106' && (a.year_mean ?? 0) <= 500);
  const z2103South = getCentroid((a) => a.major_clade === 'R-Z2103' && (a.year_mean ?? 0) > -2400 && (a.year_mean ?? 0) <= 0);

  const migrationRoutes = [
    { from: steppeHub, to: beakerHub, color: '#0f172a', label: 'R-L51 Steppe → Central Europe', minYear: -3000 },
    ...(z2103South ? [{ from: steppeHub, to: z2103South, color: '#7C3AED', label: 'R-Z2103 Caucasus / Balkans', minYear: -3200 }] : []),
    ...(l21Hub ? [{ from: beakerHub, to: l21Hub, color: '#16A34A', label: 'R-L21 Atlantic / Britain & Ireland', minYear: -2500 }] : []),
    ...(df27Hub ? [{ from: beakerHub, to: df27Hub, color: '#DC2626', label: 'R-DF27 Iberia & Gascony', minYear: -2500 }] : []),
    ...(u152Hub ? [{ from: beakerHub, to: u152Hub, color: '#D97706', label: 'R-U152 Alps & Italy', minYear: -2500 }] : []),
    ...(u106Hub ? [{ from: beakerHub, to: u106Hub, color: '#2563EB', label: 'R-U106 North Sea / Germanic', minYear: -2400 }] : []),
  ];

  // Deterministic micro-offset for co-located sites
  const coordCounts = new Map<string, number>();
  const jittered = data.ancient.geocoded.map((a) => {
    const key = `${a.lat!.toFixed(2)},${a.lon!.toFixed(2)}`;
    const idx = coordCounts.get(key) || 0;
    coordCounts.set(key, idx + 1);
    const angle = idx * 1.25;
    const radius = idx === 0 ? 0 : 0.25 + Math.min(idx, 12) * 0.08;
    return {
      ...a,
      plotLat: a.lat! + Math.sin(angle) * radius * 0.65,
      plotLon: a.lon! + Math.cos(angle) * radius,
    };
  });

  function showDetail(a: AncientSample) {
    const range =
      a.year_upper !== null && a.year_lower !== null
        ? `${fmtYear(a.year_upper)} – ${fmtYear(a.year_lower)}`
        : fmtYear(a.year_mean);
    detailEl.innerHTML = `
      <h3>${a.name} <code>(${a.code})</code></h3>
      <dl class="detail-kv">
        <dt>Terminal SNP</dt>
        <dd><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.haplogroup}</span> ${a.uncertain_placement ? '<span class="badge-warn">basal/uncertain</span>' : '<span class="badge-neutral">confirmed</span>'}</dd>
        <dt>Major Clade</dt>
        <dd>${a.major_clade_label}</dd>
        <dt>Date Range</dt>
        <dd><strong>${fmtYear(a.year_mean)}</strong> (${range})</dd>
        <dt>Site / Country</dt>
        <dd>${a.site || '—'}, ${a.country || '—'}</dd>
        <dt>Culture / Era</dt>
        <dd>${a.culture || '—'}${a.time_period ? ` &middot; ${a.time_period}` : ''}</dd>
        <dt>Coordinates</dt>
        <dd><code>${a.lat?.toFixed(3)}, ${a.lon?.toFixed(3)}</code></dd>
        <dt>Discover</dt>
        <dd><a href="${a.discover_url}" target="_blank" rel="noopener">View on FTDNA Discover &nearr;</a></dd>
      </dl>
    `;
  }

  if (data.ancient.geocoded.length > 0) {
    showDetail(data.ancient.geocoded[0]);
  }

  function renderGeoTable() {
    const q = (searchEl?.value || '').trim().toLowerCase();
    const filtered = data.ancient.geocoded.filter((a) => {
      if (selectedBucket && a.major_clade !== selectedBucket) return false;
      if (selectedCultureId && sampleCultureMap.get(a.code) !== selectedCultureId) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.haplogroup.toLowerCase().includes(q) ||
        (a.country || '').toLowerCase().includes(q) ||
        (a.culture || '').toLowerCase().includes(q) ||
        (a.site || '').toLowerCase().includes(q)
      );
    });
    const geoBody = document.querySelector('#anc-geo-table tbody')!;
    geoBody.innerHTML = filtered
      .slice(0, 200)
      .map(
        (a) => `
        <tr class="clickable" data-code="${a.code}">
          <td><strong>${a.name}</strong><br/><code class="muted">${a.code}</code></td>
          <td>${fmtYear(a.year_mean)}</td>
          <td><span class="clade-tag"><span class="legend-dot" style="background:${a.color}"></span>${a.haplogroup}</span></td>
          <td>${a.site || '—'}, ${a.country || ''}</td>
          <td>${a.culture || '—'}</td>
        </tr>`,
      )
      .join('');
    const sampleByCode = new Map(data.ancient.geocoded.map((a) => [a.code, a]));
    geoBody.querySelectorAll<HTMLTableRowElement>('tr[data-code]').forEach((tr) => {
      tr.addEventListener('click', () => {
        const s = sampleByCode.get(tr.dataset.code!);
        if (s) showDetail(s);
      });
    });
  }
  renderGeoTable();
  searchEl?.addEventListener('input', renderGeoTable);

  const mapEl = document.getElementById('anc-map')!;
  const W = 780;
  const H = 470;
  const svg = d3
    .select(mapEl)
    .append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .style('width', '100%')
    .style('height', 'auto')
    .style('display', 'block');

  // Arrowhead markers per color
  const defs = svg.append('defs');
  for (const r of migrationRoutes) {
    const mid = `arr-${r.color.replace('#', '')}`;
    if (defs.select(`#${mid}`).empty()) {
      defs
        .append('marker')
        .attr('id', mid)
        .attr('viewBox', '0 0 10 10')
        .attr('refX', 7)
        .attr('refY', 5)
        .attr('markerWidth', 6)
        .attr('markerHeight', 6)
        .attr('orient', 'auto-start-reverse')
        .append('path')
        .attr('d', 'M 0 1.5 L 10 5 L 0 8.5 z')
        .attr('fill', r.color);
    }
  }

  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8');
  const mapLayer = svg.append('g');
  const dotLayer = svg.append('g');
  const arrowLayer = svg.append('g');

  function getProjection() {
    const v = MAP_VIEWS[currentView];
    return d3.geoMercator().center(v.center).scale(v.scale).translate([W / 2, H / 2]);
  }

  function drawBaseMap() {
    const proj = getProjection();
    const path = d3.geoPath(proj);
    mapLayer.selectAll('*').remove();
    mapLayer
      .selectAll('path')
      .data(world.features)
      .join('path')
      .attr('d', path as never)
      .attr('fill', '#fdfcf9')
      .attr('stroke', '#cbd5e1')
      .attr('stroke-width', 0.7);
  }

  function updateMap() {
    const cutoff = Number(sliderEl.value);
    const showUnc = uncToggle.checked;
    const showArrows = arrowsToggle ? arrowsToggle.checked : true;
    yearLabelEl.textContent = fmtYear(cutoff);

    const visible = jittered.filter((a) => {
      if (a.year_mean !== null && a.year_mean > cutoff) return false;
      if (!showUnc && a.uncertain_placement) return false;
      if (selectedBucket && a.major_clade !== selectedBucket) return false;
      if (selectedCultureId && sampleCultureMap.get(a.code) !== selectedCultureId) return false;
      return true;
    });

    countLabelEl.textContent = `${visible.length.toLocaleString()} of ${data.ancient.geocoded.length.toLocaleString()} burials shown`;
    const proj = getProjection();

    dotLayer
      .selectAll<SVGCircleElement, (typeof jittered)[number]>('circle')
      .data(visible, (d) => d.code)
      .join('circle')
      .attr('cx', (d) => (proj([d.plotLon, d.plotLat]) || [-99, -99])[0])
      .attr('cy', (d) => (proj([d.plotLon, d.plotLat]) || [-99, -99])[1])
      .attr('r', (d) => (d.year_mean !== null && d.year_mean > cutoff - 400 ? 6.2 : 4.5))
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', (d) => (d.uncertain_placement ? 0.5 : 0.86))
      .attr('stroke', (d) => (d.uncertain_placement ? '#0f172a' : '#ffffff'))
      .attr('stroke-width', (d) => (d.uncertain_placement ? 1.1 : 0.9))
      .attr('stroke-dasharray', (d) => (d.uncertain_placement ? '2,1.5' : 'none'))
      .style('cursor', 'pointer')
      .on('click', (_, d) => showDetail(d))
      .on('mousemove', (ev, d) => {
        showTip(
          ev,
          `<strong>${d.name}</strong> (<code>${d.code}</code>)<br/><b>${fmtYear(d.year_mean)}</b> &bull; <code>${d.haplogroup}</code><br/>${d.site || '—'}, ${d.country || '—'}<br/><span class="muted">${d.culture || '—'}</span>`,
        );
      })
      .on('mouseleave', hideTip);

    // Draw Migration Centroid Arrows (empirical median trajectories)
    arrowLayer.selectAll('*').remove();
    if (showArrows && !selectedCultureId) {
      const activeRoutes = migrationRoutes.filter((r) => cutoff >= r.minYear);
      for (const r of activeRoutes) {
        const p1 = proj(r.from as [number, number]);
        const p2 = proj(r.to as [number, number]);
        if (!p1 || !p2) continue;
        const mx = (p1[0] + p2[0]) / 2;
        const my = (p1[1] + p2[1]) / 2 - 22;
        arrowLayer
          .append('path')
          .attr('d', `M ${p1[0]},${p1[1]} Q ${mx},${my} ${p2[0]},${p2[1]}`)
          .attr('fill', 'none')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 4.5)
          .attr('stroke-opacity', 0.72)
          .style('pointer-events', 'none');
        arrowLayer
          .append('path')
          .attr('d', `M ${p1[0]},${p1[1]} Q ${mx},${my} ${p2[0]},${p2[1]}`)
          .attr('fill', 'none')
          .attr('stroke', r.color)
          .attr('stroke-width', 2.4)
          .attr('stroke-dasharray', '6,3')
          .attr('marker-end', `url(#arr-${r.color.replace('#', '')})`)
          .style('cursor', 'pointer')
          .on('mousemove', (ev) => {
            showTip(ev, `<strong>Empirical Centroid Vector</strong><br/>${r.label}<br/><span class="muted">Computed from median burial lat/lon</span>`);
          })
          .on('mouseleave', hideTip);
      }
    }
  }

  document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentView = btn.dataset.mapView as MapView;
      document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((b) =>
        b.classList.toggle('active', b === btn),
      );
      drawBaseMap();
      updateMap();
    });
  });

  let timer: number | null = null;
  function stopPlay() {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
      playBtn.textContent = '▶ Play Migration Timeline';
    }
  }

  playBtn.addEventListener('click', () => {
    if (timer !== null) {
      stopPlay();
      return;
    }
    if (Number(sliderEl.value) >= Number(sliderEl.max)) {
      sliderEl.value = sliderEl.min;
    }
    playBtn.textContent = '⏸ Pause Timeline';
    timer = window.setInterval(() => {
      const cur = Number(sliderEl.value);
      const step = cur < -4500 ? 500 : 200;
      const next = Math.min(Number(sliderEl.max), cur + step);
      sliderEl.value = String(next);
      updateMap();
      if (next >= Number(sliderEl.max)) stopPlay();
    }, 260);
  });

  sliderEl.addEventListener('input', () => {
    stopPlay();
    updateMap();
  });
  uncToggle.addEventListener('change', updateMap);
  arrowsToggle?.addEventListener('change', updateMap);

  drawBaseMap();
  updateMap();

  return {
    filterByBucket(bucketKey: string | null, sampleCode?: string) {
      stopPlay();
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      selectedCultureId = null;
      sliderEl.value = sliderEl.max;
      renderLegend();
      renderCultureGrid();
      updateMap();
      renderGeoTable();
      if (sampleCode) {
        const match = data.ancient.geocoded.find((a) => a.code === sampleCode);
        if (match) showDetail(match);
      }
    },
    jumpToEra(cutoffYear: number, bucketKey: string | null = null) {
      stopPlay();
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      selectedCultureId = null;
      const clamped = Math.max(Number(sliderEl.min), Math.min(Number(sliderEl.max), cutoffYear));
      sliderEl.value = String(clamped);
      renderLegend();
      renderCultureGrid();
      updateMap();
      renderGeoTable();
    },
  };
}
