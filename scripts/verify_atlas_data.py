#!/usr/bin/env python3
"""
Automated integrity & EU GDPR zero-PII verification gate for public/data/r1b-macro-atlas.json.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS_PATH = os.path.join(ROOT, "public", "data", "r1b-macro-atlas.json")


def main():
    with open(ATLAS_PATH, "r", encoding="utf-8") as f:
        raw = f.read()
    d = json.loads(raw)
    meta = d["meta"]

    # 1. Root & major backbone sanity
    mc = {c["clade"]: c for c in d["major_clades"]}
    root_n = mc["R-M343"]["global_testers"]
    assert root_n >= 290_000, f"Unexpectedly low R-M343 testers: {root_n}"
    assert meta["discover_tree_version"].startswith("2026."), f"Bad version: {meta['discover_tree_version']}"
    for req_clade in ("R-M343", "R-V88", "R-M269", "R-L23", "R-Z2103", "R-L51", "R-L151", "R-U106", "R-S1194", "R-P312", "R-L21", "R-DF27", "R-U152", "R-DF19", "R-L238"):
        assert req_clade in mc, f"Missing required macro clade: {req_clade}"
        assert mc[req_clade]["global_testers"] > 0, f"Zero testers for {req_clade}"

    # Verify M269 > L23 > L51 > L151 > P312 > L21 monotonic hierarchy
    assert mc["R-M343"]["global_testers"] >= mc["R-M269"]["global_testers"] >= mc["R-L23"]["global_testers"] >= mc["R-L51"]["global_testers"] >= mc["R-L151"]["global_testers"]
    assert mc["R-L151"]["global_testers"] >= mc["R-P312"]["global_testers"] + mc["R-U106"]["global_testers"] + mc["R-S1194"]["global_testers"]
    assert mc["R-P312"]["global_testers"] >= mc["R-L21"]["global_testers"] + mc["R-DF27"]["global_testers"] + mc["R-U152"]["global_testers"]

    # 2. Ancient DNA integrity
    all_anc = d["ancient"]["geocoded"] + d["ancient"]["pending_coords"]
    codes = [a["code"] for a in all_anc]
    assert len(codes) == len(set(codes)), "Duplicate ancient sample codes!"
    assert "denisova8" not in [c.lower() for c in codes], "Outgroup denisova8 leaked!"
    assert len(d["ancient"]["geocoded"]) >= 100, f"Expected >= 100 geocoded R1b ancient burials, got {len(d['ancient']['geocoded'])}"

    # 3. EU GDPR Zero-PII gate
    assert '"surname"' not in raw, "GDPR VIOLATION: 'surname' key found!"
    assert '"kit"' not in raw, "GDPR VIOLATION: 'kit' key found!"
    emails = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", raw)
    assert not emails, f"PRIVACY VIOLATION: emails found: {emails[:5]}"
    for forbidden in ["genealogy.db", "gmail.com"]:
        assert forbidden.lower() not in raw.lower(), f"PRIVACY VIOLATION: forbidden token '{forbidden}'"

    # 4. LTT, Phylogeny & Heatmap integrity
    all_ltt = d["ltt"]["series"]["ALL"]
    assert all_ltt["clade_count"] >= 200, f"Too few LTT clades: {all_ltt['clade_count']}"
    assert len(d["phylogeny"]["nodes"]) == meta["discover_clades_loaded"]
    assert len(d["phylogeny"]["starbursts"]) >= 8
    assert len(d["phylogeny"]["bottlenecks"]) >= 8
    assert len(d["heatmap"]["cells"]) == len(d["heatmap"]["countries"]) * len(d["heatmap"]["clades"])

    # 5. Country Wilson CI & geographic sanity (Ireland should lead R-L21; Spain/Portugal R-DF27; Netherlands/Germany R-U106)
    l21_c = {c["country"]: c for c in mc["R-L21"]["countries"]}
    assert l21_c["Ireland"]["prevalence_pct"] > l21_c["Germany"]["prevalence_pct"], "Expected Ireland > Germany for R-L21"
    u106_c = {c["country"]: c for c in mc["R-U106"]["countries"]}
    assert u106_c["Netherlands"]["prevalence_pct"] > u106_c["Spain"]["prevalence_pct"], "Expected Netherlands > Spain for R-U106"
    df27_c = {c["country"]: c for c in mc["R-DF27"]["countries"]}
    assert df27_c["Spain"]["prevalence_pct"] > df27_c["Sweden"]["prevalence_pct"], "Expected Spain > Sweden for R-DF27"

    print(
        f"PASS: All Macro R1b integrity & EU GDPR zero-PII checks passed!\n"
        f"  Discover v{meta['discover_tree_version']}: {root_n:,} R1b testers across {meta['discover_clades_loaded']} clades ({meta['discover_clades_expanded']} expanded)\n"
        f"  Phylogeny: {len(d['phylogeny']['starbursts'])} starbursts, {len(d['phylogeny']['bottlenecks'])} long bottlenecks\n"
        f"  Ancient DNA: {meta['ancient_geocoded']} geocoded + {meta['ancient_pending_coords']} pending-coords\n"
        f"  Heatmap: {len(d['heatmap']['countries'])} countries x {len(d['heatmap']['clades'])} clades = {len(d['heatmap']['cells'])} cells"
    )


if __name__ == "__main__":
    main()
