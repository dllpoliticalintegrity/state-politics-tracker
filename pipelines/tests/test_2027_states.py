"""The 2027 states' loader pieces: registry rosters, amended reports, shared
names. No network: python3 -m unittest discover -s pipelines/tests"""

import csv
import gzip
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

PIPELINES = Path(__file__).resolve().parents[1]
for p in (PIPELINES / "slcf", PIPELINES / "slcf" / "src" / "pipeline", PIPELINES / "load"):
    sys.path.insert(0, str(p))

import load_cf  # noqa: E402
import mapping  # noqa: E402
import rest  # noqa: E402
import roster_registry  # noqa: E402
from src.pipeline.parsers import louisiana, new_jersey, virginia  # noqa: E402

STATES = json.loads((PIPELINES / "states.json").read_text())["states"]


def cand(name, office, district, fid, year="2027", party="Democratic"):
    return {"candidate_name": name, "office": office, "district": district,
            "state_filer_id": fid, "election_year": year, "party": party}


class RegistryRosterTest(unittest.TestCase):
    def test_virginia_rows(self):
        rows, stats = roster_registry.build("va", STATES["va"], [
            cand("Mrs. Sara Johnson Ward", "Member House of Delegates", "House District 12", "CC-1"),
            cand("SARA WARD", "House of Delegates", "12", "CC-2"),
            cand("Jo Roe", "Member Senate of Virginia", "40", "CC-3", party="Republican"),
            cand("Out Range", "Member Senate of Virginia", "41", "CC-4"),
            cand("No Seat", "Member House of Delegates", "", "CC-5"),
            cand("Old Race", "Member House of Delegates", "3", "CC-6", year="2025"),
            cand("A Sheriff", "Sheriff", "", "CC-7")])
        self.assertEqual([r["slug"] for r in rows], ["sara-ward-va-hd12", "jo-roe-va-sd40"])
        self.assertEqual(rows[0]["filer_refs"], ["va:CC-1", "va:CC-2"])
        self.assertEqual((rows[0]["name"], rows[0]["party"], rows[0]["election_year"]),
                         ("Sara Johnson Ward", "Democrat", 2027))
        self.assertEqual((stats["no_district"], stats["other_year"], stats["other_office"]), (2, 1, 1))

    def test_people_marked_not_running_are_left_out(self):
        conf = dict(STATES["va"], registry_roster=dict(STATES["va"]["registry_roster"], not_running=["CC-9"]))
        rows, stats = roster_registry.build("va", conf, [
            cand("Al Gone", "Member Senate of Virginia", "10", "CC-9"),
            cand("Jo Roe Jr.", "Member Senate of Virginia", "10", "CC-3"),
            cand("Al Doe Jr.", "Member Senate of Virginia", "10", "CC-4")])
        self.assertEqual([r["name"] for r in rows], ["Jo Roe Jr.", "Al Doe Jr."])
        self.assertEqual((stats["not_running"], stats["review"]), (1, []))

    def test_needs_money_leaves_out_dormant_committees(self):
        rows, stats = roster_registry.build("va", STATES["va"], [
            cand("Jo Roe", "Member Senate of Virginia", "10", "CC-3"),
            cand("Al Doe", "Member Senate of Virginia", "10", "CC-4")], raising={"CC-3"})
        self.assertEqual([r["name"] for r in rows], ["Jo Roe"])
        self.assertEqual(stats["no_money"], 1)

    def test_also_running_and_moved_seats(self):
        conf = dict(STATES["va"], registry_roster=dict(
            STATES["va"]["registry_roster"], also_running=["CC-3", "CC-8"], offices={"CC-5": "state-senate"}))
        rows, stats = roster_registry.build("va", conf, iter([    # the loader passes a generator
            cand("Jo Roe", "Member Senate of Virginia", "10", "CC-3", year="2023"),
            cand("Old Race", "Member Senate of Virginia", "10", "CC-4", year="2023"),
            cand("AL DOE IV", "Member House of Delegates", "26", "CC-5")]), raising={"CC-5"})
        self.assertEqual([(r["name"], r["slug"]) for r in rows],
                         [("Jo Roe", "jo-roe-va-sd10"), ("Al Doe IV", "al-doe-va-sd26")])
        conf = dict(STATES["va"], registry_roster=dict(
            STATES["va"]["registry_roster"], also_running=["CC-6"], offices={"CC-6": "state-house 90"},
            names={"CC-6": "Jay Roe"}))
        rows, _ = roster_registry.build("va", conf, [cand('James Jay" Roe"', "0.00", "", "CC-6", year="2025"),
                                                     cand("Sam Poe", "HD", "95", "CC-7")])
        self.assertEqual([r["slug"] for r in rows], ["jay-roe-va-hd90", "sam-poe-va-hd95"])
        self.assertEqual(stats["also_missing"], ["CC-8"])

    def test_raising_filers_counts_money_since_the_cutoff(self):
        gifts = [{"state_filer_id": "a", "date": "2026-02-01", "amount": "5"},
                 {"state_filer_id": "b", "date": "2025-12-31", "amount": "5"},
                 {"state_filer_id": "c", "date": "2026-02-01", "amount": "5"},
                 {"state_filer_id": "c", "date": "2026-02-02", "amount": "-5"}]
        with mock.patch.object(load_cf, "open_table", return_value=gifts):
            self.assertEqual(load_cf.raising_filers(None, "2026-01-01"), {"a"})

    def test_new_jersey_primary_and_general_ids_are_one_candidate(self):
        rows, _ = roster_registry.build("nj", STATES["nj"], [
            cand("ANTHONY M BUCCO", "STATE SENATE", "25", "1", party="REPUBLICAN"),
            cand("ANTHONY M BUCCO", "STATE SENATE", "25", "2", party="REPUBLICAN"),
            cand("A MAYOR", "MAYOR", "", "3")])
        self.assertEqual([(r["name"], r["filer_refs"]) for r in rows], [("Anthony M Bucco", ["nj:1", "nj:2"])])

    def test_existing_rows_only_gain_refs(self):
        live = [{"id": "x", "slug": "jo-roe-va-sd4", "office": "state-senate", "filer_refs": []}]
        with mock.patch.object(rest, "get_all", return_value=live), \
                mock.patch.object(rest, "upsert") as up, \
                mock.patch.object(roster_registry, "patch_rows") as patch:
            roster_registry.sync_state("va", STATES["va"], [
                cand("Jo Roe", "Member Senate of Virginia", "4", "CC-3")], log=lambda *_: None)
        up.assert_not_called()
        patch.assert_called_once_with([("x", {"filer_refs": ["va:CC-3"]})])


class AmendedReportsTest(unittest.TestCase):
    def test_virginia_keeps_the_last_amendment_of_a_period(self):
        periods, reg = {}, {}
        def file(rid, amended, n, end="06/30/2026"):
            reg[rid] = {"superseded": ""}
            virginia.note_amendment(periods, {"StartDate": "01/01/2026", "EndDate": end,
                                              "IsAmendment": str(amended), "AmendmentCount": str(n)}, rid, "CC-1")
        file("10", False, 0), file("11", True, 1), file("12", True, 2)
        file("13", False, 0, "12/31/2026"), file("14", False, 0, "12/31/2026")   # no amendment: both stay
        self.assertEqual(virginia.mark_superseded(reg, periods), 2)
        self.assertEqual([k for k, v in reg.items() if v["superseded"]], ["10", "11"])

    def test_louisiana_amended_copies_count_once_in_every_table(self):
        gift = {"state_filer_id": "7", "contributor_name": "JANE DOE", "contributor_type": "IND",
                "amount": "100", "date": "2026-02-01", "transaction_type": "CONTRIB"}
        pay = {"state_filer_id": "7", "payee_name": "ACME", "purpose": "SIGNS", "amount": "40", "date": "2026-02-02"}
        tables = {"contributions": [dict(gift, filing_id="LA-99999"), dict(gift, filing_id="LA-100001"),
                                    dict(gift, filing_id="LA-100001")],
                  "expenditures": [dict(pay, filing_id="LA-99999"), dict(pay, filing_id="LA-100001")]}

        class Reader(list):
            fieldnames = ["state_filer_id"]
        with mock.patch.object(load_cf, "open_table",
                               side_effect=lambda d, t: Reader(tables[t]) if t in tables else None):
            rows = list(load_cf.rows_for_state("la", STATES["la"], None, {"la:7": ("id", "a")}))
        # Two identical gifts on the latest report are two gifts.
        self.assertEqual([t for t, _, _ in rows], ["cf_contributions"] * 2 + ["cf_expenditures"])

    def test_since_by_filer_starts_one_filer_later(self):
        gift = {"contributor_name": "JANE DOE", "contributor_type": "INDIVIDUAL", "amount": "100",
                "transaction_type": "CONTRIB"}
        rows_in = [dict(gift, state_filer_id=f, date=d) for f in ("HARMON,MIKE", "BALL,ALLISON")
                   for d in ("2025-11-26", "2026-11-01")]

        class Reader(list):
            fieldnames = ["state_filer_id"]
        refs = {load_cf.ref_key("ky", "HARMON,MIKE"): ("1", "harmon"),
                load_cf.ref_key("ky", "BALL,ALLISON"): ("2", "ball")}
        with mock.patch.object(load_cf, "open_table",
                               side_effect=lambda d, t: Reader(rows_in if t == "contributions" else [])):
            slugs = [slug for _, slug, _ in load_cf.rows_for_state("ky", STATES["ky"], None, refs)]
        self.assertEqual(sorted(slugs), ["ball", "ball", "harmon"])

    def test_skip_types_prefix(self):
        skips = {"other receipt*", "interest"}
        self.assertTrue(load_cf.is_skipped("Other Receipt: refund", skips))
        self.assertTrue(load_cf.is_skipped("Interest", skips))
        self.assertFalse(load_cf.is_skipped("Contribution", skips))


class SharedNamesTest(unittest.TestCase):
    def test_new_jersey_names_two_filers_share(self):
        def e(name, office, loc):
            return {"name": name, "office_cmte": office, "location": loc, "election_year": "2027"}
        shared = new_jersey.shared_names({
            "1": e("ROE, JO", "STATE SENATE", "1ST LEGISLATIVE DISTRICT"),
            "2": e("ROE, JO", "STATE SENATE", "1ST LEGISLATIVE DISTRICT"),
            "3": e("DOE, AL", "STATE ASSEMBLY", "2ND LEGISLATIVE DISTRICT"),
            "4": e("DOE, AL", "MAYOR", "TRENTON")})
        self.assertEqual(shared, {("DOE, AL", "2027")})

    def test_virginia_small_gifts_come_from_the_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            raw, clean = Path(tmp, "raw"), Path(tmp, "cleaned")
            (raw / "2026_07").mkdir(parents=True), clean.mkdir()
            def put(name, *lines):
                (raw / "2026_07" / name).write_text("\n".join(lines) + "\n")
            put("Report.csv", "ReportId,CommitteeCode,CommitteeName,CommitteeType,CandidateName,OfficeSought,District,"
                "ElectionCycle,IsAmendment,AmendmentCount,StartDate,EndDate",
                "1,CC-1,Friends of Jo,Candidate Campaign Committee,Jo Roe,Member House of Delegates,3,11/2027,False,0,"
                "01/01/2026,06/30/2026")
            put("ScheduleA.csv", "ReportId,FirstName,LastOrCompanyName,IsIndividual,TransactionDate,Amount",
                "1,Al,Doe,True,03/01/2026,500.00")
            put("ScheduleG.csv", "ReportId,AllContributionsTotal,ScheduleDTotal,UnItemizedTotal,UnItemizedInKindTotal",
                "1,575.00,.00,75.00,.00")
            with mock.patch.object(virginia, "RAW_DIR", raw), mock.patch.object(virginia, "CLEAN_DIR", clean):
                virginia.run()
            with gzip.open(clean / "contributions.csv.gz", "rt") as f:
                rows = list(csv.DictReader(f))
        self.assertEqual([(r["amount"], r["date"], r["state_filer_id"]) for r in rows],
                         [("500.00", "2026-03-01", "CC-1"), ("75.00", "2026-06-30", "CC-1")])
        table, rec = mapping.to_cf("contributions", rows[1], ["individual"], unitemized=STATES["va"]["unitemized"])
        self.assertEqual((table, rec["contributor_last_name"], rec["contributor_type"]),
                         ("cf_contributions", "Unitemized (small-dollar) contributions", None))

    def test_louisiana_other_receipts_are_not_gifts(self):
        def kind(desc, amount="10.00", typed="CONTRIB"):
            return louisiana.contribution_type({"ContributionType": typed, "ContributionDescription": desc,
                                                "ContributionAmt": amount})
        for desc in ("Interest Earned On CD Investments", "Refund on Travel Expense", "Void Check", "Dividend Income"):
            self.assertEqual(kind(desc), "OTHER", desc)
        for desc in ("", "Ticket Sales", "Campaign Contribution"):
            self.assertEqual(kind(desc), "CONTRIB", desc)
        self.assertEqual(kind("Returned Contribution", "-500.00"), "CONTRIB")
        self.assertEqual(kind("Refund of Contribution", "-500.00"), "CONTRIB")
        self.assertEqual(kind("Interest", typed="IN-KIND"), "IN-KIND")
        self.assertTrue(load_cf.is_skipped("OTHER", STATES["la"]["skip_types"]["contributions"]))

    def test_new_jersey_gifts_go_to_the_filer_named_on_the_row(self):
        # Paul Sarlo files for the Senate and for mayor under one name.
        with tempfile.TemporaryDirectory() as tmp:
            raw, clean = Path(tmp, "raw"), Path(tmp, "cleaned")
            raw.mkdir(), clean.mkdir()
            (raw / "entities_2027.csv").write_text(
                "eid,entity_kind,name,location,office_cmte,party,election_type,election_year\n"
                '1,candidate,"ROE, JO",TRENTON,MAYOR,DEMOCRAT,PRIMARY,2027\n'
                '2,candidate,"ROE, JO",1ST LEGISLATIVE DISTRICT,STATE SENATE,DEMOCRAT,PRIMARY,2027\n')
            (raw / "contributions_2027.csv").write_text(
                "entity_name,election_year,contributor,date,amount,eid,contributor_type,contribution_type\n"
                '"ROE, JO",2027,A,2024-02-01T00:00:00,100,2\n'
                '"ROE, JO",2027,B,2024-02-01T00:00:00,50,1\n'
                '"ROE, JO",2027,C,2024-02-01T00:00:00,25,\n'
                '"ROE, JO",2027,BANK,2024-02-01T00:00:00,9,2,INTEREST,MONETARY\n')
            with mock.patch.object(new_jersey, "RAW_DIR", raw), mock.patch.object(new_jersey, "CLEAN_DIR", clean):
                new_jersey.run()
            with gzip.open(clean / "contributions.csv.gz", "rt") as f:
                got = [(r["amount"], r["state_filer_id"], r["office"], r["transaction_type"]) for r in csv.DictReader(f)]
        self.assertEqual([g[:2] for g in got], [("100", "2"), ("50", "1"), ("25", ""), ("9", "2")])
        self.assertTrue(load_cf.is_skipped(got[3][3], STATES["nj"]["skip_types"]["contributions"]))
        self.assertEqual([g[2] for g in got[:2]], ["STATE SENATE", "MAYOR"])


class LargeContributionNoticeTest(unittest.TestCase):
    def test_virginia_counts_a_notice_and_its_regular_report_once(self):
        gift = {"state_filer_id": "CC-1", "contributor_name": "Dominion PAC", "amount": "250000", "date": "2026-01-02"}
        rows = [dict(gift, filing_id="10"), dict(gift, filing_id="20"),
                dict(gift, filing_id="30", superseded="1"),
                dict(gift, filing_id="20", contributor_name="Jo Roe", amount="5")]
        self.assertTrue(STATES["va"]["rereports"])
        with mock.patch.object(load_cf, "open_table", return_value=rows):
            latest = load_cf.rereport_latest(None, {"va:cc-1": ("x", "s")}, "va")
        self.assertEqual(list(latest.values()), ["20"])


class DryRunOnlyTest(unittest.TestCase):
    def test_new_states_cannot_load_yet(self):
        for st in ("la", "va"):
            self.assertIs(STATES[st]["nightly"], False, st)
        self.assertNotIn("dry_run_only", STATES["nj"])


if __name__ == "__main__":
    unittest.main()
