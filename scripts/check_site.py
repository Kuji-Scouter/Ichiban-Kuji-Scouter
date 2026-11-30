"""Site check: run after every upload (GitHub Actions, "Site check").

Finds the mistakes that break the live site without anyone noticing:
  * a data file that is no longer valid JSON
  * a picture, font, script or page that the site points to but that is
    missing from the repo, or spelled with different capital letters
    (GitHub Pages is case-sensitive, a Mac is not)
  * a sitemap entry with no page behind it
Warnings (shown, but the check still passes):
  * a set with no page in sets/
  * a price entry whose figure no longer exists in data/raw-sets.js

Python standard library only. Usage: python scripts/check_site.py [repo root]
Exit code 0 = all good, 1 = problems found.
"""
import json, os, re, sys
from urllib.parse import unquote

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..'))
SITE = 'https://kuji-scouter.github.io/Ichiban-Kuji-Scouter/'
REPO_PREFIX = '/Ichiban-Kuji-Scouter/'
SKIP_DIRS = {'.git', '.claude', '.github', 'node_modules'}

problems, warnings = [], []

# Every file in the repo, with its exact spelling.
FILES = set()
DIRS = {''}
for dp, dns, fns in os.walk(ROOT):
    dns[:] = [d for d in dns if d not in SKIP_DIRS]
    rel = os.path.relpath(dp, ROOT).replace(os.sep, '/')
    rel = '' if rel == '.' else rel
    DIRS.add(rel)
    for f in fns:
        FILES.add((rel + '/' if rel else '') + f)

def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as fh:
        return fh.read()

def exists(path):
    """True if `path` (repo-relative, already normalised) is a file, or a
    folder holding index.html."""
    if path in FILES:
        return True
    p = path.rstrip('/')
    return p in DIRS and ((p + '/index.html') if p else 'index.html') in FILES

def normalise(ref, base_dir):
    """Turn a reference into a repo-relative path, or None to skip it."""
    ref = ref.strip()
    if not ref or ref.startswith(('#', 'http:', 'https:', '//', 'data:', 'mailto:', 'tel:', 'javascript:', 'blob:')):
        return None
    if any(c in ref for c in '${}<>+') or ref.startswith(('@', '%')):
        return None  # built in code at run time; can't check statically
    ref = unquote(ref.split('#', 1)[0].split('?', 1)[0])
    if not ref:
        return None
    if ref.startswith(REPO_PREFIX):
        ref, base_dir = ref[len(REPO_PREFIX):], ''
    elif ref.startswith('/'):
        ref, base_dir = ref[1:], ''
    parts = [p for p in (base_dir.split('/') if base_dir else [])]
    for seg in ref.split('/'):
        if seg in ('', '.'):
            continue
        if seg == '..':
            if not parts:
                return '<outside the site>/' + ref
            parts.pop()
        else:
            parts.append(seg)
    out = '/'.join(parts)
    return out + ('/' if ref.endswith('/') and out else '')

missing = {}  # path -> set of files that point to it
def check_ref(ref, base_dir, source):
    path = normalise(ref, base_dir)
    if path is None:
        return
    if not exists(path):
        missing.setdefault(path, set()).add(source)

ATTR = re.compile(r'''\b(?:src|href|poster|data-large|data-src)\s*=\s*["']([^"']+)["']''', re.I)
CSS_URL = re.compile(r'''url\(\s*(['"]?)([^'")]+)\1\s*\)''')
# String literals in code that clearly name a site file.
JS_PATH = re.compile(r'''['"`]((?:\./)?(?:img|fonts|data|sets|favicons)/[^'"`\s]+?\.(?:jpe?g|png|webp|gif|svg|avif|woff2?|ttf|json|js|css|html))['"`]''', re.I)

def scan_html(rel):
    base = os.path.dirname(rel)
    text = read(rel)
    for m in ATTR.finditer(text):
        check_ref(m.group(1), base, rel)
    for m in CSS_URL.finditer(text):
        check_ref(m.group(2), base, rel)
    for m in JS_PATH.finditer(text):
        check_ref(m.group(1), base, rel)

def scan_css(rel):
    base = os.path.dirname(rel)
    for m in CSS_URL.finditer(read(rel)):
        check_ref(m.group(2), base, rel)

def scan_js(rel):
    # Scripts run inside index.html, so their paths are relative to the site root.
    for m in JS_PATH.finditer(read(rel)):
        check_ref(m.group(1), '', rel)

# 1. Data files must be valid JSON.
for rel in sorted(f for f in FILES if f.startswith('data/') and f.endswith('.json')):
    try:
        json.loads(read(rel))
    except Exception as e:
        problems.append(f'{rel} is damaged and cannot be read ({e}). The site would show old or no prices.')

for rel in ['manifest.webmanifest']:
    if rel in FILES:
        try:
            man = json.loads(read(rel))
            for icon in man.get('icons', []):
                check_ref(icon.get('src', ''), '', rel)
            check_ref(man.get('start_url', ''), '', rel)
        except Exception as e:
            problems.append(f'{rel} is damaged and cannot be read ({e}).')

# 2. Every file the site points to must exist, spelled exactly.
for rel in sorted(FILES):
    if rel.endswith('.html'):
        scan_html(rel)
    elif rel.endswith('.css'):
        scan_css(rel)
    elif rel.endswith('.js') and not rel.startswith('scripts/'):
        scan_js(rel)

if 'sw.js' in FILES:
    pre = re.search(r'PRECACHE\s*=\s*\[(.*?)\]', read('sw.js'), re.S)
    if pre:
        for m in re.finditer(r'''['"]([^'"]+)['"]''', pre.group(1)):
            check_ref(m.group(1), '', 'sw.js')

def near_miss(path):
    low = {f.lower(): f for f in FILES}
    return low.get(path.lower())

for path in sorted(missing):
    src = ', '.join(sorted(missing[path])[:3]) + (' and others' if len(missing[path]) > 3 else '')
    alt = near_miss(path)
    if alt:
        problems.append(f'{path} is missing; the repo has "{alt}" (different capital letters). Used by {src}.')
    else:
        problems.append(f'{path} is missing from the repo. Used by {src}.')

# 3. Sitemap entries must have a page behind them.
if 'sitemap.xml' in FILES:
    for loc in re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', read('sitemap.xml')):
        if not loc.startswith(SITE):
            problems.append(f'sitemap.xml lists {loc}, which is not on this site.')
            continue
        if '#' in loc:
            warnings.append(f'sitemap.xml lists {loc}; search engines ignore everything after "#".')
        path = loc[len(SITE):].split('#', 1)[0]
        if not exists(path or ''):
            problems.append(f'sitemap.xml lists {loc}, but that page is not in the repo.')

# 4. Sets and figures (warnings only).
def slugify(name):
    return re.sub(r'^-+|-+$', '', re.sub(r'[^a-z0-9]+', '-', name.lower()))[:80]

keys, sets = set(), []
if 'data/raw-sets.js' in FILES:
    cur = None
    for n, line in enumerate(read('data/raw-sets.js').split('\n'), 1):
        m = re.match(r'\s*\{\s*set\s*:\s*"((?:[^"\\]|\\.)*)"', line)
        if m:
            cur = json.loads('"' + m.group(1) + '"')
            sets.append(cur)
            continue
        s = line.strip()
        if cur and s.startswith('['):
            try:
                row = json.loads(s.rstrip(','))
                keys.add(f'{cur}|{row[0]}|{row[1]}')
            except Exception:
                problems.append(f'data/raw-sets.js line {n}: a figure row cannot be read (check commas and quotes).')
    if not sets:
        problems.append('data/raw-sets.js: no sets found. The site would show an empty table.')
    if any(f.startswith('sets/') for f in FILES):
        for name in sets:
            if f'sets/{slugify(name)}.html' not in FILES:
                warnings.append(f'Set "{name}" has no page in sets/ (rebuild the set pages).')
    for rel in ('data/ebay-prices.json', 'data/mercari-prices.json', 'data/retail-prices.json'):
        if rel in FILES:
            try:
                data = json.loads(read(rel))
            except Exception:
                continue
            stray = [k for k in data if k not in keys]
            if stray:
                warnings.append(f'{rel}: {len(stray)} price entr{"y" if len(stray) == 1 else "ies"} match no figure, e.g. "{stray[0]}".')

# Report.
print(f'Site check: {len(FILES)} files, {len(sets)} sets, {len(keys)} figures.')
for w in warnings:
    print('WARNING: ' + w)
if problems:
    print(f'\n{len(problems)} problem(s) found:')
    for p in problems:
        print(' - ' + p)
    sys.exit(1)
print('All good: every file the site points to is present, and the data files are readable.')
