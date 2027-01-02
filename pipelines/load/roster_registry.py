"""
Legislative roster from the state's own campaign-finance filings ->
cf_candidates, for states and years the Local Politics Tracker doesn't cover
(states.json "registry_roster").

An open committee is not proof that its candidate is running: a member who has
since moved on can keep one open for the old seat (John McGuire, now in
Congress, still files for Virginia's Senate District 10). Every row is added
as "active", so read the dry run's list before a state's first load, and list
the people who are not running under "not_running" (their filer ids).
"needs_money" leaves out a committee that has taken in nothing since the
state's "since" date; its candidate is added the night it first does.
"also_running" adds named committees whatever election they are registered for
and whether or not they have raised money: Virginia's sitting members often
keep the committee of their last race. "offices" moves a filer to the seat its
candidate is really seeking ({"<filer id>": "state-senate"}), or names the
seat where the filing leaves it blank ("state-house 10"). "names" replaces a
name the filing garbles.

    "registry_roster": {"state-senate": "<regex>", "state-house": "<regex>"}

Each regex is matched against SLCF's `office` (case-insensitive). Only rows
whose election_year is the state's cycle and whose district is a number within
"districts" are used; everything else is counted and reported, never guessed.

Idempotent by slug ("<first>-<last>-va-hd12"). An existing row only gains a
missing committee ref: name, party and status are editorial once it exists.
Nothing is deleted.
"""

import csv
import re
from collections import defaultdict
from pathlib import Path

import rest
from roster import _name_words, display_name, drop_conflicting_refs, name_slug, party, patch_rows

PREFIX = {"state-senate": "sd", "state-house": "hd"}
_TITLES = re.compile(r"^(?:(?:the\s+)?hon(?:orable)?|mrs?|ms|mx|dr|rev|del|delegate|sen|senator)\.?\s+", re.I)


def district_of(row):
    """"12", "12th District", "House District 012" -> 12; None without exactly
    one number."""
    found = re.findall(r"\d+", row.get("district") or "")
    return int(found[0]) if len(found) == 1 else None


def person_name(row):
    name = " ".join((row.get("candidate_name") or "").split())
    while _TITLES.match(name):
        name = _TITLES.sub("", name)
    return display_name(name)


def build(st, entry, candidates, raising=None):
    """(rows for cf_candidates, stats). `raising`: with "needs_money", the ids of
    the filers that have taken in money."""
    cycle = str(entry.get("cycle", "2026"))
    conf = entry["registry_roster"]
    offices = {o: re.compile(conf[o], re.I) for o in PREFIX if o in conf}
    limits = conf.get("districts", {})
    also, moved = set(conf.get("also_running", ())), conf.get("offices", {})
    out, stats = {}, defaultdict(int)
    missing, filed, offices_skipped = set(also), {}, defaultdict(int)
    for row in candidates:            # may be a generator: read it once
        fid = (row.get("state_filer_id") or "").strip()
        missing.discard(fid)
        if (row.get("election_year") or "").strip() != cycle and fid not in also:
            stats["other_year"] += 1
            continue
        if fid in also:
            filed[fid] = " / ".join(str(row.get(k) or "-") for k in ("candidate_name", "office", "district", "election_year"))
        office = next((o for o, rx in offices.items() if rx.search(row.get("office") or "")), None)
        seat = moved.get(fid, "").split()
        office = seat[0] if seat else office
        if not office:
            stats["other_office"] += 1
            if raising is None or fid in raising:
                offices_skipped[(row.get("office") or "blank").strip()] += 1
            continue
        d = int(seat[1]) if len(seat) > 1 else district_of(row)
        if d is None or not 1 <= d <= limits.get(office, 999):
            stats["no_district"] += 1
            continue
        name = conf.get("names", {}).get(fid) or person_name(row)
        if fid in conf.get("not_running", ()):
            stats["not_running"] += 1
            continue
        if raising is not None and fid not in raising and fid not in also:
            stats["no_money"] += 1
            continue
        if not fid or not name:
            stats["no_name_or_id"] += 1
            continue
        slug, ref = f"{name_slug(name)}-{st}-{PREFIX[office]}{d}", f"{st}:{fid}"
        have = out.get(slug)
        if have:                      # a second committee, or NJ's primary and general ids
            if ref not in have["filer_refs"]:
                have["filer_refs"].append(ref)
            have["party"] = have["party"] or party(row.get("party"))
            continue
        out[slug] = {"state": st, "office": office, "district": str(d), "slug": slug,
                     "name": name, "party": party(row.get("party")), "election_year": int(cycle),
                     "status": "active", "committee_name": None, "filer_refs": [ref],
                     "featured": False}
    # Same surname, same seat: maybe one person under two names, maybe relatives.
    # Listed for a person to check, never merged here.
    seats = defaultdict(list)
    for r in out.values():
        seats[(r["office"], r["district"], (_name_words(r["name"]) or [""])[-1])].append(r["name"])
    stats["offices_skipped"] = ", ".join(f"{k} ({n})" for k, n in sorted(offices_skipped.items()))
    stats["also_missing"] = sorted(missing)
    used = {ref.split(":", 1)[1] for r in out.values() for ref in r["filer_refs"]}
    stats["also_skipped"] = [f"{fid}: {filed[fid]}" for fid in sorted(filed) if fid not in used]
    stats["review"] = [f"{o} {d}: {' / '.join(ns)}" for (o, d, _), ns in sorted(seats.items())
                       if len(ns) > 1]
    return list(out.values()), stats


def sync_state(st, entry, candidates, dry_run=False, report=None, log=print, raising=None):
    rows, stats = build(st, entry, candidates, raising)
    live = rest.get_all(f"cf_candidates?state=eq.{st}&select=id,slug,office,filer_refs&order=id")
    by_slug = {r["slug"]: r for r in live}
    by_ref = {(r["office"], ref): r for r in live for ref in r.get("filer_refs") or []}
    for row in rows:                  # a renamed candidate keeps their page
        if row["slug"] not in by_slug:
            hit = next((by_ref[(row["office"], f)] for f in row["filer_refs"]
                        if (row["office"], f) in by_ref), None)
            if hit:
                row["slug"] = hit["slug"]
    claimed = {ref: r["slug"] for r in live for ref in r.get("filer_refs") or []}
    drop_conflicting_refs(rows, claimed, stats, log)
    inserts, updates = [], []
    for row in rows:
        cur = by_slug.get(row["slug"])
        if cur is None:
            inserts.append(row)
            continue
        refs = list(cur.get("filer_refs") or [])
        missing = [f for f in row["filer_refs"] if f not in refs]
        if missing:
            updates.append((cur["id"], {"filer_refs": refs + missing}))
    log(f"   registry roster: {len(rows)} candidates, {len(inserts)} new, {len(updates)} updated"
        f"{' (dry run)' if dry_run else ''}; skipped {stats['other_year']} other years, "
        f"{stats['other_office']} other offices, {stats['no_district']} without a district, "
        f"{stats['no_name_or_id']} without a name or id, {stats['no_money']} with no money raised, "
        f"{stats['not_running']} listed as not running")
    if stats["also_missing"]:
        log(f"   registry roster: also_running ids not in the filings: {', '.join(stats['also_missing'])}")
    for line in stats["also_skipped"]:
        log(f"   registry roster: also_running but not usable as filed: {line}")
    for line in stats["review"]:
        log(f"   registry roster: same surname, check: {line}")
    if dry_run:
        log(f"   registry roster: offices of this year's other filers: {stats['offices_skipped']}")
        for r in sorted(rows, key=lambda r: (r["office"], int(r["district"]), r["name"])):
            log(f"   candidate | {r['office']} {r['district']} | {r['name']} | {r['party']} | {' '.join(r['filer_refs'])}")
    if report:
        path = Path(report).with_name(f"roster-{st}.csv")
        with open(path, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["office", "district", "name", "party", "slug", "filer_refs"],
                               extrasaction="ignore")
            w.writeheader()
            w.writerows(dict(r, filer_refs=" ".join(r["filer_refs"])) for r in rows)
    if not dry_run:
        for i in range(0, len(inserts), 200):
            rest.upsert("cf_candidates", inserts[i:i + 200], conflict="slug", resolution="ignore")
        patch_rows(updates)
    return rows
