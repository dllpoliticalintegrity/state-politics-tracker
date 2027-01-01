"""
What parsers/iowa.py reads out of each DR-2 report PDF in --search mode, kept
between runs so a report is downloaded and read once.

A report never changes under its name: an amendment gets a new PDF with a new
timestamp in the name. Two things are kept per report, both read from the PDF
alone:
    tables  [summary-page metadata, [[schedule, table], ...] of its loans]
    lines   filed_records(): the gifts and payments as printed
Entries sit in a folder named for the code that wrote them (this file, the
parser and the two PDF libraries), so a change to any of them starts again.

finance-sync.yml carries the folder between runs and starts afresh each month.
"""

import gzip
import hashlib
import json
import shutil
from importlib import metadata
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
ROOT   = PROJECT_ROOT / "data" / "Iowa" / "pdf_cache"
PARTS  = ("tables", "lines")


def _version() -> str:
    h = hashlib.sha256()
    for p in (Path(__file__), Path(__file__).parent / "parsers" / "iowa.py"):
        h.update(p.read_bytes())
    for lib in ("pdfplumber", "pypdfium2"):
        try:
            h.update(f"{lib}={metadata.version(lib)}".encode())
        except metadata.PackageNotFoundError:
            h.update(f"{lib}=none".encode())
    return h.hexdigest()[:16]


VERSION = _version()


def _path(filename: str, part: str) -> Path:
    return ROOT / VERSION / f"{filename}.{part}.json.gz"


def has(filename: str) -> bool:
    """Whether everything the parser needs from this report is kept."""
    return all(_path(filename, part).exists() for part in PARTS)


def load(filename: str, part: str):
    """The kept value, or None when there is none or it can't be read."""
    try:
        with gzip.open(_path(filename, part), "rt", encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, EOFError, ValueError):
        _path(filename, part).unlink(missing_ok=True)
        return None


def save(filename: str, part: str, value) -> None:
    path = _path(filename, part)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=5) as f:
        json.dump(value, f, ensure_ascii=False, separators=(",", ":"))
    tmp.replace(path)


def drop_old_versions() -> None:
    for d in ROOT.glob("*"):
        if d.is_dir() and d.name != VERSION:
            shutil.rmtree(d)


def clear() -> None:
    shutil.rmtree(ROOT, ignore_errors=True)
