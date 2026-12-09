#!/usr/bin/env python3
"""Builds law/pack.json, the law library that ships with Evidence Desk.

Each instrument is read from the untouched official page saved in law/raw/ (downloaded with curl from
the publisher named below), split into articles by script, and written with its source link, the date
it was retrieved and the SHA-256 fingerprint of the downloaded file. No text is typed or edited by hand.
Run from the repository root: python3 scripts/build-law.py
"""
import re, html, json, hashlib, sys, os

def lines_of(path):
    s = open(path, encoding='utf-8', errors='replace').read()
    t = re.sub(r'<(script|style|noscript)[\s\S]*?</\1>', ' ', s)
    t = re.sub(r'<br\s*/?>|</p>|</h\d>|</li>|</div>|</tr>|</blockquote>', '\n', t)
    t = html.unescape(re.sub(r'<[^>]+>', '', t)).replace('\xa0', ' ').replace('​', '')
    return [re.sub(r'[ \t]+', ' ', l).strip() for l in t.split('\n') if l.strip()]

def split_articles(lines, art_re, start_re, end_re=None, part_re=None, heading_next=False):
    """Generic splitter: preamble from start_re up to the first article, then one entry per article line."""
    out, cur, part, started = [], None, '', False
    for i, l in enumerate(lines):
        if not started:
            if re.search(start_re, l): started = True; cur = {'n': 'Preamble', 'heading': '', 'part': '', 'text': []}
            continue
        if end_re and cur and cur['n'] != 'Preamble' and re.search(end_re, l): break
        if part_re and re.match(part_re, l): part = l if not part or re.match(r'^(PART|Part)\b', l) else part.split(' · ')[0] + ' · ' + l; continue
        m = re.match(art_re, l)
        if m:
            if cur: out.append(cur)
            cur = {'n': m.group(1), 'heading': (m.group(2).strip(' -:.') if m.lastindex and m.lastindex >= 2 and m.group(2) else ''), 'part': part, 'text': []}
            continue
        if cur is not None: cur['text'].append(l)
    if cur: out.append(cur)
    for a in out: a['text'] = '\n'.join(a['text']).strip()
    return [a for a in out if a['text']]

INSTRUMENTS = [
  dict(id='achpr', title="African Charter on Human and Peoples' Rights", short='African Charter', family='Regional: Africa', year=1981,
       publisher="African Commission on Human and Peoples' Rights", source_url='https://achpr.au.int/en/charter/african-charter-human-and-peoples-rights',
       raw='achpr-charter.html', retrieved='2026-12-09', default_on=False, expect=68,
       parse=lambda L: split_articles(L, r'^ARTICLE (\d+)$', r'^PREAMBLE$', end_re=r'^(Adopted|ADOPTED|Done|Reservations?|RESERVATIONS?)\b', part_re=r'^(PART|CHAPTER) ')),
]

def main():
    pack, problems = [], []
    for ins in INSTRUMENTS:
        path = os.path.join('law', 'raw', ins['raw'])
        if not os.path.exists(path): problems.append(f"{ins['id']}: raw file missing"); continue
        arts = ins['parse'](lines_of(path))
        nums = [a['n'] for a in arts if a['n'] != 'Preamble']
        if ins.get('expect') and len(nums) != ins['expect']: problems.append(f"{ins['id']}: expected {ins['expect']} articles, got {len(nums)}")
        if len(set(nums)) != len(nums): problems.append(f"{ins['id']}: duplicate article numbers")
        sha = hashlib.sha256(open(path, 'rb').read()).hexdigest()
        pack.append({k: ins[k] for k in ('id', 'title', 'short', 'family', 'year', 'publisher', 'source_url', 'retrieved', 'default_on')} | {'sha256': sha, 'articles': arts})
        print(f"{ins['id']:10} {len(nums):4} articles, {sum(len(a['text']) for a in arts):7} characters")
    json.dump({'built': '2026-12-09', 'instruments': pack}, open('law/pack.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    if problems: print('PROBLEMS:\n' + '\n'.join(problems)); sys.exit(1)

if __name__ == '__main__': main()
