# Macro R1b Phylogeny, Comparative Waves & Ancient DNA Atlas (R-M343)

**Live Interactive Atlas:** https://davrock.github.io/r1b-macro-atlas/

An open, aggregate, **GDPR-clean** macro comparative companion for the **FTDNA R1b ALL Subclades** community summarizing all **302,358 SNP-tested R1b men** (`R-M343`, FTDNA Discover `v2026.11.29`) across **919 clades** (190 expanded) and **2,830 ancient DNA burials** — built to **complement (not duplicate) FTDNA Discover and YClade**:

1. **Comparative Macro Waves (LTT & $\lambda(t)$):** Overlay **R-L21**, **R-U106**, **R-DF27**, **R-U152**, **R-Z2103**, **R-DF19**, **R-S1194**, **R-L238**, and **R-V88** on one timeline (`5000 BCE → 1500 CE`) with Full 68% CI smoothing, Light 100-yr pulses, Exact Counts, and Per-Lineage Branching Rate $\lambda(t)$.
2. **Zoomable R-M343 Phylogeny Wheel, Starbursts & Sleeper Bottlenecks:** Interactive D3 Sunburst with quick-zoom pills, colorable by Major Clade, TMRCA Era, or Bottleneck Span (spotlighting `R-M269`'s 8,191-year bottleneck alongside major Bronze Age polytomies like `R-U152` and `R-DF13`), plus a log-scale Bottleneck vs. Clade Size scatter plot.
3. **Eurasia & Africa Ancient DNA Migration Atlas:** Interactive vector map (Europe & Steppe / Western Europe / Full Old World zoom presets) with a `14000 BCE → 1600 CE` playback slider, clade filters, and searchable burial catalog.
4. **21-Country × 10-Clade Normalized Prevalence Heatmap & Living Men:** Testing-bias-adjusted country matrix (toggleable between % of Country's Testers and % Share Within Country's R1b) + per-clade Wilson 95% CI bar charts and population-weighted living male carrier estimates.
5. **Head-to-Head Clade Comparator & Companion Ecosystem:** Compare any two Macro R1b clades side-by-side, with links to the leaf-level [R-S1194 Deep Subclade Atlas](https://davrock.github.io/r-s1194-atlas/), [YClade STR/SNP Predictor](https://yclade.vercel.app/str), and FTDNA Discover.

## Build & Verification

```bash
npm install
npm run build
python3 scripts/verify_atlas_data.py
python3 scripts/render_and_verify.py
```

## The four atlases

They share one search box, clade card and link format, so a branch carries over when you switch.

- **World:** https://davrock.github.io/ydna-world-atlas/
- **R1b:** https://davrock.github.io/r1b-macro-atlas/
- **Ireland:** https://davrock.github.io/ireland-ydna-atlas/
- **R-S1194:** https://davrock.github.io/r-s1194-atlas/

Link to any branch with `?clade=R-M222`, or to a tab with `?tab=ancient&clade=R-U106`.

## Shared code

`src/suite.css`, `src/utils/{suite,atlasTools,editorialAtlas,lineage}.ts`, `scripts/{split_data,clade_pages_core}.ts` and `tests/{lineage,clade_pages}.test.ts` are the same in all four repos. Edit them in `ydna-world-atlas`, then run `scripts/sync_suite.sh` there (`--check` reports differences). Run the unit tests with `npm test`.

`npm run build` also writes a rich static atlas page for every subclade in the dataset (**919** branches under `dist/clade/`), a branch-grouped directory with quick filtering, and `dist/sitemap.xml`.

## Privacy, Attribution & Non-Affiliation

- **Zero member PII (EU GDPR-clean):** `public/data/r1b-macro-atlas.json` contains **only** aggregate clade statistics and published ancient DNA records — zero kit IDs, zero living-person surnames, zero private emails. Verified automatically by `scripts/verify_atlas_data.py`.
- **Non-Affiliation & Attribution:** This is an independent, non-commercial educational/community visualization and is not affiliated with, sponsored by, or endorsed by FamilyTreeDNA / Gene by Gene, Ltd. All haplotree branch names, TMRCA/formation age estimates, and aggregate country totals are credited to FamilyTreeDNA Discover; ancient DNA metadata originates from peer-reviewed academic publications.
- **Immediate Takedown Policy:** If FamilyTreeDNA / Gene by Gene, Ltd. requests removal or modification of any Discover-derived snapshot data, it will be honored immediately.

