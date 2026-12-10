#!/usr/bin/env python3
"""Builds law/pack.json, the law library that ships with Evidence Desk.

Each instrument is read from the untouched page saved in law/raw/ by scripts/fetch-law.sh, split into
articles by this script, and written with its source link, the date it was retrieved and the SHA-256
fingerprint of the downloaded file. No text is typed or edited by hand. Where a source page lacks the
heading of an article, the script says so in the instrument's note instead of guessing.
Run from the repository root: python3 scripts/build-law.py
"""
import re, html, json, hashlib, sys, os

RETRIEVED = '2026-12-09'
UMN = 'University of Minnesota Human Rights Library'
U = 'https://hrlibrary.umn.edu'

def read(path):
    b = open(path, 'rb').read()
    try: return b.decode('utf-8')
    except UnicodeDecodeError: return b.decode('cp1252', errors='replace')

def lines_of(path):
    s = re.sub(r'\s+', ' ', read(path))
    t = re.sub(r'<(script|style|noscript)[\s\S]*?</\1>', ' ', s, flags=re.I)
    t = re.sub(r'<br\s*/?>|</p>|<p[^>]*>|</h\d>|<h\d[^>]*>|</li>|</div>|</tr>|</blockquote>|</center>', '\n', t, flags=re.I)
    t = html.unescape(re.sub(r'<[^>]+>', '', t)).replace('\xa0', ' ').replace('​', '')
    # some pages run a heading into the end of the previous paragraph, or into a part title
    t = re.sub(r'(?<=[\.\;\:\)\"\'”’]) (?=Article \d+\b)', '\n', t)
    t = re.sub(r' (?=Article (?:\d+|I)\s*$)', '\n', t, flags=re.M)
    t = re.sub(r'^\s*Article I\s*$', 'Article 1', t, flags=re.M)
    return [re.sub(r'[ \t]+', ' ', l).strip() for l in t.split('\n') if l.strip()]

PART = re.compile(r'^(PART|Part|CHAPTER|Chapter|SECTION|Section|TITLE|Title) [IVXLC\d]+\b')
END = re.compile(r'^(ANNEX|Annex|Home \|\||IN FAITH WHEREOF|IN WITNESS WHEREOF|In witness whereof|In faith whereof|DONE at|Done at|PROTOCOL|Protocol No)\b')
def caps(l): return len(l) < 120 and not re.search(r'[a-z]', l) and re.search(r'[A-Z]{3}', l)

def split(lines, expect, art=r'^(?:Article|ARTICLE) (\d+)\s*[\.\-:;–—]*\s*(.*)$', head2=False, end=None):
    """One entry per article, in order. A number is accepted only if it follows the last one (a gap of up
    to 3 is tolerated and reported), so cross-references and annexes can't be mistaken for headings."""
    A = re.compile(art); out, cur, part, last, gaps = [], None, '', 0, []
    for l in lines:
        m = A.match(l)
        v = int(m.group(1)) if m else 0
        if m and last < v <= min(last + 4, expect):
            if v != last + 1: gaps += list(range(last + 1, v))
            if cur: out.append(cur)
            rest = (m.group(2) or '').strip()
            cur = {'n': str(v), 'heading': '', 'part': part, 'lines': [rest] if rest else [], 'inline': bool(rest)}
            last = v; continue
        if cur is None: 
            if PART.match(l): part = l
            continue
        if last >= expect and (END.match(l) or (m and v == 1) or (end and re.match(end, l))): break
        if PART.match(l): part = l; continue
        cur['lines'].append(l)
    if cur: out.append(cur)
    for a in out:
        L = a.pop('lines'); inline = a.pop('inline')
        while L and (caps(L[-1]) or PART.match(L[-1])): L.pop()          # a title that belongs to what follows
        if (inline or head2) and len(L) > 1 and len(L[0]) <= 110 and not re.search(r'[\.\:\;\,]$', L[0]) and not re.match(r'^[\(\d]', L[0]):
            a['heading'] = L.pop(0).strip(' -')                           # a short first line with no full stop is the article's title
        a['text'] = '\n'.join(L).strip()
    return [a for a in out if a['text']], gaps

def ins(id, title, short, family, year, raw, url, expect, default_on=True, publisher=UMN, unit='Article', **kw):
    return dict(id=id, title=title, short=short, family=family, year=year, raw=raw, source_url=url, expect=expect, default_on=default_on, publisher=publisher, unit=unit, kw=kw)

UNHR, IHL, CRIM, REG, STD = 'UN human rights treaties', 'Humanitarian law', 'International crimes', 'Regional systems', 'Standards for officials'
INSTRUMENTS = [
  ins('udhr', 'Universal Declaration of Human Rights', 'Universal Declaration', UNHR, 1948, 'udhr.htm', U + '/instree/b1udhr.htm', 30),
  ins('iccpr', 'International Covenant on Civil and Political Rights', 'ICCPR', UNHR, 1966, 'iccpr.htm', U + '/instree/b3ccpr.htm', 53),
  ins('iccpr-op1', 'Optional Protocol to the International Covenant on Civil and Political Rights', 'ICCPR Optional Protocol', UNHR, 1966, 'iccpr-op1.htm', U + '/instree/b4ccprp1.htm', 14),
  ins('icescr', 'International Covenant on Economic, Social and Cultural Rights', 'ICESCR', UNHR, 1966, 'icescr.htm', U + '/instree/b2esc.htm', 31),
  ins('cat', 'Convention against Torture and Other Cruel, Inhuman or Degrading Treatment or Punishment', 'Convention against Torture', UNHR, 1984, 'cat.htm', U + '/instree/h2catoc.htm', 33),
  ins('cerd', 'International Convention on the Elimination of All Forms of Racial Discrimination', 'CERD', UNHR, 1965, 'cerd.htm', U + '/instree/d1cerd.htm', 25),
  ins('cedaw', 'Convention on the Elimination of All Forms of Discrimination against Women', 'CEDAW', UNHR, 1979, 'cedaw.htm', U + '/instree/e1cedaw.htm', 30),
  ins('crc', 'Convention on the Rights of the Child', 'Rights of the Child', UNHR, 1989, 'crc.htm', U + '/instree/k2crc.htm', 54),
  ins('ced', 'International Convention for the Protection of All Persons from Enforced Disappearance', 'Enforced Disappearance', UNHR, 2006, 'ced.htm', U + '/instree/h4paped.html', 45),
  ins('refugee', 'Convention relating to the Status of Refugees', 'Refugee Convention', UNHR, 1951, 'refugee.htm', U + '/instree/v1crs.htm', 46),
  ins('gc1', 'Geneva Convention (I) for the Amelioration of the Condition of the Wounded and Sick in Armed Forces in the Field', 'Geneva Convention I', IHL, 1949, 'gc1.htm', U + '/instree/y1gcacws.htm', 64),
  ins('gc2', 'Geneva Convention (II) for the Amelioration of the Condition of Wounded, Sick and Shipwrecked Members of Armed Forces at Sea', 'Geneva Convention II', IHL, 1949, 'gc2.htm', U + '/instree/y2gcacws.htm', 63),
  ins('gc3', 'Geneva Convention (III) relative to the Treatment of Prisoners of War', 'Geneva Convention III', IHL, 1949, 'gc3.htm', U + '/instree/y3gctpw.htm', 143),
  ins('gc4', 'Geneva Convention (IV) relative to the Protection of Civilian Persons in Time of War', 'Geneva Convention IV', IHL, 1949, 'gc4.htm', U + '/instree/y4gcpcp.htm', 159),
  ins('ap1', 'Protocol Additional to the Geneva Conventions relating to the Protection of Victims of International Armed Conflicts (Protocol I)', 'Additional Protocol I', IHL, 1977, 'ap1.htm', U + '/instree/y5pagc.htm', 102),
  ins('ap2', 'Protocol Additional to the Geneva Conventions relating to the Protection of Victims of Non-International Armed Conflicts (Protocol II)', 'Additional Protocol II', IHL, 1977, 'ap2.htm', U + '/instree/y6pagc.htm', 28),
  ins('genocide', 'Convention on the Prevention and Punishment of the Crime of Genocide', 'Genocide Convention', CRIM, 1948, 'genocide.htm', U + '/instree/x1cppcg.htm', 19),
  ins('rome', 'Rome Statute of the International Criminal Court', 'Rome Statute', CRIM, 1998, 'rome.htm', U + '/instree/Rome_Statute_ICC/romestatute.html', 128, head2=True),
  ins('icty', 'Statute of the International Criminal Tribunal for the former Yugoslavia', 'ICTY Statute', CRIM, 1993, 'icty.htm', U + '/icty/statute.html', 34, default_on=False, head2=True),
  ins('ictr', 'Statute of the International Criminal Tribunal for Rwanda', 'ICTR Statute', CRIM, 1994, 'ictr.htm', U + '/instree/rwandatrib-statute1994.html', 32, default_on=False, head2=True),
  ins('achpr', "African Charter on Human and Peoples' Rights", 'African Charter', REG, 1981, 'achpr-charter.html', 'https://achpr.au.int/en/charter/african-charter-human-and-peoples-rights', 68, default_on=False,
      publisher="African Commission on Human and Peoples' Rights", art=r'^ARTICLE (\d+)()$', end=r'^(Adopted|ADOPTED|Done|Reservations?|RESERVATIONS?)\b'),
  ins('maputo', "Protocol to the African Charter on Human and Peoples' Rights on the Rights of Women in Africa (Maputo Protocol)", 'Maputo Protocol', REG, 2003, 'maputo.htm', U + '/africa/protocol-women2003.html', 32, default_on=False, head2=True),
  ins('achr', 'American Convention on Human Rights', 'American Convention', REG, 1969, 'achr.htm', U + '/oasinstr/zoas3con.htm', 82, default_on=False),
  ins('force', 'Basic Principles on the Use of Force and Firearms by Law Enforcement Officials', 'Use of Force Principles', STD, 1990, 'force.htm', U + '/instree/i2bpuff.htm', 26, unit='Principle', art=r'^(\d+)\. (.+)$'),
]

def main():
    pack, problems = [], []
    for i in INSTRUMENTS:
        path = os.path.join('law', 'raw', i['raw'])
        if not os.path.exists(path): problems.append(f"{i['id']}: raw file missing"); continue
        kw = dict(i['kw']); arts, gaps = split(lines_of(path), i['expect'], **kw)
        nums = [int(a['n']) for a in arts]
        note = ''
        if gaps:
            note = f"In this source copy the heading of {i['unit'].lower()}{'s' if len(gaps) > 1 else ''} {', '.join(map(str, gaps))} is missing, so {'their' if len(gaps) > 1 else 'its'} text appears under the {i['unit'].lower()} before. Check the official text for {'those' if len(gaps) > 1 else 'that'}."
        if not nums or nums[-1] != i['expect']: problems.append(f"{i['id']}: reached {nums[-1] if nums else 0} of {i['expect']}")
        sha = hashlib.sha256(open(path, 'rb').read()).hexdigest()
        pack.append({k: i[k] for k in ('id', 'title', 'short', 'family', 'year', 'publisher', 'source_url', 'default_on', 'unit')} | {'retrieved': RETRIEVED, 'sha256': sha, 'note': note, 'articles': arts})
        print(f"{i['id']:9} {len(arts):4}/{i['expect']:<4} {sum(len(a['text']) for a in arts):7} chars  headings {sum(1 for a in arts if a['heading']):3}  gaps {gaps}")
    json.dump({'built': RETRIEVED, 'instruments': pack}, open('law/pack.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    print('total', sum(len(json.dumps(p)) for p in pack) // 1024, 'KB')
    if problems: print('PROBLEMS:\n' + '\n'.join(problems)); sys.exit(1)

if __name__ == '__main__': main()
