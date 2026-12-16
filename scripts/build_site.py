#!/usr/bin/env python3
"""Assemble the static site into dist/.

--sample (default for public deploys): use the fictional sample dataset.
--official: use public/data/dataset.json built from the official GRID data (local use only).
"""
import argparse, shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("--official", action="store_true")
ap.add_argument("--sample", action="store_true")
args = ap.parse_args()

dist = ROOT / "dist"
if dist.exists():
    shutil.rmtree(dist)
(dist / "data").mkdir(parents=True)
for f in ("index.html", "app.js", "styles.css"):
    shutil.copy(ROOT / "public" / f, dist / f)
src = ROOT / "public/data/dataset.json" if args.official else ROOT / "sample/dataset.sample.json"
if args.official and not src.exists():
    raise SystemExit("public/data/dataset.json not found; run pipeline/extract.py and pipeline/build_dataset.py first")
shutil.copy(src, dist / "data/dataset.json")
print("built", dist, "with", "official" if args.official else "sample", "dataset")
