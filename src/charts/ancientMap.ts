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
  const searchEl = document.getElementById('anc-search-input') as HTMLInputElement | null;
  const legendEl = document.getElementById('anc-legend')!;
  const detailEl = document.getElementById('anc-detail')!;

  document.getElementById('anc-geo-count')!.textContent = String(data.ancient.geocoded.length);
  document.getElementById('anc-pend-count')!.textContent = String(data.ancient.pending_coords.length);

  const bucketCounts = new Map<string, number>();
  for (const a of data.ancient.geocoded) {
    bucketCounts.set(a.major_clade, (bucketCounts.get(a.major_clade) || 0) + 1);
  }
  let selectedBucket: string | null = null;
  let currentView: MapView = 'eurasia';

  function renderLegend() {
    const presentBuckets = data.ancient.buckets.filter((b) => bucketCounts.has(b.key));
    legendEl.innerHTML = [
      `<button type="button" class="legend-btn ${selectedBucket === null ? 'active' : ''}" data-bucket="__ALL__">All R1b clades (${data.ancient.geocoded.length})</button>`,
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

  // Pending coords table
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

  // Deterministic micro-offset for co-located archaeological sites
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

  svg.append('rect').attr('width', W).attr('height', H).attr('fill', '#e8f1f8');
  const mapLayer = svg.append('g');
  const dotLayer = svg.append('g');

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
    yearLabelEl.textContent = fmtYear(cutoff);

    const visible = jittered.filter((a) => {
      if (a.year_mean !== null && a.year_mean > cutoff) return false;
      if (!showUnc && a.uncertain_placement) return false;
      if (selectedBucket && a.major_clade !== selectedBucket) return false;
      return true;
    });

    countLabelEl.textContent = `${visible.length} of ${data.ancient.geocoded.length} burials shown`;
    const proj = getProjection();

    dotLayer
      .selectAll<SVGCircleElement, (typeof jittered)[number]>('circle')
      .data(visible, (d) => d.code)
      .join('circle')
      .attr('cx', (d) => (proj([d.plotLon, d.plotLat]) || [-99, -99])[0])
      .attr('cy', (d) => (proj([d.plotLon, d.plotLat]) || [-99, -99])[1])
      .attr('r', (d) => (d.year_mean !== null && d.year_mean > cutoff - 400 ? 6.2 : 4.6))
      .attr('fill', (d) => d.color)
      .attr('fill-opacity', (d) => (d.uncertain_placement ? 0.52 : 0.88))
      .attr('stroke', (d) => (d.uncertain_placement ? '#0f172a' : '#ffffff'))
      .attr('stroke-width', (d) => (d.uncertain_placement ? 1.1 : 1.0))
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

  drawBaseMap();
  updateMap();

  return {
    filterByBucket(bucketKey: string | null, sampleCode?: string) {
      stopPlay();
      selectedBucket = bucketKey && bucketCounts.has(bucketKey) ? bucketKey : null;
      sliderEl.value = sliderEl.max;
      renderLegend();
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
      const clamped = Math.max(Number(sliderEl.min), Math.min(Number(sliderEl.max), cutoffYear));
      sliderEl.value = String(clamped);
      renderLegend();
      updateMap();
      renderGeoTable();
    },
  };
}
