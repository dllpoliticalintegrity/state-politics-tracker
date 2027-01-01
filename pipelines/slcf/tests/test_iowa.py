"""Iowa: a report PDF is downloaded and read once (iowa_pdf_cache), and a run
from what was kept writes the same rows. No network.
Run: python3 tests/test_iowa.py"""
import csv
import gzip
import tempfile
from pathlib import Path

from _harness import patched, run
from src.pipeline.parsers import iowa as parser
from src.pipeline.scrapers import iowa as scraper

NAME = "9680_DR2_Summary_09-25-2026T21.00.07.922.pdf"
SUMMARY = [
    [["Sand for Iowa", None, "Status: Filed", None],
     ["Committee Type: Governor", None, "Statutory Due Date", "x"],
     ["Committee Code: 9680", None, "Postmark Date", ""],
     ["Report Date: 2026", "Candidate Name: Sand, Rob", None, None]],
    [["Schedule F1: Loans Received Total", "$500.00"]],
]
LOANS = [["Date\nIncurred", "Name & Address", "Relationship", "Loan Amount", "x", "x", "x"],
         ["09/01/2026", "Sand, Rob\n1 Main St\nDecorah, IA 52101", "Self", "$500.00", "", "", ""]]


class Page:
    def __init__(self, tables):
        self.tables = tables

    def extract_tables(self):
        return self.tables

    def close(self):
        pass


class Pdf:
    pages = [Page(SUMMARY), Page([LOANS])]

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


def outputs(clean):
    return {p.name: list(csv.reader(gzip.open(p, "rt", encoding="utf-8")))
            for p in sorted(clean.glob("*.gz"))}


def test_a_second_run_needs_no_pdf_and_writes_the_same_rows():
    opened = []

    def open_pdf(path):
        opened.append(Path(path).name)
        return Pdf()

    with tempfile.TemporaryDirectory() as d:
        raw, clean = Path(d) / "raw", Path(d) / "clean"
        raw.mkdir(), clean.mkdir()
        (raw / NAME).write_bytes(b"%PDF")
        with open(raw / "search_contributions_2026.csv", "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=scraper.SEARCH_COLS, restval="")
            w.writeheader()
            w.writerow({"transactionId": "1", "date": "2026-09-02", "transactionType": "CON",
                        "kind": "Individual", "amount": "25", "primaryCommitteeCode": "9680",
                        "primaryName": "Sand for Iowa", "secondaryName": "Ann Lee"})
        with open(Path(d) / "manifest.csv", "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=scraper.MANIFEST_COLS, restval="")
            w.writeheader()
            w.writerow({"filename": NAME, "period_year": "2026", "committee_code": "9680"})
        lines = [("con", "2026-09-02", 2500, ["Lee, Ann ", "Ames, IA 50010"])]
        with patched(parser, "RAW_DIR", raw), patched(parser, "CLEAN_DIR", clean), \
                patched(parser, "MANIFEST", Path(d) / "manifest.csv"), \
                patched(parser.pdf_cache, "ROOT", Path(d) / "cache"), \
                patched(parser.pdfplumber, "open", open_pdf):
            with patched(parser, "filed_records", lambda p: lines):
                parser.run()
            first = outputs(clean)
            (raw / NAME).unlink()
            with patched(parser, "filed_records", lambda p: 1 / 0):
                parser.run()
            assert outputs(clean) == first
    assert opened == [NAME]
    gifts = first["contributions.csv.gz"]
    assert len(gifts) == 3, gifts                       # header, the gift, the loan
    assert any("50010" in row for row in gifts), gifts  # the address as filed
    assert len(first["committees.csv.gz"]) == 2


def test_the_scraper_skips_a_report_already_read():
    other = NAME.replace("9680", "9681")
    index = [{"fileName": n, "fileUrl": "u/" + n, "periodYear": 2026, "id": i}
             for i, n in enumerate((NAME, other))]
    fetched = []

    def download(_session, _url, dest, _log):
        fetched.append(dest.name)
        dest.write_bytes(b"%PDF")
        return True

    with tempfile.TemporaryDirectory() as d:
        with patched(scraper, "RAW_DIR", Path(d)), \
                patched(scraper, "MANIFEST", Path(d) / "manifest.csv"), \
                patched(scraper.pdf_cache, "ROOT", Path(d) / "cache"), \
                patched(scraper, "fetch_index", lambda s: index), \
                patched(scraper, "run_search", lambda *a: 1), \
                patched(scraper, "download_pdf", download):
            for part in scraper.pdf_cache.PARTS:
                scraper.pdf_cache.save(NAME, part, [])
            scraper.run(search=True, start_year=2025)
            assert fetched == [other]
            assert set(scraper.load_manifest()) == {NAME, other}   # the parser reads both
            scraper.pdf_cache._path(NAME, "lines").unlink()        # half-read: fetch again
            scraper.run(search=True, start_year=2025)
            assert fetched == [other, NAME, other]


if __name__ == "__main__":
    run(globals())
