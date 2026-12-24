import * as d3 from 'd3';
import { feature } from 'topojson-client';
import countriesUrl from 'world-atlas/countries-50m.json?url';

let cachedCountriesAtlas: Promise<unknown> | null = null;
function loadCountriesAtlas(): Promise<unknown> {
  if (!cachedCountriesAtlas) {
    cachedCountriesAtlas = fetch(countriesUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load map geometry: HTTP ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        cachedCountriesAtlas = null;
        throw err;
      });
  }
  return cachedCountriesAtlas;
}
import type { AncientSample, AtlasData } from '../types';
import { fmtYear } from './ltt';
import { copyText } from '../utils/atlasTools';
import { getAncientCitation, ISO_NUM_TO_COUNTRY, normalizeCountryKey } from '../utils/editorialAtlas';
import { esc } from '../utils/suite';

type MapView = 'eurasia' | 'west-europe' | 'old-world';

const REGION_BOUNDS: Record<MapView, [[number, number], [number, number]]> = {
  eurasia: [[-13, 33], [58, 66]],
  'west-europe': [[-12, 36], [22, 60]],
  'old-world': [[-18, 4], [96, 68]],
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

interface PlottedSample extends AncientSample {
  plotLat: number;
  plotLon: number;
  px: number;
  py: number;
}

export async function initAncientMapModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
  onSelectSample?: (code: string | null) => void,
) {
  const countriesAtlas = await loadCountriesAtlas();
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
  let dateFilter = 'all';
  let covFilter = 'all';
  let mtdnaFilter = 'all';
  let currentView: MapView | null = 'eurasia';
  let currentK = 1;
  let highlightedCode: string | null = null;

  const dateSelectEl = document.getElementById('anc-filter-date') as HTMLSelectElement | null;
  const covSelectEl = document.getElementById('anc-filter-cov') as HTMLSelectElement | null;
  const mtdnaSelectEl = document.getElementById('anc-filter-mtdna') as HTMLSelectElement | null;
  const resetFilterBtn = document.getElementById('anc-filter-reset') as HTMLButtonElement | null;

  const allSamples = [...data.ancient.geocoded, ...data.ancient.pending_coords];
  const hasDateMethod = allSamples.some((s) => Boolean(s.date_method));
  const hasCov = allSamples.some((s) => s.cov !== undefined && s.cov !== null);
  const dateWrap = document.querySelector<HTMLElement>('[data-anc-filter="date"]');
  const covWrap = document.querySelector<HTMLElement>('[data-anc-filter="cov"]');
  if (dateWrap && !hasDateMethod) dateWrap.hidden = true;
  if (covWrap && !hasCov) covWrap.hidden = true;

  function matchesMtdna(mt: string | undefined, filter: string): boolean {
    if (filter === 'all') return true;
    const v = (mt || '').trim().toUpperCase();
    if (!v) return false;
    if (filter === 'VHV') return v.startsWith('HV') || v.startsWith('V');
    if (filter === 'IWX') return v.startsWith('I') || v.startsWith('W') || v.startsWith('X');
    return v.startsWith(filter);
  }

  function matchesResearchFilters(a: AncientSample): boolean {
    if (dateFilter !== 'all' && a.date_method !== dateFilter) return false;
    if (covFilter !== 'all' && (a.cov === undefined || a.cov === null || a.cov < Number(covFilter))) return false;
    if (!matchesMtdna(a.mtdna, mtdnaFilter)) return false;
    return true;
  }

  function syncFilterResetBtn() {
    if (!resetFilterBtn) return;
    resetFilterBtn.hidden = dateFilter === 'all' && covFilter === 'all' && mtdnaFilter === 'all';
  }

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

  // Natural Earth projection fitted to Full Old World + North Atlantic (so all presets share 1 smooth zoomable globe)
  // Phones get a smaller canvas so dots and labels stay readable instead of shrinking with the map.
  const phone = window.innerWidth <= 720;
  const W = phone ? 440 : 800;
  const H = phone ? 380 : 470;
  const fitGeo = {
    type: 'Feature' as const,
    geometry: {
      type: 'MultiPoint' as const,
      coordinates: [
        [-22, 2],
        [102, 2],
        [25, 2],
        [25, 70],
      ],
    },
    properties: {},
  };
  const proj = d3.geoNaturalEarth1().fitExtent(
    [
      [12, 12],
      [W - 12, H - 12],
    ],
    fitGeo,
  );
  const pathGen = d3.geoPath(proj);

  // Compact golden-angle phyllotaxis jitter (<= 0.28 deg) + chronological layering (oldest underneath, newest on top)
  const coordCounts = new Map<string, number>();
  const plotted: PlottedSample[] = data.ancient.geocoded
    .map((a) => {
      const key = `${a.lat!.toFixed(2)},${a.lon!.toFixed(2)}`;
      const idx = coordCounts.get(key) || 0;
      coordCounts.set(key, idx + 1);
      const angle = idx * 2.399963229728653;
      const radius = idx === 0 ? 0 : Math.min(0.28, 0.05 * Math.sqrt(idx));
      const plotLat = a.lat! + Math.sin(angle) * radius * 0.68;
      const plotLon = a.lon! + Math.cos(angle) * radius;
      const pt = proj([plotLon, plotLat]) || [-999, -999];
      return { ...a, plotLat, plotLon, px: pt[0], py: pt[1] };
    })
    .sort((a, b) => (a.year_mean ?? -99999) - (b.year_mean ?? -99999));

  const sampleByCode = new Map(plotted.map((a) => [a.code, a]));

  function setActiveViewButtons(view: MapView | null) {
    currentView = view;
    document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((b) => {
      b.classList.toggle('active', view !== null && b.dataset.mapView === view);
    });
  }

  function renderCultureGrid() {
    if (!cultureGridEl) return;
    const cards = CULTURE_BUCKETS.map((cb) => {
      const members = plotted.filter((a) => sampleCultureMap.get(a.code) === cb.id);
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
        const shown = updateMap();
        renderGeoTable();
        if (selectedCultureId || selectedBucket) autoFrameSamples(shown);
        else zoomToRegion('eurasia');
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
        const shown = updateMap();
        renderGeoTable();
        if (selectedBucket || selectedCultureId) autoFrameSamples(shown);
        else zoomToRegion('eurasia');
      });
    });
  }
  renderLegend();

  const pendBody = document.querySelector('#anc-pend-table tbody')!;
  function renderPendTable() {
    const filteredPend = data.ancient.pending_coords.filter((a) => {
      if (selectedBucket && a.major_clade !== selectedBucket) return false;
      return matchesResearchFilters(a);
    });
    pendBody.innerHTML = filteredPend
      .slice(0, 120)
      .map(
        (a) => `
        <tr class="clickable${highlightedCode === a.code ? ' selected' : ''}" data-code="${esc(a.code)}">
          <td><code>${esc(a.code)}</code></td>
          <td>${esc(fmtYear(a.year_mean))}</td>
          <td><a href="${esc(a.discover_url)}" target="_blank" rel="noopener"><code>${esc(a.haplogroup)}</code></a></td>
          <td><span class="clade-tag"><span class="legend-dot" style="background:${esc(a.color)}"></span>${esc(a.major_clade)}</span></td>
          <td>${esc(a.country || '—')}</td>
        </tr>`,
      )
      .join('');
    pendBody.querySelectorAll<HTMLTableRowElement>('tr[data-code]').forEach((tr) => {
      tr.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).tagName === 'A') return;
        focusSample(tr.dataset.code || '', true);
      });
    });
  }
  renderPendTable();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const worldAll = feature(countriesAtlas as any, (countriesAtlas as any).objects.countries) as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landFeatures = (worldAll.features as any[]).filter((f) => String(f.id) !== '010');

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

  function showDetail(a: AncientSample, isPending = false) {
    highlightedCode = a.code;
    const range =
      a.year_upper !== null && a.year_lower !== null
        ? `${fmtYear(a.year_upper)} – ${fmtYear(a.year_lower)}`
        : fmtYear(a.year_mean);
    const cit = getAncientCitation(a);
    const mtHtml = a.mtdna
      ? `<dt>Maternal mtDNA</dt><dd><span class="badge-neutral" style="background:#f3e8ff;color:#6b21a8;border-color:#d8b4fe;font-family:var(--font-mono);font-weight:700;">${esc(a.mtdna)}</span> <span class="muted" style="font-size:0.75rem;">(AADR v66.p1)</span></dd>`
      : '';
    const dateBadge =
      a.date_method === 'Direct 14C'
        ? `<span class="badge-neutral" style="background:#dcfce7;color:#166534;border-color:#86efac;">Direct ¹⁴C</span>`
        : a.date_method === 'Context'
          ? `<span class="badge-neutral">Context date</span>`
          : '';
    const covHtml = a.cov !== undefined ? ` <span class="badge-neutral">${a.cov}&times; cov</span>` : '';
    const c14Row = a.c14_date
      ? `<dt>Radiocarbon Lab</dt><dd><code style="font-size:0.76rem;">${esc(a.c14_date)}</code></dd>`
      : '';
    const coordsRow =
      a.lat !== null && a.lon !== null
        ? `<dt>Coordinates</dt><dd><code>${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}</code></dd>`
        : '';
    const pendBadge = isPending ? ` <span class="badge-warn">Pending dig coordinates</span>` : '';
    detailEl.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.35rem;">
        <h3 style="margin:0;">${esc(a.name)} <code>(${esc(a.code)})</code></h3>
        <button type="button" id="anc-copy-link-btn" class="btn-secondary anc-copy-link">Copy burial link</button>
      </div>
      <dl class="detail-kv">
        <dt>Terminal SNP</dt>
        <dd><span class="clade-tag"><span class="legend-dot" style="background:${esc(a.color)}"></span>${esc(a.haplogroup)}</span> ${a.uncertain_placement ? '<span class="badge-warn">basal/uncertain</span>' : '<span class="badge-neutral">confirmed</span>'}${covHtml}${pendBadge}</dd>
        <dt>Major Clade</dt>
        <dd>${esc(a.major_clade_label)}</dd>
        ${mtHtml}
        <dt>Date Range</dt>
        <dd><strong>${esc(fmtYear(a.year_mean))}</strong> (${esc(range)}) ${dateBadge}</dd>
        ${c14Row}
        <dt>Site / Country</dt>
        <dd>${esc(a.site || '—')}, ${esc(a.country || '—')}</dd>
        <dt>Culture / Era</dt>
        <dd>${esc(a.culture || '—')}${a.time_period ? ` &middot; ${esc(a.time_period)}` : ''}</dd>
        ${coordsRow}
        <dt>Academic Source</dt>
        <dd><a href="${esc(cit.doiUrl)}" target="_blank" rel="noopener">${esc(cit.citation)}</a> <span class="badge-neutral">${esc(cit.dataset)}</span></dd>
        <dt>Discover</dt>
        <dd><a href="${esc(a.discover_url)}" target="_blank" rel="noopener">View on FTDNA Discover &nearr;</a></dd>
      </dl>
    `;
    document.getElementById('anc-copy-link-btn')?.addEventListener('click', () => {
      const url = `${window.location.origin}${window.location.pathname}?tab=ancient&sample=${encodeURIComponent(a.code)}`;
      void copyText(url, `Burial link for ${a.code} copied`);
    });
    applyZoomStyling();
  }

  const sampleByCodeLower = new Map(plotted.map((a) => [a.code.toLowerCase(), a]));
  const pendingByCodeLower = new Map(data.ancient.pending_coords.map((a) => [a.code.toLowerCase(), a]));

  function renderGeoTable() {
    const q = (searchEl?.value || '').trim().toLowerCase();
    const filtered = plotted.filter((a) => {
      if (selectedBucket && a.major_clade !== selectedBucket) return false;
      if (selectedCultureId && sampleCultureMap.get(a.code) !== selectedCultureId) return false;
      if (!matchesResearchFilters(a)) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.haplogroup.toLowerCase().includes(q) ||
        (a.country || '').toLowerCase().includes(q) ||
        (a.culture || '').toLowerCase().includes(q) ||
        (a.site || '').toLowerCase().includes(q) ||
        (a.pub || '').toLowerCase().includes(q) ||
        (a.mtdna || '').toLowerCase().includes(q)
      );
    });
    const geoBody = document.querySelector('#anc-geo-table tbody')!;
    geoBody.innerHTML = filtered
      .slice(0, 200)
      .map(
        (a) => `
        <tr class="clickable${highlightedCode === a.code ? ' selected' : ''}" data-code="${esc(a.code)}">
          <td><strong>${esc(a.name)}</strong><br/><code class="muted">${esc(a.code)}</code></td>
          <td>${esc(fmtYear(a.year_mean))}</td>
          <td><span class="clade-tag"><span class="legend-dot" style="background:${esc(a.color)}"></span>${esc(a.haplogroup)}</span></td>
          <td>${esc(a.site || '—')}, ${esc(a.country || '')}</td>
          <td>${esc(a.culture || '—')}</td>
        </tr>`,
      )
      .join('');
    geoBody.querySelectorAll<HTMLTableRowElement>('tr[data-code]').forEach((tr) => {
      tr.addEventListener('click', () => {
        focusSample(tr.dataset.code || '', true);
      });
    });
  }
  renderGeoTable();
  searchEl?.addEventListener('input', renderGeoTable);

  const mapEl = document.getElementById('anc-map')!;
  mapEl.innerHTML = '';
  const svg = d3
    .select(mapEl)
    .append('svg')
    .attr('viewBox', `0 0 ${W} ${H}`)
    .style('width', '100%')
    .style('height', 'auto')
    .style('display', 'block')
    .style('cursor', 'grab');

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
        .attr('markerWidth', 5.5)
        .attr('markerHeight', 5.5)
        .attr('orient', 'auto-start-reverse')
        .append('path')
        .attr('d', 'M 0 1.5 L 10 5 L 0 8.5 z')
        .attr('fill', r.color);
    }
  }

  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8');
  const zoomRoot = svg.append('g');
  const gratPath = zoomRoot
    .append('path')
    .datum(d3.geoGraticule10())
    .attr('d', pathGen as never)
    .attr('fill', 'none')
    .attr('stroke', '#d6e4f0')
    .attr('stroke-width', 0.45);
  const landPaths = zoomRoot
    .append('g')
    .selectAll('path')
    .data(landFeatures)
    .join('path')
    .attr('d', pathGen as never)
    .attr('fill', '#fdfcf9')
    .attr('stroke', '#cbd5e1')
    .attr('stroke-width', 0.65);

  const dotLayer = zoomRoot.append('g');
  const arrowLayer = zoomRoot.append('g');

  const zoomCtrl = document.createElement('div');
  zoomCtrl.className = 'map-zoom-controls';
  zoomCtrl.innerHTML = `
    <button type="button" class="map-zoom-btn" data-zoom="in" aria-label="Zoom in" title="Zoom in">+</button>
    <button type="button" class="map-zoom-btn" data-zoom="out" aria-label="Zoom out" title="Zoom out">&minus;</button>
    <button type="button" class="map-zoom-btn" data-zoom="reset" aria-label="Reset view" title="Reset view">&#8634;</button>
  `;
  mapEl.appendChild(zoomCtrl);

  const hintEl = document.createElement('div');
  hintEl.className = 'map-zoom-hint';
  mapEl.appendChild(hintEl);

  function updateHint() {
    const viewLabel =
      currentView === 'eurasia'
        ? 'Europe & Steppe'
        : currentView === 'west-europe'
          ? 'Western Europe'
          : currentView === 'old-world'
            ? 'Full Old World'
            : 'Custom zoom';
    hintEl.textContent = `${phone ? 'Two fingers to zoom and move' : 'Scroll to zoom · Drag to pan'} · ${viewLabel} (${currentK.toFixed(1)}×)`;
  }

  function dotRadius(d: PlottedSample, cutoff: number): number {
    const isHl = highlightedCode === d.code;
    const isRecent = d.year_mean !== null && d.year_mean > cutoff - 400;
    const base = isHl ? 5.6 : isRecent ? 4.4 : 3.3;
    return base / Math.pow(currentK, 0.58);
  }

  function applyZoomStyling() {
    const cutoff = Number(sliderEl.value);
    gratPath.attr('stroke-width', 0.45 / currentK);
    landPaths.attr('stroke-width', 0.65 / currentK);
    dotLayer
      .selectAll<SVGCircleElement, PlottedSample>('circle')
      .attr('r', (d) => dotRadius(d, cutoff))
      .attr('stroke', (d) => (highlightedCode === d.code ? '#0f172a' : d.uncertain_placement ? '#0f172a' : '#ffffff'))
      .attr('stroke-width', (d) => (highlightedCode === d.code ? 1.8 : d.uncertain_placement ? 1.0 : 0.7) / Math.pow(currentK, 0.65));
    arrowLayer.selectAll('path.arrow-halo').attr('stroke-width', 4.0 / Math.pow(currentK, 0.72));
    arrowLayer
      .selectAll('path.arrow-line')
      .attr('stroke-width', 2.2 / Math.pow(currentK, 0.72))
      .attr('stroke-dasharray', `${(5.5 / Math.pow(currentK, 0.65)).toFixed(2)},${(2.8 / Math.pow(currentK, 0.65)).toFixed(2)}`);
  }

  const zoom = d3
    .zoom<SVGSVGElement, unknown>()
    // One finger scrolls the page; two fingers (or the buttons) move the map.
    .filter((ev) => (ev.type.startsWith('touch') ? ev.touches.length > 1 : (!ev.ctrlKey || ev.type === 'wheel') && !ev.button))
    .scaleExtent([0.85, 14])
    .translateExtent([
      [-120, -80],
      [W + 120, H + 80],
    ])
    .on('start', () => svg.style('cursor', 'grabbing'))
    .on('end', () => svg.style('cursor', 'grab'))
    .on('zoom', (ev) => {
      zoomRoot.attr('transform', ev.transform.toString());
      currentK = ev.transform.k;
      if (ev.sourceEvent) setActiveViewButtons(null);
      applyZoomStyling();
      updateHint();
    });

  svg.call(zoom);

  function transformForPixelBox(x0: number, y0: number, x1: number, y1: number, pad = 26, maxK = 6.5): d3.ZoomTransform {
    const dx = Math.max(24, x1 - x0);
    const dy = Math.max(24, y1 - y0);
    const k = Math.max(0.95, Math.min(maxK, (W - pad * 2) / dx, (H - pad * 2) / dy));
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    return d3.zoomIdentity.translate(W / 2 - cx * k, H / 2 - cy * k).scale(k);
  }

  function zoomToRegion(view: MapView, animate = true) {
    setActiveViewButtons(view);
    const [[lonMin, latMin], [lonMax, latMax]] = REGION_BOUNDS[view];
    const corners = [
      proj([lonMin, latMax]),
      proj([lonMax, latMax]),
      proj([lonMin, latMin]),
      proj([lonMax, latMin]),
    ].filter((p): p is [number, number] => p !== null);
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    const target = transformForPixelBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 18, 8);
    if (animate) svg.transition().duration(450).call(zoom.transform, target);
    else svg.call(zoom.transform, target);
  }

  function autoFrameSamples(samples: PlottedSample[]) {
    if (samples.length === 0) return;
    const xs = samples.map((s) => s.px).sort((a, b) => a - b);
    const ys = samples.map((s) => s.py).sort((a, b) => a - b);
    const trim = samples.length > 15 ? Math.floor(samples.length * 0.04) : 0;
    const target = transformForPixelBox(xs[trim], ys[trim], xs[xs.length - 1 - trim], ys[ys.length - 1 - trim], 36, 5.2);
    setActiveViewButtons(null);
    svg.transition().duration(450).call(zoom.transform, target);
  }

  zoomCtrl.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.zoom;
      if (act === 'in') {
        setActiveViewButtons(null);
        svg.transition().duration(250).call(zoom.scaleBy, 1.65);
      } else if (act === 'out') {
        setActiveViewButtons(null);
        svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.65);
      } else {
        zoomToRegion('eurasia');
      }
    });
  });

  const modernToggle = document.getElementById('anc-show-modern') as HTMLInputElement | null;

  function applyModernHotspotOverlay() {
    const enabled = !!modernToggle?.checked;
    if (!enabled) {
      landPaths.attr('fill', '#f8fafc').on('mousemove', null).on('mouseleave', null);
      return;
    }
    const targetCladeKey = selectedBucket || 'R-M343';
    const mc = data.major_clades.find((c) => c.clade === targetCladeKey) || data.major_clades.find((c) => c.clade === 'R-M343');
    const prevByNorm = new Map<string, { country: string; pct: number; count: number }>();
    let maxPct = 0.01;
    for (const c of mc?.countries || []) {
      if (c.prevalence_pct !== null && c.count >= 5) {
        const k = normalizeCountryKey(c.country);
        prevByNorm.set(k, { country: c.country, pct: c.prevalence_pct, count: c.count });
        if (c.prevalence_pct > maxPct) maxPct = c.prevalence_pct;
      }
    }
    const colorScale = d3.scaleSequential(d3.interpolateYlGnBu).domain([0, maxPct]);
    landPaths
      .attr('fill', (feat: any) => {
        const iso = String(feat.id ?? '').padStart(3, '0');
        const cname = ISO_NUM_TO_COUNTRY[iso];
        if (!cname) return '#f8fafc';
        const hit = prevByNorm.get(normalizeCountryKey(cname));
        return hit ? colorScale(hit.pct) : '#f8fafc';
      })
      .on('mousemove', (ev: MouseEvent, feat: any) => {
        const iso = String(feat.id ?? '').padStart(3, '0');
        const cname = ISO_NUM_TO_COUNTRY[iso];
        if (!cname) return;
        const hit = prevByNorm.get(normalizeCountryKey(cname));
        if (hit) {
          showTip(
            ev,
            `<strong>${hit.country}</strong> (Modern ${mc?.clade || 'R1b'} hotspot)<br/>Adjusted share: <b>${hit.pct.toFixed(2)}%</b> of testers (${hit.count.toLocaleString()} kits)`,
          );
        }
      })
      .on('mouseleave', hideTip);
  }

  function updateMap(): PlottedSample[] {
    const cutoff = Number(sliderEl.value);
    const showUnc = uncToggle.checked;
    const showArrows = arrowsToggle ? arrowsToggle.checked : true;
    yearLabelEl.textContent = fmtYear(cutoff);
    applyModernHotspotOverlay();

    const visible = plotted.filter((a) => {
      if (a.year_mean !== null && a.year_mean > cutoff) return false;
      if (!showUnc && a.uncertain_placement) return false;
      if (selectedBucket && a.major_clade !== selectedBucket) return false;
      if (selectedCultureId && sampleCultureMap.get(a.code) !== selectedCultureId) return false;
      if (!matchesResearchFilters(a)) return false;
      return true;
    });

    countLabelEl.textContent = `${visible.length.toLocaleString()} of ${plotted.length.toLocaleString()} burials shown`;

    dotLayer
      .selectAll<SVGCircleElement, PlottedSample>('circle')
      .data(visible, (d) => d.code)
      .join('circle')
      .attr('cx', (d) => d.px)
      .attr('cy', (d) => d.py)
      .attr('r', (d) => dotRadius(d, cutoff))
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', (d) => (d.uncertain_placement ? 0.5 : 0.86))
      .attr('stroke', (d) => (highlightedCode === d.code ? '#0f172a' : d.uncertain_placement ? '#0f172a' : '#ffffff'))
      .attr('stroke-width', (d) => (highlightedCode === d.code ? 1.8 : d.uncertain_placement ? 1.0 : 0.7) / Math.pow(currentK, 0.65))
      .attr('stroke-dasharray', (d) => (d.uncertain_placement ? '2,1.5' : 'none'))
      .style('cursor', 'pointer')
      .on('click', (_, d) => focusSample(d.code, true))
      .on('mousemove', (ev, d) => {
        showTip(
          ev,
          `<strong>${esc(d.name)}</strong> (<code>${esc(d.code)}</code>)<br/><b>${esc(fmtYear(d.year_mean))}</b> &bull; <code>${esc(d.haplogroup)}</code><br/>${esc(d.site || '—')}, ${esc(d.country || '—')}<br/><span class="muted">${esc(d.culture || '—')}</span>`,
        );
      })
      .on('mouseleave', hideTip);

    arrowLayer.selectAll('*').remove();
    if (showArrows && !selectedCultureId) {
      const activeRoutes = migrationRoutes.filter((r) => cutoff >= r.minYear);
      for (const r of activeRoutes) {
        const p1 = proj(r.from as [number, number]);
        const p2 = proj(r.to as [number, number]);
        if (!p1 || !p2) continue;
        const mx = (p1[0] + p2[0]) / 2;
        const my = (p1[1] + p2[1]) / 2 - 16;
        arrowLayer
          .append('path')
          .attr('class', 'arrow-halo')
          .attr('d', `M ${p1[0]},${p1[1]} Q ${mx},${my} ${p2[0]},${p2[1]}`)
          .attr('fill', 'none')
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 4.0 / Math.pow(currentK, 0.72))
          .attr('stroke-opacity', 0.72)
          .style('pointer-events', 'none');
        arrowLayer
          .append('path')
          .attr('class', 'arrow-line')
          .attr('d', `M ${p1[0]},${p1[1]} Q ${mx},${my} ${p2[0]},${p2[1]}`)
          .attr('fill', 'none')
          .attr('stroke', r.color)
          .attr('stroke-width', 2.2 / Math.pow(currentK, 0.72))
          .attr('stroke-dasharray', `${(5.5 / Math.pow(currentK, 0.65)).toFixed(2)},${(2.8 / Math.pow(currentK, 0.65)).toFixed(2)}`)
          .attr('marker-end', `url(#arr-${r.color.replace('#', '')})`)
          .style('cursor', 'pointer')
          .on('mousemove', (ev) => {
            showTip(ev, `<strong>Empirical Centroid Vector</strong><br/>${r.label}<br/><span class="muted">Computed from median burial lat/lon</span>`);
          })
          .on('mouseleave', hideTip);
      }
    }
    return visible;
  }

  document.querySelectorAll<HTMLButtonElement>('[data-map-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      zoomToRegion(btn.dataset.mapView as MapView);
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
  modernToggle?.addEventListener('change', updateMap);
  arrowsToggle?.addEventListener('change', updateMap);

  if (plotted.length > 0) showDetail(plotted[0]);
  updateMap();
  zoomToRegion('eurasia', false);

  function applyResearchFilterChange() {
    syncFilterResetBtn();
    updateMap();
    renderGeoTable();
    renderPendTable();
  }
  dateSelectEl?.addEventListener('change', () => {
    dateFilter = dateSelectEl.value;
    applyResearchFilterChange();
  });
  covSelectEl?.addEventListener('change', () => {
    covFilter = covSelectEl.value;
    applyResearchFilterChange();
  });
  mtdnaSelectEl?.addEventListener('change', () => {
    mtdnaFilter = mtdnaSelectEl.value;
    applyResearchFilterChange();
  });
  resetFilterBtn?.addEventListener('click', () => {
    dateFilter = 'all';
    covFilter = 'all';
    mtdnaFilter = 'all';
    if (dateSelectEl) dateSelectEl.value = 'all';
    if (covSelectEl) covSelectEl.value = 'all';
    if (mtdnaSelectEl) mtdnaSelectEl.value = 'all';
    applyResearchFilterChange();
  });

  function focusSample(code: string, pushUrl = false) {
    const clean = code.trim().toLowerCase();
    const match = sampleByCode.get(code) || sampleByCodeLower.get(clean);
    if (match) {
      let needRedraw = false;
      if (selectedBucket && selectedBucket !== match.major_clade) {
        selectedBucket = null;
        renderLegend();
        needRedraw = true;
      }
      if (selectedCultureId && sampleCultureMap.get(match.code) !== selectedCultureId) {
        selectedCultureId = null;
        renderCultureGrid();
        needRedraw = true;
      }
      if (!matchesResearchFilters(match)) {
        dateFilter = 'all';
        covFilter = 'all';
        mtdnaFilter = 'all';
        if (dateSelectEl) dateSelectEl.value = 'all';
        if (covSelectEl) covSelectEl.value = 'all';
        if (mtdnaSelectEl) mtdnaSelectEl.value = 'all';
        syncFilterResetBtn();
        needRedraw = true;
      }
      if (!uncToggle.checked && match.uncertain_placement) {
        uncToggle.checked = true;
        needRedraw = true;
      }
      if (match.year_mean !== null && match.year_mean > Number(sliderEl.value)) {
        sliderEl.value = sliderEl.max;
        needRedraw = true;
      }
      if (needRedraw) {
        updateMap();
        renderGeoTable();
        renderPendTable();
      }
      showDetail(match, false);
      const targetK = Math.max(currentK, 3.5);
      setActiveViewButtons(null);
      svg
        .transition()
        .duration(450)
        .call(zoom.transform, d3.zoomIdentity.translate(W / 2 - match.px * targetK, H / 2 - match.py * targetK).scale(targetK));
      if (pushUrl) onSelectSample?.(match.code);
      return;
    }
    const pend = pendingByCodeLower.get(clean);
    if (pend) {
      showDetail(pend, true);
      renderPendTable();
      if (pushUrl) onSelectSample?.(pend.code);
    }
  }

  return {
    focusSample(code: string) {
      stopPlay();
      focusSample(code, false);
    },
    filterByBucket(bucketKey: string | null, sampleCode?: string) {
      stopPlay();
      if (sampleCode) {
        focusSample(sampleCode, false);
        return;
      }
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      selectedCultureId = null;
      sliderEl.value = sliderEl.max;
      renderLegend();
      renderCultureGrid();
      const shown = updateMap();
      renderGeoTable();
      renderPendTable();
      if (selectedBucket) autoFrameSamples(shown);
      else zoomToRegion('eurasia');
    },
    jumpToEra(cutoffYear: number, bucketKey: string | null = null) {
      stopPlay();
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      selectedCultureId = null;
      const clamped = Math.max(Number(sliderEl.min), Math.min(Number(sliderEl.max), cutoffYear));
      sliderEl.value = String(clamped);
      renderLegend();
      renderCultureGrid();
      const shown = updateMap();
      renderGeoTable();
      if (selectedBucket) autoFrameSamples(shown);
      else zoomToRegion('eurasia');
    },
  };
}
