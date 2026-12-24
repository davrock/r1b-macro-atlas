import * as d3 from 'd3';
import type { AtlasData, PhyloNode } from '../types';
import { fmtYear } from './ltt';

type ColorMode = 'branch' | 'era' | 'bottleneck';

function eraColor(tmrca: number | null): string {
  if (tmrca === null) return '#94a3b8';
  if (tmrca <= -5000) return '#7c2d12'; // Paleolithic / Mesolithic
  if (tmrca <= -3000) return '#9333ea'; // Copper Age / Steppe
  if (tmrca <= -2000) return '#d97706'; // Bell Beaker / Early Bronze
  if (tmrca <= -1000) return '#ca8a04'; // Mid/Late Bronze
  if (tmrca <= 0) return '#16a34a';     // Iron Age
  if (tmrca <= 600) return '#2563eb';   // Roman / Migration
  return '#475569';                      // Medieval / Modern
}

function bottleneckColor(yrs: number | null): string {
  if (yrs === null) return '#cbd5e1';
  if (yrs >= 4000) return '#991b1b';
  if (yrs >= 2000) return '#dc2626';
  if (yrs >= 1000) return '#ea580c';
  if (yrs >= 500) return '#f59e0b';
  if (yrs >= 200) return '#3b82f6';
  return '#94a3b8';
}

interface HierarchyDatum extends PhyloNode {
  own_weight: number;
}

export function initPhyloExplorerModule(
  data: AtlasData,
  showTip: (ev: MouseEvent, html: string) => void,
  hideTip: () => void,
  onCompare?: (clade: string) => void,
) {
  const nodes = data.phylogeny.nodes;
  const nodeMap = new Map<string, PhyloNode>(nodes.map((n) => [n.clade, n]));
  const lookupSet = new Set(data.lookup.clades.map((c) => c.clade));

  const directChildrenSum = new Map<string, number>();
  const loadedChildrenCount = new Map<string, number>();
  for (const n of nodes) {
    if (n.parent && nodeMap.has(n.parent)) {
      directChildrenSum.set(n.parent, (directChildrenSum.get(n.parent) || 0) + n.testers);
      loadedChildrenCount.set(n.parent, (loadedChildrenCount.get(n.parent) || 0) + 1);
    }
  }

  const hData: HierarchyDatum[] = nodes.map((n) => {
    const childSum = directChildrenSum.get(n.clade) || 0;
    const loadedCh = loadedChildrenCount.get(n.clade) || 0;
    const own = loadedCh === 0 ? Math.max(1, n.testers) : Math.max(0, n.testers - childSum);
    return { ...n, own_weight: own };
  });

  const root = d3
    .stratify<HierarchyDatum>()
    .id((d) => d.clade)
    .parentId((d) => d.parent)(hData)
    .sum((d) => d.own_weight)
    .sort((a, b) => (b.value || 0) - (a.value || 0));

  const partitionRoot = d3.partition<HierarchyDatum>().size([2 * Math.PI, root.height + 1])(root);
  const allPartNodes = partitionRoot.descendants();
  const partByClade = new Map(allPartNodes.map((p) => [p.data.clade, p]));

  let focusNode = partByClade.get('R-L23') || partitionRoot;
  let colorMode: ColorMode = 'branch';

  const btnBranch = document.getElementById('phylo-color-branch') as HTMLButtonElement | null;
  const btnEra = document.getElementById('phylo-color-era') as HTMLButtonElement | null;
  const btnBot = document.getElementById('phylo-color-bottleneck') as HTMLButtonElement | null;
  const breadcrumbEl = document.getElementById('phylo-breadcrumb')!;
  const legendEl = document.getElementById('phylo-legend')!;
  const detailEl = document.getElementById('phylo-detail')!;
  const quickZoomEl = document.getElementById('phylo-quick-zoom');

  if (quickZoomEl) {
    const targets = ['R-M343', 'R-M269', 'R-Z2103', 'R-L151', 'R-U106', 'R-P312', 'R-L21', 'R-DF13', 'R-DF27', 'R-U152', 'R-DF19', 'R-S1194', 'R-V88'];
    quickZoomEl.innerHTML = `<span class="muted" style="font-size:0.75rem;">Quick zoom:</span> ` + targets
      .filter((t) => partByClade.has(t))
      .map((t) => `<button type="button" class="example-chip" data-zoom="${t}">${t}</button>`)
      .join('');
    quickZoomEl.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((b) => {
      b.addEventListener('click', () => zoomToClade(b.dataset.zoom!));
    });
  }

  function getFill(n: PhyloNode): string {
    if (colorMode === 'era') return eraColor(n.tmrca_mean);
    if (colorMode === 'bottleneck') return bottleneckColor(n.bottleneck_yrs);
    return n.color;
  }

  function renderLegend() {
    if (colorMode === 'era') {
      legendEl.innerHTML = [
        ['#7c2d12', 'Paleolithic (≤5000 BCE)'],
        ['#9333ea', 'Copper Age (5000–3000 BCE)'],
        ['#d97706', 'Bell Beaker / EBA (3000–2000 BCE)'],
        ['#ca8a04', 'Mid/Late Bronze (2000–1000 BCE)'],
        ['#16a34a', 'Iron Age (1000–1 BCE)'],
        ['#2563eb', 'Roman / Migration (1–600 CE)'],
        ['#475569', 'Medieval+ (>600 CE)'],
      ]
        .map(([c, l]) => `<span class="legend-item"><span class="legend-dot" style="background:${c}"></span>${l}</span>`)
        .join('');
    } else if (colorMode === 'bottleneck') {
      legendEl.innerHTML = [
        ['#991b1b', '≥4,000 yr unbroken block'],
        ['#dc2626', '2,000–3,999 yr'],
        ['#ea580c', '1,000–1,999 yr'],
        ['#f59e0b', '500–999 yr'],
        ['#3b82f6', '200–499 yr'],
        ['#94a3b8', '<200 yr'],
      ]
        .map(([c, l]) => `<span class="legend-item"><span class="legend-dot" style="background:${c}"></span>${l}</span>`)
        .join('');
    } else {
      legendEl.innerHTML = data.ancient.buckets
        .slice(0, 9)
        .map((b) => `<span class="legend-item"><span class="legend-dot" style="background:${b.color}"></span>${b.key}</span>`)
        .join('');
    }
  }

  function renderDetail(n: PhyloNode) {
    const share = ((n.testers / Math.max(1, data.meta.global_r1b_testers)) * 100).toFixed(2);
    const botLabel =
      n.bottleneck_yrs !== null
        ? `${n.bottleneck_yrs.toLocaleString()} years (${fmtYear(n.formed_mean)} &rarr; ${fmtYear(n.tmrca_mean)})`
        : '—';
    const rateNote =
      n.bottleneck_yrs && n.variants_count > 0
        ? ` (~${Math.round(n.bottleneck_yrs / n.variants_count)} yrs/SNP)`
        : '';

    detailEl.innerHTML = `
      <div class="card-head-row" style="margin-bottom:0.4rem;">
        <h3><code>${n.clade}</code></h3>
        <span class="badge-neutral">${n.testers.toLocaleString()} R1b testers (${share}%)</span>
      </div>
      <div class="detail-kv">
        <span>Parent Branch</span><span>${n.parent ? `<code>${n.parent}</code>` : 'Root (R-M343)'}</span>
        <span>Formed &rarr; TMRCA</span><span><strong>${fmtYear(n.formed_mean)}</strong> &rarr; <strong>${fmtYear(n.tmrca_mean)}</strong></span>
        <span>Bottleneck Span</span><span><strong>${botLabel}</strong></span>
        <span>Defining SNPs</span><span><strong>${n.variants_count}</strong> mutations${rateNote}</span>
        <span>Direct Children</span><span><strong>${n.child_count}</strong>${n.expanded && n.child_count >= 5 ? ' <span class="badge-accent">Major Starburst</span>' : ''} ${n.expanded ? '' : '<span class="muted">(macro leaf)</span>'}</span>
        <span>Tree Depth</span><span>Level ${n.depth} below R-M343</span>
      </div>
      <div style="margin-top:0.65rem;display:flex;gap:0.5rem;flex-wrap:wrap;">
        ${n.parent ? `<button type="button" id="phylo-zoom-parent" class="btn-secondary">&uarr; Zoom Out to ${n.parent}</button>` : ''}
        ${n.clade !== 'R-M343' ? '<button type="button" id="phylo-zoom-root" class="btn-ghost">Reset to R-M343</button>' : ''}
        ${lookupSet.has(n.clade) ? `<a class="btn-secondary" href="./clade/${encodeURIComponent(n.clade)}/">Clade page</a>` : ''}
        ${onCompare ? '<button type="button" id="phylo-compare-btn" class="btn-ghost">Compare MRCA</button>' : ''}
        ${n.clade === 'R-S1194' ? '<a class="btn-primary" href="https://davrock.github.io/r-s1194-atlas/" target="_blank" rel="noopener">Open Deep R-S1194 Atlas &nearr;</a>' : ''}
        <a class="btn-ghost" href="${n.discover_url}" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
      </div>
    `;

    document.getElementById('phylo-zoom-parent')?.addEventListener('click', () => {
      if (n.parent) zoomToClade(n.parent);
    });
    document.getElementById('phylo-zoom-root')?.addEventListener('click', () => zoomToClade('R-M343'));
    document.getElementById('phylo-compare-btn')?.addEventListener('click', () => onCompare?.(n.clade));
  }

  function renderBreadcrumb() {
    const chain = focusNode.ancestors().reverse();
    breadcrumbEl.innerHTML = chain
      .map((p, i) => {
        const isLast = i === chain.length - 1;
        return isLast
          ? `<strong><code>${p.data.clade}</code></strong> <span class="muted">(${p.data.testers.toLocaleString()} testers)</span>`
          : `<button type="button" class="crumb-btn" data-clade="${p.data.clade}">${p.data.clade}</button> <span class="muted">&rsaquo;</span> `;
      })
      .join('');
    breadcrumbEl.querySelectorAll<HTMLButtonElement>('.crumb-btn').forEach((b) => {
      b.addEventListener('click', () => {
        if (b.dataset.clade) zoomToClade(b.dataset.clade);
      });
    });
  }

  function renderSunburst() {
    const container = document.getElementById('phylo-sunburst')!;
    container.innerHTML = '';
    const size = Math.min(Math.max(container.clientWidth || 500, 280), 540);
    const radius = size / 2;
    const maxVisibleRings = 7;
    const innerR = radius * 0.19;
    const ringW = (radius - innerR - 8) / maxVisibleRings;

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `${-radius} ${-radius} ${size} ${size}`)
      .style('width', '100%')
      .style('max-width', `${size}px`)
      .style('height', 'auto')
      .style('display', 'block')
      .style('margin', '0 auto');

    const x0F = focusNode.x0;
    const x1F = focusNode.x1;
    const y0F = focusNode.y0;
    const spanX = Math.max(1e-6, x1F - x0F);

    const visible = focusNode.descendants().filter((d) => {
      if (d === focusNode) return false;
      const relDepth = d.depth - focusNode.depth;
      return relDepth >= 1 && relDepth <= maxVisibleRings && d.x1 > d.x0;
    });

    const arc = d3
      .arc<d3.HierarchyRectangularNode<HierarchyDatum>>()
      .startAngle((d) => Math.max(0, Math.min(2 * Math.PI, ((d.x0 - x0F) / spanX) * 2 * Math.PI)))
      .endAngle((d) => Math.max(0, Math.min(2 * Math.PI, ((d.x1 - x0F) / spanX) * 2 * Math.PI)))
      .padAngle((d) => Math.min((((d.x1 - d.x0) / spanX) * 2 * Math.PI) / 2, 0.004))
      .padRadius(innerR)
      .innerRadius((d) => innerR + (d.y0 - y0F - 1) * ringW)
      .outerRadius((d) => Math.max(innerR, innerR + (d.y1 - y0F - 1) * ringW - 1.5));

    svg
      .append('g')
      .selectAll('path')
      .data(visible)
      .join('path')
      .attr('d', arc)
      .attr('fill', (d) => getFill(d.data))
      .attr('fill-opacity', (d) => {
        const rel = d.depth - focusNode.depth;
        return Math.max(0.55, 0.96 - (rel - 1) * 0.07);
      })
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 0.8)
      .style('cursor', 'pointer')
      .on('click', (_, d) => {
        if ((loadedChildrenCount.get(d.data.clade) || 0) > 0) {
          zoomToClade(d.data.clade);
        } else {
          renderDetail(d.data);
        }
      })
      .on('mousemove', (ev, d) => {
        const n = d.data;
        showTip(
          ev,
          `<strong><code>${n.clade}</code></strong> (${n.testers.toLocaleString()} testers)<br/>Formed: <b>${fmtYear(n.formed_mean)}</b> &rarr; TMRCA: <b>${fmtYear(n.tmrca_mean)}</b><br/>Bottleneck: <b>${n.bottleneck_yrs !== null ? `${n.bottleneck_yrs.toLocaleString()} yrs` : '—'}</b> &bull; ${n.variants_count} SNPs &bull; ${n.child_count} children`,
        );
      })
      .on('mouseleave', hideTip);

    const labeled = visible.filter((d) => {
      const ang = ((d.x1 - d.x0) / spanX) * 2 * Math.PI;
      const rel = d.depth - focusNode.depth;
      return ang > (rel <= 2 ? 0.16 : 0.24);
    });

    svg
      .append('g')
      .style('pointer-events', 'none')
      .selectAll('text')
      .data(labeled)
      .join('text')
      .attr('transform', (d) => {
        const a0 = ((d.x0 - x0F) / spanX) * 2 * Math.PI;
        const a1 = ((d.x1 - x0F) / spanX) * 2 * Math.PI;
        const midAngle = ((a0 + a1) / 2) * (180 / Math.PI) - 90;
        const r = innerR + (d.y0 - y0F - 0.5) * ringW;
        const flip = midAngle > 90 && midAngle < 270 ? 180 : 0;
        return `rotate(${midAngle}) translate(${r},0) rotate(${flip})`;
      })
      .attr('dy', '0.32em')
      .attr('text-anchor', 'middle')
      .attr('font-size', 8.5)
      .attr('font-weight', 700)
      .attr('fill', '#ffffff')
      .text((d) => d.data.clade.replace(/^R-/, ''));

    // Center hub (click to zoom out)
    const hub = svg
      .append('g')
      .style('cursor', focusNode.parent ? 'pointer' : 'default')
      .on('click', () => {
        if (focusNode.parent) zoomToClade(focusNode.parent.data.clade);
      });

    hub.append('circle').attr('r', innerR - 3).attr('fill', '#ffffff').attr('stroke', '#cbd5e1').attr('stroke-width', 1.5);
    hub
      .append('text')
      .attr('y', -6)
      .attr('text-anchor', 'middle')
      .attr('font-size', 11)
      .attr('font-weight', 800)
      .attr('fill', '#0f172a')
      .text(focusNode.data.clade);
    hub
      .append('text')
      .attr('y', 10)
      .attr('text-anchor', 'middle')
      .attr('font-size', 9.5)
      .attr('fill', '#475569')
      .text(`${focusNode.data.testers.toLocaleString()} kits`);
    if (focusNode.parent) {
      hub
        .append('text')
        .attr('y', 23)
        .attr('text-anchor', 'middle')
        .attr('font-size', 8.5)
        .attr('fill', '#1d4ed8')
        .text('↑ zoom out');
    }
  }

  function renderScatter() {
    const container = document.getElementById('phylo-scatter')!;
    container.innerHTML = '';
    const W = Math.max(container.clientWidth || 460, 280);
    const H = 310;
    const m = { top: 20, right: 24, bottom: 42, left: 56 };

    const pts = nodes.filter((n) => n.bottleneck_yrs !== null && n.testers >= 5 && n.parent !== null);

    const svg = d3
      .select(container)
      .append('svg')
      .attr('viewBox', `0 0 ${W} ${H}`)
      .style('width', '100%')
      .style('height', 'auto');

    const x = d3.scaleLinear().domain([0, Math.max(8500, d3.max(pts, (d) => d.bottleneck_yrs || 0) || 4000)]).nice().range([m.left, W - m.right]);
    const y = d3.scaleLog().domain([5, Math.max(350000, d3.max(pts, (d) => d.testers) || 300000)]).range([H - m.bottom, m.top]);

    svg
      .append('g')
      .attr('stroke', '#e2e8f0')
      .attr('stroke-dasharray', '2,3')
      .selectAll('line')
      .data([10, 100, 1000, 10000, 100000])
      .join('line')
      .attr('x1', m.left)
      .attr('x2', W - m.right)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d));

    svg
      .append('g')
      .selectAll('circle')
      .data(pts)
      .join('circle')
      .attr('cx', (d) => x(d.bottleneck_yrs!))
      .attr('cy', (d) => y(d.testers))
      .attr('r', (d) => Math.max(3.2, Math.min(9, 2 + Math.log10(d.testers + 1) * 1.1)))
      .attr('fill', (d) => getFill(d))
      .attr('fill-opacity', 0.78)
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 0.7)
      .style('cursor', 'pointer')
      .on('click', (_, d) => {
        if ((loadedChildrenCount.get(d.clade) || 0) > 0) zoomToClade(d.clade);
        else renderDetail(d);
      })
      .on('mousemove', (ev, d) => {
        showTip(
          ev,
          `<strong><code>${d.clade}</code></strong><br/>Bottleneck: <b>${d.bottleneck_yrs!.toLocaleString()} yrs</b> (${fmtYear(d.formed_mean)} &rarr; ${fmtYear(d.tmrca_mean)})<br/>Global testers: <b>${d.testers.toLocaleString()}</b> &bull; ${d.child_count} children`,
        );
      })
      .on('mouseleave', hideTip);

    // Annotate distinct high-bottleneck outliers cleanly without label pileups near x=0
    svg
      .append('g')
      .style('pointer-events', 'none')
      .selectAll('text')
      .data(pts.filter((p) => p.clade === 'R-M269' || (p.bottleneck_yrs! >= 2200 && p.testers >= 500)))
      .join('text')
      .attr('x', (d) => (d.bottleneck_yrs! > 7000 ? x(d.bottleneck_yrs!) - 8 : x(d.bottleneck_yrs!) + 7))
      .attr('y', (d) => y(d.testers) + 3)
      .attr('text-anchor', (d) => (d.bottleneck_yrs! > 7000 ? 'end' : 'start'))
      .attr('font-size', 9.5)
      .attr('font-weight', 700)
      .attr('fill', '#0f172a')
      .text((d) => d.clade);

    svg
      .append('g')
      .attr('transform', `translate(0,${H - m.bottom})`)
      .call(d3.axisBottom(x).ticks(6))
      .selectAll('text')
      .attr('font-size', 10)
      .attr('fill', '#475569');

    svg
      .append('g')
      .attr('transform', `translate(${m.left},0)`)
      .call(d3.axisLeft(y).tickValues([10, 100, 1000, 10000, 100000]).tickFormat((d) => Number(d).toLocaleString()))
      .selectAll('text')
      .attr('font-size', 10)
      .attr('fill', '#475569');

    svg
      .append('text')
      .attr('x', (m.left + W - m.right) / 2)
      .attr('y', H - 6)
      .attr('text-anchor', 'middle')
      .attr('font-size', 10.5)
      .attr('font-weight', 600)
      .attr('fill', '#475569')
      .text('Unbroken Bottleneck Duration (Formed → TMRCA, years)');

    svg
      .append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -(m.top + H - m.bottom) / 2)
      .attr('y', 14)
      .attr('text-anchor', 'middle')
      .attr('font-size', 10.5)
      .attr('font-weight', 600)
      .attr('fill', '#475569')
      .text('Global R1b Testers (log)');
  }

  function renderTables() {
    const sbBody = document.querySelector('#phylo-starburst-table tbody')!;
    sbBody.innerHTML = data.phylogeny.starbursts
      .map(
        (s) => `
        <tr class="clickable" data-clade="${s.clade}">
          <td><span class="clade-tag"><span class="legend-dot" style="background:${s.color}"></span>${s.clade}</span></td>
          <td><strong>${s.child_count}</strong> branches</td>
          <td>${fmtYear(s.tmrca_mean)}</td>
          <td>${s.testers.toLocaleString()}</td>
        </tr>`,
      )
      .join('');

    const bnBody = document.querySelector('#phylo-bottleneck-table tbody')!;
    bnBody.innerHTML = data.phylogeny.bottlenecks
      .map(
        (b) => `
        <tr class="clickable" data-clade="${b.clade}">
          <td><span class="clade-tag"><span class="legend-dot" style="background:${b.color}"></span>${b.clade}</span></td>
          <td><strong>${b.bottleneck_yrs!.toLocaleString()} yrs</strong></td>
          <td>${fmtYear(b.formed_mean)} &rarr; ${fmtYear(b.tmrca_mean)}</td>
          <td>${b.testers.toLocaleString()}</td>
        </tr>`,
      )
      .join('');

    [sbBody, bnBody].forEach((tb) => {
      tb.querySelectorAll<HTMLTableRowElement>('tr[data-clade]').forEach((tr) => {
        tr.addEventListener('click', () => zoomToClade(tr.dataset.clade!));
      });
    });
  }

  function zoomToClade(cladeKey: string) {
    const target = partByClade.get(cladeKey);
    if (!target) return;
    if ((loadedChildrenCount.get(cladeKey) || 0) > 0) {
      focusNode = target;
      renderBreadcrumb();
      renderSunburst();
    } else if (target.parent) {
      focusNode = target.parent;
      renderBreadcrumb();
      renderSunburst();
    }
    renderDetail(target.data);
  }

  function setColorMode(mode: ColorMode) {
    colorMode = mode;
    btnBranch?.classList.toggle('active', mode === 'branch');
    btnEra?.classList.toggle('active', mode === 'era');
    btnBot?.classList.toggle('active', mode === 'bottleneck');
    renderLegend();
    renderSunburst();
    renderScatter();
  }

  btnBranch?.addEventListener('click', () => setColorMode('branch'));
  btnEra?.addEventListener('click', () => setColorMode('era'));
  btnBot?.addEventListener('click', () => setColorMode('bottleneck'));

  renderLegend();
  renderBreadcrumb();
  renderDetail(focusNode.data);
  renderSunburst();
  renderScatter();
  renderTables();

  return {
    zoomToClade,
    rerender: () => {
      renderSunburst();
      renderScatter();
    },
  };
}
