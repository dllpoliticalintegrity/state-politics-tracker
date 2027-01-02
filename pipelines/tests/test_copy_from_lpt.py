"""pipelines/lpt/copy_to_tracker.py: the mapping from LPT's rows to cf_*."""

import sys
import unittest
from pathlib import Path
from unittest import mock

PIPELINES = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(PIPELINES / "load"), str(PIPELINES / "lpt")]
import copy_to_tracker as copy  # noqa: E402
import load_cf  # noqa: E402


def gift(**kw):
    return {"source_txn_id": "c1:OR:a:1", "amount": 25, "contribution_date": "2026-10-10",
            "contributor_kind": "individual", "contributor_name": "Ann B. Lee Jr.",
            "contribution_type": "Cash Contribution", "contributor_type_raw": "Individual", **kw}


class CopyFromLpt(unittest.TestCase):
    def test_people_are_split_and_organisations_kept_whole(self):
        r = copy.contribution_row(gift(), "id", "or:1")
        assert (r["contributor_first_name"], r["contributor_last_name"]) == ("Ann B.", "Lee Jr.")
        assert (r["contributor_type"], r["source"], r["source_form_type"]) == ("INDIVIDUAL", "lpt", None)
        r = copy.contribution_row(gift(contributor_kind="pac", contributor_name="Local 48 Electricians PAC",
                                       contribution_type="In-Kind Contribution"), "id", "or:1")
        assert (r["contributor_type"], r["contributor_last_name"], r["source_form_type"]) == (
            "ENTITY", "Local 48 Electricians PAC", "INKIND")

    def test_lump_sums_take_the_label_the_site_hides_from_donor_lists(self):
        r = copy.contribution_row(gift(contributor_type_raw="Unitemized",
                                       contributor_name="Miscellaneous Cash Contributions $100 and under"), "id", None)
        assert (r["contributor_last_name"], r["contributor_first_name"]) == (copy.UNITEMIZED_LABEL, None)
        hook = (PIPELINES.parent / "src/hooks/useCandidates.ts").read_text()
        assert f'UNITEMIZED_LABEL = "{copy.UNITEMIZED_LABEL}"' in hook

    def test_candidates(self):
        c = {"slug": "x", "name": "X", "office": "state-representative", "district": 7, "status": "nominee",
             "election_year": 2026, "party": "Libertarian, Republican", "state_filer_id": "24777"}
        row = copy.candidate_row("or", c)
        assert (row["office"], row["district"], row["party"], row["filer_refs"]) == (
            "state-house", "7", "Republican", ["or:24777"])
        # An id LPT made up is not a committee.
        assert copy.candidate_row("or", {**c, "state_filer_id": "openstates:abc"})["filer_refs"] == []

    def test_match_prefers_the_committee_then_the_slug(self):
        live = [{"slug": "ed-diehl", "office": "governor", "filer_refs": ["or:1"]},
                {"slug": "b", "office": "governor", "filer_refs": []}]
        assert copy.match({"slug": "edwin-diehl", "office": "governor", "filer_refs": ["or:1"]}, live) is live[0]
        assert copy.match({"slug": "b", "office": "governor", "filer_refs": ["or:2"]}, live) is live[1]
        assert copy.match({"slug": "c", "office": "state-house", "filer_refs": ["or:1"]}, live) is None

    def test_poll_average(self):
        def poll(date, kotek, drazan):
            return {"source": "P", "poll_date": date, "results": [
                {"label": "Tina Kotek", "party": "Democratic", "pct": kotek},
                {"label": "Christine Drazan", "party": "Republican", "pct": drazan},
                {"label": "Undecided", "party": None, "pct": 7}]}
        rows = copy.poll_rows([poll("2026-09-30", 46, 47), poll("2026-09-15", 43, 45), poll("2026-02-13", 45, 40)], "r")
        assert len(rows) == 6 and {r["matchup"] for r in rows} == {"general"}
        avg = copy.poll_average(rows, "r", "u", "now")
        assert (avg["spread"], avg["as_of"], avg["poll_count"]) == ("Kotek +0.7", "2026-09-30", 3)
        assert avg["raw_data"]["all_candidates"][0] == {"name": "Tina Kotek", "avg_pct": 44.7}

    def test_a_copied_state_refuses_its_own_load(self):
        with mock.patch.multiple(load_cf.rest, SUPABASE_URL="http://x", KEY="k"), \
                self.assertRaisesRegex(SystemExit, "counts twice"):
            load_cf.main(["--state", "or"])


if __name__ == "__main__":
    unittest.main()
