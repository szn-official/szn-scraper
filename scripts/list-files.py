#!/usr/bin/env python3
"""Print every file the scraper needs from a szn-new checkout: the CLI and its
transitive relative imports, plus @szn/database and the wasm loader hooks.
Usage: scripts/list-files.py /path/to/szn-new > scripts/files.txt"""
import os, re, sys
ROOT = os.path.abspath(sys.argv[1])
start = os.path.join(ROOT, 'packages/server/src/scrapers/cli.ts')
imp = re.compile(r"""(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]""", re.S)
def resolve(base, spec):
    p = os.path.normpath(os.path.join(os.path.dirname(base), spec))
    for c in (p, p[:-3] + '.ts' if p.endswith('.js') else None, p + '.ts', p + '.json', os.path.join(p, 'index.ts')):
        if c and os.path.isfile(c):
            return c
    sys.exit(f'unresolved import {spec} in {base}')
seen, ext, stack = set(), set(), [start]
while stack:
    f = stack.pop()
    if f in seen:
        continue
    seen.add(f)
    if not f.endswith(('.ts', '.mjs', '.js')):
        continue
    for m in imp.finditer(open(f, encoding='utf-8').read()):
        spec = m.group(1) or m.group(2) or m.group(3)
        if spec.startswith('.'):
            stack.append(resolve(f, spec))
        elif not spec.startswith('node:'):
            ext.add(spec)
unknown = ext - {'@szn/database'}
if unknown:
    sys.exit(f'scraper imports packages this repo does not have: {sorted(unknown)}')
files = sorted(os.path.relpath(f, ROOT) for f in seen) + [
    'packages/server/scripts/register-wasm.mjs', 'packages/server/scripts/wasm-module-hooks.mjs',
    'packages/database/src/db.ts', 'packages/database/src/index.ts', 'packages/database/src/publicCache.ts',
    'packages/database/prisma/schema.prisma', 'tsconfig.base.json']
print('\n'.join(files))
