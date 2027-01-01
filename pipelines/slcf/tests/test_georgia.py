"""Georgia: Peachfile's empty 200 answers are errors, not complete files.
No network. Run: python3 tests/test_georgia.py"""
import tempfile
from datetime import datetime
from pathlib import Path

from _harness import patched, run
from src.pipeline.scrapers import georgia as scraper


class Log:
    def __init__(self):
        self.errors = []

    def file_download_error(self, filename, error):
        self.errors.append(f"{filename}: {error}")

    def __getattr__(self, _name):
        return lambda *a, **k: None


class Session:
    """Answers each POST with the next (items, totalItems)."""
    def __init__(self, *answers):
        self.answers = list(answers)

    def post(self, *_a, **_k):
        items, total = self.answers.pop(0)
        return type("R", (), {"raise_for_status": lambda s: None,
                              "json": lambda s: {"data": {"items": items, "totalItems": total}}})()


def call(fn, *answers):
    log, session = Log(), Session(*answers)
    with tempfile.TemporaryDirectory() as d, patched(scraper, "RAW_DIR", Path(d)), \
            patched(scraper.time, "sleep", lambda s: None):
        got = fn(log, session)
        return got, log.errors, sorted(p.name for p in Path(d).iterdir())


def ie(year):
    return lambda log, s: scraper.download_independent_expenditures(log, year, s)


def test_an_empty_committee_registry_is_retried_then_an_error():
    got, errors, files = call(scraper.download_public_committees, *[([], 0)] * 4)
    assert got is None and files == []
    assert errors == ["public_committees: returned no rows"]
    got, errors, files = call(scraper.download_public_committees, ([], 0), ([{"filerEntityId": 7}], 1))
    assert got == 1 and errors == [] and files == ["public_committees.csv"]


def test_outside_spending_may_be_empty_only_for_other_years():
    year = scraper._last_general_year()
    got, errors, files = call(ie(year), *[([], 0)] * 4)
    assert got is None and files == []
    assert errors == [f"independent_expenditures_{year}.csv: returned no rows"]
    got, errors, _ = call(ie(year + 5), ([], 0))
    assert got == (f"independent_expenditures_{year + 5}.csv", 0) and errors == []


def test_a_list_cut_short_is_an_error():
    got, errors, _ = call(ie(2031), *[([{"transactionId": 1}], 3), ([], 3)] * 4)
    assert got is None
    assert errors == ["independent_expenditures_2031.csv: returned 1 of 3 rows"]


def test_last_general_year():
    assert [scraper._last_general_year(datetime(y, 1, 1)) for y in (2026, 2027, 2028, 2029)] == \
        [2024, 2026, 2026, 2028]


if __name__ == "__main__":
    run(globals())
