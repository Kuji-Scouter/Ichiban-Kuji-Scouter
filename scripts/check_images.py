#!/usr/bin/env python3
"""Check that every figure and set image in data/raw-sets.js is a file
stored in this repo (never a link to another website) and that the file
exists.

Run from the repo root:   python3 scripts/check_images.py
Prints "OK" and exits 0 when everything is fine; lists every problem and
exits 1 otherwise. Stdlib only.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOGUE = os.path.join(ROOT, "data", "raw-sets.js")
IMAGE_EXT = r"\.(?:jpe?g|png|webp|avif|gif)"
UPLOAD_LIMIT = 100  # GitHub's web uploader takes at most 100 files per drop


def main():
    text = open(CATALOGUE, encoding="utf-8").read()
    problems = []

    # 1. No image may be loaded from another website.
    hotlinks = sorted(set(re.findall(
        r'"(https?://[^"\s]+' + IMAGE_EXT + r'(?:\?[^"\s]*)?)"', text, flags=re.I)))
    for url in hotlinks:
        problems.append("hotlinked image (save it into img/ instead): " + url)

    # 2. Every local image the catalogue names must exist, with the exact
    #    same upper/lower-case spelling (GitHub Pages is case-sensitive).
    local = sorted(set(re.findall(r'"(img/[^"\s]+' + IMAGE_EXT + r')"', text, flags=re.I)))
    for rel in local:
        folder, name = os.path.split(os.path.join(ROOT, rel))
        if not os.path.isdir(folder) or name not in os.listdir(folder):
            problems.append("image file is missing: " + rel)

    # 3. Notes that are not errors.
    notes = []
    used = set(local)
    for folder in sorted(os.listdir(os.path.join(ROOT, "img"))):
        path = os.path.join(ROOT, "img", folder)
        if not os.path.isdir(path) or not (folder.startswith("figures-") or folder == "sets"):
            continue
        files = [f for f in os.listdir(path) if not f.startswith(".")]
        for f in sorted(files):
            if "img/%s/%s" % (folder, f) not in used:
                notes.append("unused image file: img/%s/%s" % (folder, f))
        if len(files) > UPLOAD_LIMIT:
            notes.append("img/%s holds %d files; start a new folder so it can "
                         "still be uploaded in one drop" % (folder, len(files)))

    print("%d image files referenced by the catalogue" % len(local))
    for n in notes:
        print("note: " + n)
    if problems:
        print("\n%d PROBLEM(S):" % len(problems))
        for p in problems:
            print("  - " + p)
        return 1
    print("OK: every image is stored in the repo and present")
    return 0


if __name__ == "__main__":
    sys.exit(main())
