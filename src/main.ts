import type { AncientSample, AtlasData, LookupClade, MajorClade } from './types';
import { fmtYear, initLttModule } from './charts/ltt';
import { initPhyloExplorerModule } from './charts/phyloExplorer';
import { initAncientMapModule } from './charts/ancientMap';
import { initGeoExplorerModule } from './charts/geoExplorer';
import { initCladeCompareModule } from './charts/cladeCompare';
import {
  mountCiteButton,
  readUrlState,
  syncUrlState,
  wireKeyboardShortcuts,
  wireShareButton,
} from './utils/atlasTools';
import { initThemeToggle, resolveSnpAlias, yfullUrl } from './utils/editorialAtlas';

function createTooltip() {
  const tip = document.getElementById('tooltip')!;
  function showTip(ev: MouseEvent, html: string) {
    tip.innerHTML = html;
    tip.hidden = false;
    const pad = 14;
    const rect = tip.getBoundingClientRect();
    let x = ev.clientX + pad;
    let y = ev.clientY + pad;
    if (x + rect.width > window.innerWidth - 10) x = ev.clientX - rect.width - pad;
    if (y + rect.height > window.innerHeight - 10) y = ev.clientY - rect.height - pad;
    tip.style.left = `${Math.max(8, x)}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }
  function showTipAtEl(el: HTMLElement, html: string) {
    tip.innerHTML = html;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    const x = Math.min(Math.max(8, r.left), window.innerWidth - tr.width - 10);
    const y = r.bottom + 8 + tr.height < window.innerHeight ? r.bottom + 8 : Math.max(8, r.top - tr.height - 8);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }
  function hideTip() {
    tip.hidden = true;
  }
  return { showTip, showTipAtEl, hideTip };
}

function toRootFirst(ancestors: string[]): string[] {
  if (ancestors.length > 1 && ancestors[ancestors.length - 1] === 'R-M343') {
    return [...ancestors].reverse();
  }
  return [...ancestors];
}

function hydrateSummary(data: AtlasData) {
  const { meta } = data;
  const set = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  const knownPct = Math.round((meta.global_known_origin_testers / Math.max(1, meta.global_r1b_testers)) * 100);
  const blankOrigin = meta.global_r1b_testers - meta.global_known_origin_testers;
  const mcMap = new Map(data.major_clades.map((c) => [c.clade, c]));
  const m269 = mcMap.get('R-M269');
  const l21 = mcMap.get('R-L21');
  const u106 = mcMap.get('R-U106');

  set('hdr-global-testers', meta.global_r1b_testers.toLocaleString());
  set('hdr-tree-ver', `v${meta.discover_tree_version}`);
  set('ov-total', meta.global_r1b_testers.toLocaleString());

  set('kpi-global', meta.global_r1b_testers.toLocaleString());
  set(
    'kpi-global-sub',
    `${meta.global_known_origin_testers.toLocaleString()} (${knownPct}%) listed a country · ${blankOrigin.toLocaleString()} blank`,
  );
  set('kpi-clades', String(meta.discover_clades_loaded));
  set(
    'kpi-clades-sub',
    `${meta.discover_clades_expanded} backbone nodes expanded (≥${meta.expand_policy.default_min_testers.toLocaleString()} kits)`,
  );
  set('kpi-bottleneck', m269?.bottleneck_yrs ? `${m269.bottleneck_yrs.toLocaleString()} yrs` : '8,191 yrs');
  set(
    'kpi-bottleneck-sub',
    `R-M269 (${fmtYear(m269?.formed_mean ?? -12646)} → ${fmtYear(m269?.tmrca_mean ?? -4455)})`,
  );
  set('kpi-ancient', meta.ancient_total.toLocaleString());
  set('kpi-ancient-sub', `${meta.ancient_geocoded.toLocaleString()} mapped across Eurasia & Africa`);
  if (l21 && u106) {
    set('kpi-top', `L21 (${l21.share_of_r1b_pct.toFixed(0)}%)`);
    set('kpi-top-sub', `${l21.global_testers.toLocaleString()} kits · U106 next at ${u106.share_of_r1b_pct.toFixed(0)}%`);
  }

  set('ftr-ver', `v${meta.discover_tree_version}`);
  set('ftr-date', meta.generated_at_utc.slice(0, 10));
}

function hydrateKpiTips(
  showTip: (ev: MouseEvent, html: string) => void,
  showTipAtEl: (el: HTMLElement, html: string) => void,
  hideTip: () => void,
) {
  document.querySelectorAll<HTMLElement>('.kpi-card.has-tip').forEach((card) => {
    const text = card.dataset.tip;
    if (!text) return;
    card.addEventListener('mousemove', (ev) => showTip(ev, text));
    card.addEventListener('mouseleave', hideTip);
    card.addEventListener('focus', () => showTipAtEl(card, text));
    card.addEventListener('blur', hideTip);
  });
}

function findNearestAncient(ancestors: string[], data: AtlasData): { sharedSnp: string; samples: AncientSample[] } {
  const allAnc = [...data.ancient.geocoded, ...data.ancient.pending_coords];
  const ancSet = new Set(ancestors);
  let bestDepth = -1;
  let bestSnp = 'R-M343';
  const scored: { sample: AncientSample; shared: string; depth: number }[] = [];

  for (const s of allAnc) {
    const chain = toRootFirst(s.ancestors);
    let deepestIdx = -1;
    let deepestSnp = 'R-M343';
    for (let i = 0; i < chain.length; i++) {
      if (ancSet.has(chain[i])) {
        deepestIdx = i;
        deepestSnp = chain[i];
      }
    }
    if (deepestIdx >= 0) {
      scored.push({ sample: s, shared: deepestSnp, depth: deepestIdx });
      if (deepestIdx > bestDepth) {
        bestDepth = deepestIdx;
        bestSnp = deepestSnp;
      }
    }
  }

  const topSamples = scored
    .filter((x) => x.depth === bestDepth)
    .map((x) => x.sample)
    .sort((a, b) => (a.year_mean ?? 9999) - (b.year_mean ?? 9999))
    .slice(0, 4);

  return { sharedSnp: bestSnp, samples: topSamples };
}

function hydrateLookup(
  data: AtlasData,
  actions: {
    jumpPhyloClade: (cladeKey: string) => void;
    jumpGeoClade: (cladeKey: string) => void;
    jumpAncientClade: (bucketKey: string | null, sampleCode?: string) => void;
  },
) {
  const input = document.getElementById('atlas-lookup-input') as HTMLInputElement | null;
  const resultsEl = document.getElementById('atlas-lookup-results');
  if (!input || !resultsEl) return;

  const cladeMap = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));
  let currentMatches: LookupClade[] = [];
  let activeIdx = 0;
  let lastAliasNote: string | null = null;

  function findDeepestFeatured(ancestors: string[]): MajorClade {
    const chain = toRootFirst(ancestors);
    for (let i = chain.length - 1; i >= 0; i--) {
      const f = cladeMap.get(chain[i]);
      if (f) return f;
    }
    return cladeMap.get('R-M343')!;
  }

  function renderSelected() {
    if (currentMatches.length === 0) {
      resultsEl!.innerHTML =
        '<p class="muted" style="margin:0;">No matching Macro R1b SNP found. Try a major clade like <code>R-L21</code>, <code>R-U106</code>, <code>R-DF27</code>, <code>R-U152</code>, <code>R-Z2103</code>, <code>R-S1194</code>, or <code>R-V88</code>.</p>';
      return;
    }

    const picksHtml =
      currentMatches.length > 1
        ? `<div class="lookup-picks">${currentMatches
            .map(
              (c, i) =>
                `<button type="button" class="lookup-pick-btn ${i === activeIdx ? 'active' : ''}" data-pick="${i}">${c.clade} (${c.testers.toLocaleString()})</button>`,
            )
            .join('')}</div>`
        : '';

    const c = currentMatches[activeIdx];
    const orderedPath = toRootFirst(c.ancestors);
    const featured = findDeepestFeatured(orderedPath);
    const nearest = findNearestAncient(orderedPath, data);
    const ancList = nearest.samples
      .map((s) => `<strong>${s.name}</strong> (${fmtYear(s.year_mean)}, ${s.country || 'coords pending'})`)
      .join(' · ');

    const aliasBadge = lastAliasNote
      ? `<span class="badge-neutral" style="margin-left:0.35rem;">Alias: ${lastAliasNote}</span>`
      : '';
    const cardHtml = `
      <div class="lookup-card">
        <div class="card-head-row" style="margin:0;">
          <div>
            <strong>Lineage Path · <code>${c.clade}</code></strong>${aliasBadge}
            <span class="muted">Formed ${fmtYear(c.formed_mean)} &rarr; TMRCA ${fmtYear(c.tmrca_mean)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:0.45rem;">
            <span class="badge-neutral">${c.testers.toLocaleString()} R1b testers (${((c.testers / data.meta.global_r1b_testers) * 100).toFixed(2)}% of R1b)</span>
            <button type="button" class="btn-subtle" id="lookup-close-btn" style="padding:0.15rem 0.5rem;">&times;</button>
          </div>
        </div>
        <div class="lookup-path"><strong>Paternal Journey:</strong> A-PR2921 &rsaquo; ${orderedPath.join(' &rsaquo; ')}</div>
        <div class="small-note" style="margin:0;">
          <strong>Closest Ancient DNA Cousins</strong> (sharing <code>${nearest.sharedSnp}</code>): ${ancList || '—'}
        </div>
        <div class="lookup-actions">
          <button type="button" class="btn-primary" data-act="phylo" data-val="${c.clade}">Zoom on Branch Wheel &rarr;</button>
          <button type="button" class="btn-secondary" data-act="geo" data-val="${featured.clade}">See ${featured.clade} Countries &rarr;</button>
          <button type="button" class="btn-secondary" data-act="ancient" data-val="${c.major_clade}" data-sample="${nearest.samples[0]?.code || ''}">Ancient DNA on Map &rarr;</button>
          ${featured.deep_atlas_url ? `<a class="btn-secondary" href="${featured.deep_atlas_url}" target="_blank" rel="noopener">Deep ${featured.clade} Atlas (Tier 3) &nearr;</a>` : ''}
          <a class="btn-subtle" href="${yfullUrl(c.clade)}" target="_blank" rel="noopener">YFull YTree &nearr;</a>
          <a class="btn-subtle" href="https://discover.familytreedna.com/y-dna/${c.clade}/story" target="_blank" rel="noopener">FTDNA Discover &nearr;</a>
          <a class="btn-subtle" href="https://davrock.github.io/ydna-world-atlas/?clade=R1b">World Y-DNA (Tier 1) &nearr;</a>
        </div>
      </div>
    `;

    resultsEl!.innerHTML = picksHtml + cardHtml;
    document.getElementById('lookup-close-btn')?.addEventListener('click', () => {
      resultsEl!.hidden = true;
      input!.value = '';
    });

    resultsEl!.querySelectorAll<HTMLButtonElement>('.lookup-pick-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeIdx = Number(btn.dataset.pick);
        renderSelected();
      });
    });

    resultsEl!.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        const val = btn.dataset.val || '';
        if (act === 'phylo') actions.jumpPhyloClade(val);
        else if (act === 'geo') actions.jumpGeoClade(val);
        else if (act === 'ancient') actions.jumpAncientClade(val, btn.dataset.sample || undefined);
      });
    });
  }

  function runSearch(rawQ: string) {
    const q = rawQ.trim();
    if (!q) {
      resultsEl!.hidden = true;
      currentMatches = [];
      lastAliasNote = null;
      return;
    }
    const resolved = resolveSnpAlias(q);
    lastAliasNote = resolved.aliasUsed && resolved.canonical ? `${resolved.aliasUsed} → ${resolved.canonical}` : null;
    const ql = (resolved.canonical || q).toLowerCase();
    const normClade = ql.startsWith('r-') ? ql : `r-${ql}`;
    const matches: LookupClade[] = [];

    for (const c of data.lookup.clades) {
      if (c.clade.toLowerCase() === ql || c.clade.toLowerCase() === normClade) {
        matches.push(c);
      }
    }
    for (const c of data.lookup.clades) {
      if (matches.length >= 12) break;
      if (matches.includes(c)) continue;
      if (c.clade.toLowerCase().includes(ql) || c.clade.toLowerCase().includes(normClade)) {
        matches.push(c);
      }
    }
    currentMatches = matches;
    activeIdx = 0;
    resultsEl!.hidden = false;
    renderSelected();
  }

  input.addEventListener('input', () => runSearch(input.value));
  document.querySelectorAll<HTMLButtonElement>('.example-chip[data-try]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.try || '';
      input.value = val;
      runSearch(val);
    });
  });
}

function hydrateOverview(
  data: AtlasData,
  jumpGeoClade: (cladeKey: string) => void,
  activateTab: (idx: number) => void,
) {
  const mcMap = new Map(data.major_clades.map((c) => [c.clade, c]));
  const total = data.meta.global_r1b_testers;
  const barEl = document.getElementById('overview-root-bar');

  const segDefs = [
    { key: 'R-L21', label: 'R-L21', color: '#16A34A' },
    { key: 'R-U106', label: 'R-U106', color: '#2563EB' },
    { key: 'R-DF27', label: 'R-DF27', color: '#DC2626' },
    { key: 'R-U152', label: 'R-U152', color: '#D97706' },
    { key: 'R-Z2103', label: 'R-Z2103', color: '#7C3AED' },
  ];

  if (barEl) {
    let accounted = 0;
    const segs = segDefs
      .map((s) => {
        const n = mcMap.get(s.key)?.global_testers || 0;
        accounted += n;
        const pct = (n / Math.max(1, total)) * 100;
        return `<button type="button" class="root-seg" data-clade="${s.key}" style="width:${pct.toFixed(2)}%;background:${s.color};" title="${s.label}: ${n.toLocaleString()} testers (${pct.toFixed(1)}% of all R1b)"><span>${pct >= 7 ? s.label : ''}</span><span>${pct >= 11 ? `${pct.toFixed(0)}%` : ''}</span></button>`;
      })
      .join('');
    const otherN = Math.max(0, total - accounted);
    const otherPct = (otherN / Math.max(1, total)) * 100;
    const otherSeg = `<button type="button" class="root-seg" data-clade="R-M343" style="width:${otherPct.toFixed(2)}%;background:#475569;" title="Other R1b (DF19, S1194, L238, V88, M73, basal): ${otherN.toLocaleString()} testers (${otherPct.toFixed(1)}%)"><span>Other</span><span>${otherPct.toFixed(0)}%</span></button>`;
    barEl.innerHTML = segs + otherSeg;
    barEl.querySelectorAll<HTMLButtonElement>('[data-clade]').forEach((b) => {
      b.addEventListener('click', () => jumpGeoClade(b.dataset.clade!));
    });
  }

  const gridEl = document.getElementById('overview-branches');
  if (gridEl) {
    const cards = ['R-L21', 'R-U106', 'R-DF27', 'R-U152', 'R-Z2103', 'R-DF19', 'R-S1194', 'R-L238', 'R-V88', 'R-M73'];
    gridEl.innerHTML = cards
      .map((k) => mcMap.get(k))
      .filter((c): c is MajorClade => Boolean(c))
      .map((c) => {
        const pct = (c.global_testers / Math.max(1, total)) * 100;
        return `
          <button type="button" class="branch-mini-card" data-clade="${c.clade}">
            <div class="branch-mini-top">
              <span><span class="legend-dot" style="background:${c.color};margin-right:0.3rem;"></span>${c.clade}</span>
              <span>${pct >= 1 ? `${pct.toFixed(1)}%` : `${pct.toFixed(2)}%`}</span>
            </div>
            <div class="branch-mini-nums">${c.global_testers.toLocaleString()} kits &middot; ${fmtYear(c.tmrca_mean)}</div>
            <div class="branch-mini-bar"><div class="branch-mini-fill" style="width:${Math.min(100, Math.max(3, pct * 2.5)).toFixed(1)}%;background:${c.color};"></div></div>
          </button>`;
      })
      .join('');
    gridEl.querySelectorAll<HTMLButtonElement>('[data-clade]').forEach((b) => {
      b.addEventListener('click', () => jumpGeoClade(b.dataset.clade!));
    });
  }

  document.querySelectorAll<HTMLButtonElement>('[data-jump-tab]').forEach((b) => {
    b.addEventListener('click', () => activateTab(Number(b.dataset.jumpTab)));
  });
}

function setupTabs(onTabActivate: (panelId: string) => void) {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[role="tabpanel"]'));

  function activate(idx: number) {
    tabs.forEach((tab, i) => {
      const selected = i === idx;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const pId = tab.dataset.panel!;
      const panel = panels.find((p) => p.id === pId);
      if (panel) panel.hidden = !selected;
    });
    const activePanelId = tabs[idx].dataset.panel!;
    onTabActivate(activePanelId);
  }

  tabs.forEach((tab, idx) => {
    tab.addEventListener('click', () => activate(idx));
    tab.addEventListener('keydown', (e) => {
      let next = idx;
      if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      else return;
      e.preventDefault();
      tabs[next].focus();
      activate(next);
    });
  });

  return { activate };
}

async function boot() {
  initThemeToggle();
  const res = await fetch('./data/r1b-macro-atlas.json');
  if (!res.ok) throw new Error(`Failed to load r1b-macro-atlas.json: ${res.status}`);
  const data = (await res.json()) as AtlasData;

  const { showTip, showTipAtEl, hideTip } = createTooltip();
  hydrateSummary(data);
  hydrateKpiTips(showTip, showTipAtEl, hideTip);

  // Glossary toggle
  const glossaryBtn = document.getElementById('glossary-toggle-btn');
  const glossaryClose = document.getElementById('glossary-close-btn');
  const glossaryPanel = document.getElementById('glossary-panel');
  glossaryBtn?.addEventListener('click', () => {
    if (glossaryPanel) glossaryPanel.hidden = !glossaryPanel.hidden;
  });
  glossaryClose?.addEventListener('click', () => {
    if (glossaryPanel) glossaryPanel.hidden = true;
  });

  let jumpAncientEraRef: (cutoffYear: number, bucketKey: string | null) => void = () => {};
  const ltt = initLttModule(data, showTip, hideTip, (cutoffYear, bucketKey) => {
    jumpAncientEraRef(cutoffYear, bucketKey);
  });
  const phylo = initPhyloExplorerModule(data, showTip, hideTip);
  const ancient = initAncientMapModule(data, showTip, hideTip);
  const geo = initGeoExplorerModule(data, showTip, hideTip);
  initCladeCompareModule(data);

  let activeTabName = 'ltt';
  let activeClade: string | null = null;
  const panelToTab: Record<string, string> = {
    'panel-ltt': 'ltt',
    'panel-phylo': 'phylo',
    'panel-ancient': 'ancient',
    'panel-geo': 'geo',
    'panel-compare': 'compare',
  };
  const tabToIdx: Record<string, number> = { ltt: 0, phylo: 1, ancient: 2, geo: 3, compare: 4 };

  const tabs = setupTabs((panelId) => {
    activeTabName = panelToTab[panelId] || 'ltt';
    syncUrlState(activeTabName, activeClade);
    if (panelId === 'panel-ltt') ltt.rerender();
    else if (panelId === 'panel-phylo') phylo.rerender();
    else if (panelId === 'panel-geo') geo.rerender();
  });

  jumpAncientEraRef = (cutoffYear: number, bucketKey: string | null) => {
    activeClade = bucketKey;
    tabs.activate(2);
    ancient.jumpToEra(cutoffYear, bucketKey);
    document.getElementById('panel-ancient')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const jumpPhyloClade = (cladeKey: string) => {
    activeClade = cladeKey;
    tabs.activate(1);
    phylo.zoomToClade(cladeKey);
    syncUrlState('phylo', cladeKey);
    document.getElementById('panel-phylo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const jumpGeoClade = (cladeKey: string) => {
    activeClade = cladeKey;
    tabs.activate(3);
    geo.selectClade(cladeKey);
    syncUrlState('geo', cladeKey);
    document.getElementById('panel-geo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const jumpAncientClade = (bucketKey: string | null, sampleCode?: string) => {
    activeClade = bucketKey;
    tabs.activate(2);
    ancient.filterByBucket(bucketKey, sampleCode);
    syncUrlState('ancient', bucketKey);
    document.getElementById('panel-ancient')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  hydrateOverview(data, jumpGeoClade, tabs.activate);
  hydrateLookup(data, { jumpPhyloClade, jumpGeoClade, jumpAncientClade });

  mountCiteButton(
    `Macro R1b Phylogeny, Diversification & Ancient DNA Atlas (R-M343). Aggregate visualization of FTDNA Discover v${data.meta.discover_tree_version} (snapshot ${data.meta.generated_at_utc.slice(0, 10)}) and published ancient genomes. https://davrock.github.io/r1b-macro-atlas/`,
  );
  wireShareButton('share-view-btn', () => ({ tab: activeTabName, clade: activeClade }));
  wireKeyboardShortcuts();

  const initialUrl = readUrlState();
  if (initialUrl.tab && initialUrl.tab in tabToIdx) {
    activeClade = initialUrl.clade;
    tabs.activate(tabToIdx[initialUrl.tab]);
    if (initialUrl.clade) {
      if (initialUrl.tab === 'phylo') phylo.zoomToClade(initialUrl.clade);
      else if (initialUrl.tab === 'geo') geo.selectClade(initialUrl.clade);
      else if (initialUrl.tab === 'ancient') ancient.filterByBucket(initialUrl.clade);
    }
  }

  let resizeTimer: number | null = null;
  window.addEventListener('resize', () => {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      ltt.rerender();
      phylo.rerender();
      geo.rerender();
    }, 180);
  });

  document.body.dataset.atlasReady = 'true';
}

boot().catch((err) => {
  console.error(err);
  const main = document.querySelector('main');
  if (main) {
    const card = document.createElement('div');
    card.className = 'card';
    const heading = document.createElement('h2');
    heading.textContent = 'Unable to load Macro R1b Atlas data';
    const message = document.createElement('p');
    message.className = 'muted';
    message.textContent = String(err);
    card.append(heading, message);
    main.replaceChildren(card);
  }
});
