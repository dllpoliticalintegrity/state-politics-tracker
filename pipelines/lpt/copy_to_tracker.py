#!/usr/bin/env python3
"""
Copy one state from the Local Politics Tracker (LPT) into the tracker:
candidates, contributions, expenditures and governor polls.

    python3 pipelines/lpt/copy_to_tracker.py --state or [--dry-run]

For a state whose own scrape is not complete yet (Oregon: ORESTAR's bot
defense), so its pages can read the tracker like every other state. LPT's
data has been frozen since October 2026, so one run is enough; a second run
updates the same rows and adds nothing. finance-sync.yml runs it for a state
with "from_lpt": true in states.json (run_state.py).

Rows are stored with source = 'lpt', which the SLCF loader's prune never
touches. BEFORE the state's own scrape is first loaded those rows must be
deleted and "from_lpt" removed, or every gift counts twice; load_cf.py refuses
to load a from_lpt state for that reason.

Money comes from LPT's *_attributed views, the ones its own totals use: they
leave out other receipts, transfers that don't count as spending, and rows of
a candidate's other committees.

A candidate keeps LPT's slug, so the state's addresses and the results in
src/states/legislativeResults.ts don't change. One the tracker already has
(same committee id) is never duplicated or overwritten: only blank photo,
party and committee fields are filled.

Every candidate's rows and dollars are read back at the end and compared with
LPT's own totals; any difference fails the run.
"""

import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib import parse

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "load"))
import mapping  # noqa: E402
import rest  # noqa: E402
import roster  # noqa: E402

SOURCE = "lpt"
CYCLE = 2026
BATCH = 1000
# src/hooks/useCandidates.ts UNITEMIZED_LABEL: keeps the lump sums of small
# gifts out of the top-donor lists.
UNITEMIZED_LABEL = "Unitemized (small-dollar) contributions"
OFFICES = {"state-representative": "state-house"}
PHOTO_FIELDS = ("photo_url", "photo_url_large", "photo_url_medium", "photo_url_thumb")
# The site averages the most recent polls (src/lib/lpt.ts POLL_AVERAGE_WINDOW).
POLL_WINDOW = 5
NOT_A_CANDIDATE = re.compile(r"^(undecided|other|someone else|none|refused|don'?t know|unsure)", re.I)


# ─── LPT reads (publishable key, public tables) ───────────────────────────

def lpt(path, body=None):
    headers = {"apikey": roster.LPT_KEY, "Content-Type": "application/json"}
    data = json.dumps(body).encode() if body is not None else None
    return json.loads(rest.http(f"{roster.LPT_URL}/rest/v1/{path}", data=data, headers=headers))


def lpt_rows(view, id_col, candidate_ids):
    """Every row of a view for these candidates, paged on its id."""
    rows = []
    for i in range(0, len(candidate_ids), 20):
        chunk, last = parse.quote(",".join(candidate_ids[i:i + 20])), None
        while True:
            after = f"&{id_col}=gt.{last}" if last else ""
            page = lpt(f"{view}?candidate_id=in.({chunk}){after}&order={id_col}.asc&limit={BATCH}")
            rows += page
            if len(page) < BATCH:
                break
            last = page[-1][id_col]
    return rows


# ─── Mapping (pure) ───────────────────────────────────────────────────────

def party(raw):
    """A fusion nomination ("Libertarian, Republican") takes the major party,
    as src/lib/lpt.ts normalizeParty does."""
    parts = [p.strip() for p in (raw or "").split(",") if p.strip()]
    major = next((p for p in parts if re.match(r"democrat|republican", p, re.I)), None)
    return roster.party(major or (parts[0] if parts else None))


def candidate_row(st, c):
    """A cf_candidates row from a hub_candidates row. Only a real committee
    number becomes a ref: LPT also stores ids of its own making
    ("or-sos-filings:...") for people without a committee."""
    fid = c.get("state_filer_id") or ""
    return {
        "state": st, "slug": c["slug"], "name": c["name"],
        "office": OFFICES.get(c["office"], c["office"]),
        "district": str(c["district"]) if c.get("district") else None,
        "party": party(c.get("party")), "status": c["status"],
        "election_year": c["election_year"], "committee_name": c.get("committee_name"),
        "filer_refs": [f"{st}:{fid}"] if fid.isdigit() else [],
        "featured": bool(c.get("featured")), "website": c.get("website"),
        **{f: c.get(f) for f in PHOTO_FIELDS},
    }


def contribution_row(r, candidate_id, committee_id):
    # hub_contributor_type(): the split the state's pages showed on LPT.
    kind, ctype = r.get("contributor_kind"), r.get("contributor_type")
    person = kind in ("individual", "self") or (kind is None and ctype in ("Individual", "Self-funding"))
    if r.get("contributor_type_raw") == "Unitemized":
        last, first = UNITEMIZED_LABEL, None
    else:
        last, first = mapping.split_name(r.get("contributor_name"), person)
    return {
        "candidate_id": candidate_id, "committee_id": committee_id,
        "source": SOURCE, "source_txn_id": r["source_txn_id"], "cycle": str(CYCLE),
        "contributor_type": "INDIVIDUAL" if person else "ENTITY",
        "contributor_last_name": last, "contributor_first_name": first,
        "employer": mapping.text(r.get("contributor_employer")),
        "occupation": mapping.text(r.get("contributor_occupation")),
        "amount": r["amount"], "contribution_date": r["contribution_date"],
        "city": mapping.text(r.get("contributor_city")),
        "state": mapping.text(r.get("contributor_state")),
        "zip": mapping.text(r.get("contributor_zip")),
        "source_form_type": "INKIND" if mapping.is_inkind(r.get("contribution_type")) else None,
    }


def expenditure_row(r, candidate_id, committee_id):
    return {
        "candidate_id": candidate_id, "committee_id": committee_id,
        "source": SOURCE, "source_txn_id": r["source_txn_id"], "cycle": str(CYCLE),
        "payee_last_name": mapping.text(r.get("payee_name")),
        "payee_city": mapping.text(r.get("payee_city")),
        "payee_state": mapping.text(r.get("payee_state")),
        "payee_zip": mapping.text(r.get("payee_zip")),
        "amount": r["amount"], "expenditure_date": r["expenditure_date"],
        "category": mapping.text(r.get("category")), "description": mapping.text(r.get("purpose")),
    }


def poll_rows(polls, race_id):
    return [{
        "race_id": race_id, "candidate_name": x["label"], "candidate_party": party(x.get("party")),
        "pct": x["pct"], "pollster": p["source"], "field_end": p["poll_date"],
        "sample_size": p.get("sample_size"), "sample_kind": p.get("sample_type"),
        "source": SOURCE, "source_url": p.get("source_url"), "matchup": p.get("matchup") or "general",
    } for p in polls if p.get("poll_date") for x in p.get("results") or []
        if x.get("pct") is not None and not NOT_A_CANDIDATE.match(x["label"].strip())]


def poll_average(rows, race_id, source_url, now):
    """The race_polling row: each candidate's mean over the newest polls, as
    buildPollingBundle (src/lib/lpt.ts) worked it out on the page."""
    newest = sorted({(r["field_end"], r["pollster"]) for r in rows}, reverse=True)[:POLL_WINDOW]
    if not newest:
        return None
    shares, parties = defaultdict(list), {}
    for r in rows:
        if (r["field_end"], r["pollster"]) in newest:
            shares[r["candidate_name"]].append(float(r["pct"]))
            parties[r["candidate_name"]] = r["candidate_party"]
    ranked = sorted(((n, round(sum(v) / len(v) + 1e-9, 1)) for n, v in shares.items()),
                    key=lambda t: -t[1])
    out = {
        "race_id": race_id, "source": SOURCE, "source_url": source_url,
        "last_updated": now, "as_of": newest[0][0], "poll_count": len(newest),
        "raw_data": {"all_candidates": [{"name": n, "avg_pct": a} for n, a in ranked]},
    }
    for side, (n, a) in zip("ab", ranked):
        out.update({f"candidate_{side}_name": n, f"candidate_{side}_party": parties[n],
                    f"candidate_{side}_pct": a})
    if len(ranked) > 1:
        diff = round(ranked[0][1] - ranked[1][1], 1)
        out["spread"] = f"{ranked[0][0].split()[-1]} +{diff}" if diff else "Tie"
    return out


# ─── Tracker reads and writes ─────────────────────────────────────────────

def tracker_candidates(st):
    return rest.get_all(f"cf_candidates?state=eq.{st}&select=id,slug,office,party,committee_name,"
                        f"filer_refs,{','.join(PHOTO_FIELDS)}&order=id")


def match(row, live):
    """The tracker's row for a candidate: same committee and office, else same slug."""
    for c in live:
        if c["office"] == row["office"] and set(c.get("filer_refs") or []) & set(row["filer_refs"]):
            return c
    return next((c for c in live if c["slug"] == row["slug"]), None)


def copy_polls(st, state_name, dry_run):
    polls = lpt("rpc/hub_race_polls", {"p_state": st, "p_slug": f"governor-{CYCLE}"}).get("polls") or []
    print(f"   {len(polls)} governor polls")
    if dry_run or not polls:
        return
    slug = f"{state_name.lower().replace(' ', '-')}-governor-{CYCLE}"
    rest.upsert("races", [{"slug": slug, "year": CYCLE, "state": state_name, "district": "Governor",
                           "featured": False}], conflict="slug", resolution="ignore")
    race_id = rest.get_all(f"races?slug=eq.{slug}&select=race_id&order=race_id")[0]["race_id"]
    rows = poll_rows(polls, race_id)
    average = poll_average(rows, race_id, f"https://statemoney.us/{st}/races/governor-{CYCLE}",
                           datetime.now(timezone.utc).isoformat())
    for table, new in (("race_polls", rows), ("race_polling", [average] if average else [])):
        rest.delete(f"{table}?race_id=eq.{race_id}&source=eq.{SOURCE}")      # our own rows only
        rest.upsert(table, new, conflict="id")


def copy_state(st, state_name, dry_run=False):
    cands = [c for c in lpt("rpc/hub_candidates", {"p_state": st}) if c["election_year"] == CYCLE]
    if len(cands) >= 1000:
        raise SystemExit(f"{st}: {len(cands)} candidates reach the API's row cap; page this read")
    want = {t["candidate_id"]: t for t in lpt("rpc/hub_race_totals", {"p_state": st})}
    rows = {c["id"]: candidate_row(st, c) for c in cands}

    live = tracker_candidates(st)
    found = {i: match(r, live) for i, r in rows.items()}
    new = [r for i, r in rows.items() if not found[i]]
    patches = []
    for i, cur in found.items():
        if cur:
            blank = {f: rows[i][f] for f in (*PHOTO_FIELDS, "party", "committee_name")
                     if rows[i][f] and not cur.get(f)}
            if blank:
                patches.append((cur["id"], blank))
    print(f"   {len(rows)} candidates: {len(new)} new, {len(rows) - len(new)} already in the "
          f"tracker ({len(patches)} with blanks to fill)", flush=True)
    if not dry_run:
        rest.upsert("cf_candidates", new, conflict="slug", resolution="ignore")
        roster.patch_rows(patches)
        live = tracker_candidates(st)
        found = {i: match(r, live) for i, r in rows.items()}
        missing = [rows[i]["slug"] for i, cur in found.items() if not cur]
        if missing:      # slug taken by another state's candidate
            raise SystemExit(f"{st}: not inserted: {missing}")

    def copy(view, id_col, to_row, table, total):
        got = lpt_rows(view, id_col, list(rows))
        sums = defaultdict(lambda: [0, 0])
        for r in got:
            sums[r["candidate_id"]][0] += 1
            sums[r["candidate_id"]][1] += round(r["amount"] * 100)
        check(st, {i: sums[i][1] for i in rows},
              {i: round(want.get(i, {}).get(total, 0) * 100) for i in rows}, rows, f"LPT {total}")
        print(f"   {table}: {len(got):,} rows, ${sum(s[1] for s in sums.values()) / 100:,.2f}", flush=True)
        if dry_run:
            return
        out = [to_row(r, found[r["candidate_id"]]["id"],
                      next(iter(rows[r["candidate_id"]]["filer_refs"]), None)) for r in got]
        for i in range(0, len(out), BATCH):
            rest.upsert(table, out[i:i + BATCH])
        back = defaultdict(lambda: [0, 0])
        for i, cur in found.items():
            for r in rest.get_keyset(f"{table}?candidate_id=eq.{cur['id']}&source=eq.{SOURCE}"
                                     f"&select=id,amount"):
                back[i][0] += 1
                back[i][1] += round(r["amount"] * 100)
        check(st, {i: tuple(back[i]) for i in rows}, {i: tuple(sums[i]) for i in rows}, rows, table)
        print(f"   {table}: read back, every candidate matches", flush=True)

    copy("candidate_contributions_attributed", "contribution_id", contribution_row,
         "cf_contributions", "raised")
    copy("candidate_expenditures_attributed", "expenditure_id", expenditure_row,
         "cf_expenditures", "spent")
    copy_polls(st, state_name, dry_run)


def check(st, got, want, rows, what):
    bad = [f"{rows[i]['slug']}: {got[i]} != {want[i]}" for i in rows if got[i] != want[i]]
    if bad:
        raise SystemExit(f"{st}: {what} does not match for {len(bad)} candidates: {bad[:5]}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--state", required=True)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)
    st = args.state.lower()
    import load_cf
    if not load_cf.manifest_entry(st).get("from_lpt"):
        sys.exit(f"{st}: not a from_lpt state in states.json")
    names = {r["abbr"].lower(): r["name"] for r in load_cf.csv.DictReader(load_cf.STATES_CSV.open())}
    print(f"== {st}: copy from LPT{' (dry run)' if args.dry_run else ''}", flush=True)
    copy_state(st, names[st], args.dry_run)
    return 0


if __name__ == "__main__":
    sys.exit(main())
