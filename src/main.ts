import type { AtlasData, LookupClade, MajorClade } from './types';
import { fmtYear, initLttModule } from './charts/ltt';
import { initPhyloExplorerModule } from './charts/phyloExplorer';
import { initGeoExplorerModule } from './charts/geoExplorer';
import { initMrcaCalculator } from './utils/mrcaCompare';
import { downloadCsv, downloadJson, exportSvgWithCitation, mountResearchExportBar } from './utils/researchExport';
import {
  enableHistory,
  mountCiteButton,
  readUrlState,
  syncUrlState,
  wireKeyboardShortcuts,
  wireShareButton,
} from './utils/atlasTools';
import { initThemeToggle } from './utils/editorialAtlas';
import { findNearestBurials, orientRootFirst, type UrlState } from './utils/lineage';
import { initCladeSearch, mountSuiteNav, setSuiteClade, type CladeCardModel, type CladeSearch } from './utils/suite';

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

function createLookup(
  data: AtlasData,
  burialsReady: () => boolean,
  actions: {
    jumpPhyloClade: (cladeKey: string) => void;
    jumpGeoClade: (cladeKey: string) => void;
    jumpAncientClade: (bucketKey: string | null, sampleCode?: string) => void;
    jumpAncientSample: (sampleCode: string) => void;
    jumpGeoCountry: (topClade: string) => void;
    jumpCompare: (cladeKey: string) => void;
  },
): CladeSearch {
  const major = new Map<string, MajorClade>(data.major_clades.map((c) => [c.clade, c]));
  const paths = new Map(data.lookup.clades.map((c) => [c.clade, orientRootFirst(c.ancestors, c.clade)]));

  const countryStats = new Map<string, { topClade: string; topPrev: number; testers: number }>();
  for (const mc of data.major_clades) {
    for (const r of mc.countries) {
      if (r.count <= 0) continue;
      const prev = r.prevalence_pct ?? 0;
      const cur = countryStats.get(r.country);
      if (!cur) {
        countryStats.set(r.country, { topClade: mc.clade, topPrev: prev, testers: r.ftdna_denominator ?? r.count });
      } else {
        if (prev > cur.topPrev) {
          cur.topPrev = prev;
          cur.topClade = mc.clade;
        }
        if (r.ftdna_denominator && r.ftdna_denominator > cur.testers) cur.testers = r.ftdna_denominator;
      }
    }
  }
  const searchCountries = [...countryStats.entries()].map(([country, s]) => ({
    country,
    topClade: s.topClade,
    testers: s.testers,
  }));

  function featuredFor(path: string[]): MajorClade {
    for (let i = path.length - 1; i >= 0; i--) {
      const f = major.get(path[i]);
      if (f) return f;
    }
    return major.get('R-M343')!;
  }

  function model(c: LookupClade): CladeCardModel {
    const path = ['A-PR2921', ...orientRootFirst(c.ancestors, c.clade)];
    const featured = featuredFor(path);
    const nearest = burialsReady()
      ? findNearestBurials(path, [...data.ancient.geocoded, ...data.ancient.pending_coords], (k) => paths.get(k))
      : undefined;
    const rows = [...featured.countries]
      .filter((r) => r.count > 0 && r.prevalence_pct !== null)
      .sort((a, b) => (b.prevalence_pct ?? 0) - (a.prevalence_pct ?? 0))
      .slice(0, 5)
      .map((r) => ({ country: r.country, pct: r.prevalence_pct ?? 0, count: r.count }));
    return {
      clade: c.clade,
      title: c.clade,
      region: c.clade === featured.clade ? featured.region_tag : `Within ${featured.label}`,
      formed: c.formed_mean,
      tmrca: c.tmrca_mean,
      testers: c.testers,
      testersLabel: 'Men tested (FTDNA)',
      extraStat: { value: `${((c.testers / data.meta.global_r1b_testers) * 100).toFixed(2)}%`, label: 'Share of R1b' },
      path,
      nearest,
      countries: { of: featured.clade, rows },
      actions: [
        { label: 'Show on the family tree', run: () => actions.jumpPhyloClade(c.clade) },
        { label: `Compare countries (${featured.clade})`, run: () => actions.jumpGeoClade(featured.clade) },
        { label: 'Show burials on the map', run: () => actions.jumpAncientClade(c.major_clade, nearest?.samples[0]?.code) },
      ],
    };
  }

  return initCladeSearch({
    current: 'r1b',
    clades: data.lookup.clades,
    testersOf: (c) => c.testers,
    model,
    scope: 'It covers the larger R1b branches; other haplogroups and small branches are elsewhere.',
    examples: ['R-L21', 'R-U106', 'R-M222', 'R-DF27'],
    surprise: ['R-M222', 'R-L21', 'R-U106', 'R-DF27', 'R-U152', 'R-V88', 'R-Z2103', 'R-M73', 'R-DF19', 'R-L238', 'R-L513', 'R-DF21', 'R-S1194'],
    getBurials: () => [...data.ancient.geocoded, ...data.ancient.pending_coords],
    getCountries: () => searchCountries,
    onSelectBurial: (code) => actions.jumpAncientSample(code),
    onSelectCountry: (g) => actions.jumpGeoCountry(g.topClade || 'R-L21'),
    onCompare: (clade) => actions.jumpCompare(clade),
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

type AncientModule = Awaited<ReturnType<typeof import('./charts/ancientMap').initAncientMapModule>>;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return (await res.json()) as T;
}

async function boot() {
  initThemeToggle();
  mountSuiteNav('r1b');
  // The first chart needs only the core file. Thousands of burials load in parallel; the map chunk loads only when opened.
  const restPromise = fetchJson<Pick<AtlasData, 'ancient'>>('./data/r1b-macro-atlas.rest.json');
  restPromise.catch(() => {});
  const core = await fetchJson<Omit<AtlasData, 'ancient'>>('./data/r1b-macro-atlas.core.json');
  const data: AtlasData = { ...core, ancient: { geocoded: [], pending_coords: [], buckets: [] } };

  const { showTip, showTipAtEl, hideTip } = createTooltip();
  hydrateSummary(data);
  hydrateKpiTips(showTip, showTipAtEl, hideTip);

  const glossaryPanel = document.getElementById('glossary-panel');
  document.getElementById('glossary-toggle-btn')?.addEventListener('click', () => {
    if (glossaryPanel) glossaryPanel.hidden = !glossaryPanel.hidden;
  });
  document.getElementById('glossary-close-btn')?.addEventListener('click', () => {
    if (glossaryPanel) glossaryPanel.hidden = true;
  });

  let restDone = false;
  const ltt = initLttModule(data, showTip, hideTip, (cutoffYear, bucketKey) => {
    activeClade = bucketKey;
    tabs.activate(2);
    void loadAncientMap().then((m) => m?.jumpToEra(cutoffYear, bucketKey));
    scrollToPanel('panel-ancient');
  });
  const jumpCompare = (clade: string) => {
    tabs.activate(tabNames.indexOf('compare'));
    mrcaCtrl?.setPair(clade, '', true);
    scrollToPanel('panel-compare');
  };
  const phylo = initPhyloExplorerModule(data, showTip, hideTip, jumpCompare);
  const geo = initGeoExplorerModule(data, showTip, hideTip, jumpCompare);

  const phyloByClade = new Map(data.phylogeny.nodes.map((n) => [n.clade, n]));
  const majorByClade = new Map(data.major_clades.map((c) => [c.clade, c]));
  const featuredForPath = (path: string[]): MajorClade => {
    for (let i = path.length - 1; i >= 0; i--) {
      const f = majorByClade.get(path[i]);
      if (f) return f;
    }
    return majorByClade.get('R-M343')!;
  };

  const tabNames = ['ltt', 'phylo', 'ancient', 'geo', 'compare'];
  let activeTabName = 'ltt';
  let activeClade: string | null = null;
  let activeSample: string | null = null;

  const scrollToPanel = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const lookupPaths = new Map(data.lookup.clades.map((c) => [c.clade, orientRootFirst(c.ancestors, c.clade)]));
  const pathOf = (clade: string | null) => (clade ? (lookupPaths.get(clade) ?? []) : []);

  let mrcaCtrl: ReturnType<typeof initMrcaCalculator> | null = null;
  const tabs = setupTabs((panelId) => {
    activeTabName = panelId.replace('panel-', '');
    if (activeTabName !== 'ancient') activeSample = null;
    if (activeTabName === 'compare' && mrcaCtrl) {
      const pair = mrcaCtrl.getPair();
      syncUrlState('compare', null, pair);
    } else if (activeTabName === 'ancient' && activeSample) {
      syncUrlState('ancient', activeClade, { sample: activeSample });
    } else {
      syncUrlState(activeTabName, activeClade);
    }
    setSuiteClade(activeClade, pathOf(activeClade));
    if (panelId === 'panel-ltt') ltt.rerender();
    else if (panelId === 'panel-phylo') phylo.rerender();
    else if (panelId === 'panel-geo') geo.rerender();
    else if (panelId === 'panel-ancient') void loadAncientMap();
  });

  const showClade = (tab: string, clade: string | null, sampleCode?: string) => {
    if (tab === 'phylo' && clade) phylo.zoomToClade(clade);
    else if (tab === 'geo' && clade) geo.selectClade(clade);
    else if (tab === 'ancient') {
      void loadAncientMap().then((m) => {
        if (sampleCode) m?.focusSample(sampleCode);
        else m?.filterByBucket(clade);
      });
    }
  };
  const jump = (tab: string, clade: string | null, sampleCode?: string) => {
    activeClade = clade;
    activeSample = tab === 'ancient' && sampleCode ? sampleCode : null;
    tabs.activate(tabNames.indexOf(tab));
    showClade(tab, clade, sampleCode);
    scrollToPanel(`panel-${tab}`);
  };

  mrcaCtrl = initMrcaCalculator({
    atlasId: 'r1b',
    rootClade: 'R-M343',
    testersLabel: 'Men tested (FTDNA)',
    defaultA: 'R-U106',
    defaultB: 'R-L21',
    refYear: Number(data.meta.generated_at_utc.slice(0, 4)) || 2026,
    presets: [
      { a: 'R-U106', b: 'R-L21', label: 'U106 vs L21' },
      { a: 'S116', b: 'M529', label: 'S116 + M529 (P312 vs L21)' },
      { a: 'R-DF27', b: 'R-U152', label: 'DF27 vs U152' },
      { a: 'R-Z2103', b: 'R-L51', label: 'Z2103 vs L51' },
      { a: 'R-DF19', b: 'R-S1194', label: 'DF19 vs S1194' },
      { a: 'R-V88', b: 'R-M73', label: 'V88 vs M73' },
    ],
    getClades: () =>
      data.lookup.clades.map((c) => {
        const pn = phyloByClade.get(c.clade);
        const mc = majorByClade.get(c.clade);
        return {
          clade: c.clade,
          label: mc && mc.label !== c.clade ? mc.label : undefined,
          testers: c.testers,
          tmrcaMean: c.tmrca_mean,
          formedMean: c.formed_mean,
          color: pn?.color || mc?.color,
          ancestors: c.ancestors,
          discoverUrl: pn?.discover_url,
        };
      }),
    getBurials: () => [...data.ancient.geocoded, ...data.ancient.pending_coords],
    getCountriesForPath: (path, clade) => {
      const f = featuredForPath(path);
      return {
        ofClade: f.clade,
        isInherited: f.clade !== clade,
        rows: f.countries.map((r) => ({
          country: r.country,
          count: r.count,
          prevalencePct: r.prevalence_pct,
          isDiaspora: r.is_diaspora,
        })),
      };
    },
    onOpenClade: (clade) => jump('phylo', clade),
    onOpenBurial: (code) => jump('ancient', null, code),
  });

  const restReady: Promise<boolean> = restPromise
    .then((rest) => {
      data.ancient = rest.ancient;
      restDone = true;
      ltt.refreshAncient();
      if (activeTabName === 'phylo') phylo.rerender();
      search.refresh();
      mrcaCtrl?.refresh();
      return true;
    })
    .catch((err) => {
      console.error(err);
      return false;
    });

  let ancientMapPromise: Promise<AncientModule | null> | null = null;
  function loadAncientMap(): Promise<AncientModule | null> {
    if (ancientMapPromise) return ancientMapPromise;
    ancientMapPromise = Promise.all([restReady, import('./charts/ancientMap'), import('./utils/ancientInsights')])
      .then(async ([ok, mod, insMod]) => {
        if (!ok) throw new Error('The ancient burials could not be loaded.');
        const m = await mod.initAncientMapModule(data, showTip, hideTip, (sampleCode) => {
          activeSample = sampleCode;
          if (activeTabName === 'ancient') syncUrlState('ancient', activeClade, { sample: sampleCode });
        });
        const allSamples = [...data.ancient.geocoded, ...data.ancient.pending_coords].map((s) => ({
          code: s.code,
          name: s.name,
          haplogroup: s.haplogroup,
          groupKey: s.major_clade,
          groupLabel: s.major_clade_label,
          color: s.color,
          year_mean: s.year_mean,
          country: s.country,
          site: s.site,
          culture: s.culture,
          mtdna: s.mtdna,
          lat: s.lat,
          lon: s.lon,
          ancestors: s.ancestors,
        }));
        insMod.mountAncientInsights({
          atlasId: 'r1b-macro',
          samples: allSamples,
          availableClades: new Set(data.lookup.clades.map((c) => c.clade)),
          sliderId: 'anc-slider',
          onFocusSample: (code) => m.focusSample(code),
          onComparePair: (a, b) => {
            tabs.activate(tabNames.indexOf('compare'));
            mrcaCtrl?.setPair(a, b, true);
            scrollToPanel('panel-compare');
          },
          onCompareSingle: (a) => {
            tabs.activate(tabNames.indexOf('compare'));
            mrcaCtrl?.setPair(a, '', true);
            scrollToPanel('panel-compare');
          },
        });
        document.body.dataset.ancientReady = 'true';
        return m;
      })
      .catch((err) => {
        console.error(err);
        ancientMapPromise = null;
        const stage = document.getElementById('anc-map');
        if (stage) stage.textContent = 'The ancient burials could not be loaded. Please reload the page to try again.';
        return null;
      });
    return ancientMapPromise;
  }

  hydrateOverview(data, (k) => jump('geo', k), tabs.activate);
  const search = createLookup(data, () => restDone, {
    jumpPhyloClade: (k) => jump('phylo', k),
    jumpGeoClade: (k) => jump('geo', k),
    jumpAncientClade: (b, s) => jump('ancient', b, s),
    jumpAncientSample: (code) => jump('ancient', null, code),
    jumpGeoCountry: (topClade) => jump('geo', topClade),
    jumpCompare: (clade) => {
      tabs.activate(tabNames.indexOf('compare'));
      mrcaCtrl?.setPair(clade, '', true);
      scrollToPanel('panel-compare');
    },
  });

  mountCiteButton(
    `Macro R1b Phylogeny, Diversification & Ancient DNA Atlas (R-M343). Aggregate visualization of FTDNA Discover v${data.meta.discover_tree_version} (snapshot ${data.meta.generated_at_utc.slice(0, 10)}) and published ancient genomes. https://davrock.github.io/r1b-macro-atlas/`,
  );

  const snapDay = data.meta.generated_at_utc.slice(0, 10);
  const expCaption = `Macro R1b Atlas · FTDNA Discover v${data.meta.discover_tree_version} (${snapDay}) · https://davrock.github.io/r1b-macro-atlas/ · Zero PII`;
  const provMeta = (scope: string) => ({
    atlas: 'r1b-macro-atlas',
    discoverVersion: data.meta.discover_tree_version,
    snapshotDate: snapDay,
    url: 'https://davrock.github.io/r1b-macro-atlas/',
    scope,
  });
  mountResearchExportBar(document.getElementById('ltt-chart'), 'export-bar-ltt', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#ltt-chart svg'), 'r1b-ltt-timeline', 'svg', expCaption) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#ltt-chart svg'), 'r1b-ltt-timeline', 'png', expCaption) },
    {
      label: 'Export LTT CSV',
      run: () => {
        const seriesList = Object.values(data.ltt.series);
        const rows = data.ltt.bins.flatMap((yr, i) =>
          seriesList.map((s) => [yr, s.key, s.label, s.raw_per_century[i] ?? 0, s.ci_smoothed_per_century[i] ?? 0, s.cumulative_clades[i] ?? 0]),
        );
        downloadCsv('r1b-ltt-series.csv', ['year', 'series_key', 'label', 'raw_splits', 'smoothed_68ci', 'cumulative_clades'], rows, 'Exported r1b-ltt-series.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('phylo-sunburst'), 'export-bar-phylo', [
    { label: 'Download SVG', run: () => exportSvgWithCitation(document.querySelector('#phylo-sunburst svg'), 'r1b-phylogeny-sunburst', 'svg', expCaption) },
    { label: 'Download PNG', run: () => exportSvgWithCitation(document.querySelector('#phylo-sunburst svg'), 'r1b-phylogeny-sunburst', 'png', expCaption) },
    {
      label: 'Export Clades CSV',
      run: () => {
        const rows = data.phylogeny.nodes.map((n) => [n.clade, n.parent ?? '', n.major_clade, n.depth, n.testers, n.formed_mean ?? '', n.tmrca_mean ?? '', n.bottleneck_yrs ?? '', n.variants_count, n.child_count]);
        downloadCsv('r1b-clades-aggregate.csv', ['clade', 'parent', 'major_clade', 'depth', 'testers', 'formed_mean', 'tmrca_mean', 'bottleneck_yrs', 'variants_count', 'child_count'], rows, 'Exported r1b-clades-aggregate.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('anc-map'), 'export-bar-ancient', [
    { label: 'Map SVG', run: () => exportSvgWithCitation(document.querySelector('#anc-map svg'), 'r1b-ancient-dna-map', 'svg', expCaption) },
    { label: 'Map PNG', run: () => exportSvgWithCitation(document.querySelector('#anc-map svg'), 'r1b-ancient-dna-map', 'png', expCaption) },
    {
      label: 'Export Ancient DNA CSV',
      run: () => {
        const all = [...data.ancient.geocoded, ...data.ancient.pending_coords];
        const rows = all.map((a) => [a.code, a.name, a.haplogroup, a.major_clade, a.year_mean ?? '', a.country ?? '', a.site ?? '', a.culture ?? '', a.lat ?? '', a.lon ?? '', a.mtdna ?? '', a.date_method ?? '', a.c14_date ?? '', a.cov ?? '', a.doi ?? '']);
        downloadCsv('r1b-ancient-dna.csv', ['code', 'name', 'haplogroup', 'major_clade', 'year_mean', 'country', 'site', 'culture', 'lat', 'lon', 'mtdna', 'date_method', 'c14_date', 'cov', 'doi'], rows, 'Exported r1b-ancient-dna.csv');
      },
    },
  ]);
  mountResearchExportBar(document.getElementById('r1b-heatmap-wrap'), 'export-bar-geo', [
    {
      label: 'Export Heatmap CSV',
      run: () => {
        const rows = data.heatmap.cells.map((c) => [c.country, c.clade, c.count, c.denominator ?? '', c.prevalence_pct ?? '', c.share_within_r1b_pct ?? '', c.est_living_men ?? '']);
        downloadCsv('r1b-heatmap.csv', ['country', 'clade', 'count', 'denominator', 'prevalence_pct', 'share_within_r1b_pct', 'est_living_men'], rows, 'Exported r1b-heatmap.csv');
      },
    },
    {
      label: 'Export Major Clades JSON',
      run: () => downloadJson('r1b-major-clades.json', provMeta('Aggregate R1b major lineages & country prevalence'), data.major_clades, 'Exported r1b-major-clades.json'),
    },
  ]);
  wireShareButton('share-view-btn');
  wireKeyboardShortcuts();

  const applyUrl = (st: UrlState) => {
    const effectiveTab = st.tab || (st.a || st.b ? 'compare' : st.sample ? 'ancient' : null);
    const tabIdx = effectiveTab ? tabNames.indexOf(effectiveTab) : -1;
    if (tabIdx < 0 && st.clade) {
      // A link to a clade with no tab opens its card.
      search.open(st.clade, st.via);
      syncUrlState(null, st.clade);
      return;
    }
    search.close();
    if (effectiveTab === 'compare' && (st.a || st.b) && mrcaCtrl) {
      const cur = mrcaCtrl.getPair();
      mrcaCtrl.setPair(st.a || cur.a, st.b ?? '', false);
    }
    activeClade = st.clade;
    activeSample = effectiveTab === 'ancient' ? (st.sample ?? null) : null;
    tabs.activate(Math.max(0, tabIdx));
    if (tabIdx >= 0 && (st.clade || st.sample)) showClade(effectiveTab!, st.clade, st.sample ?? undefined);
  };
  const initialUrl = readUrlState();
  if (initialUrl.tab || initialUrl.clade || initialUrl.a || initialUrl.b || initialUrl.sample) applyUrl(initialUrl);
  enableHistory(applyUrl);

  let resizeTimer: number | null = null;
  let lastWidth = window.innerWidth;
  window.addEventListener('resize', () => {
    // Phones fire resize when the address bar hides; only a width change needs a redraw.
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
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
