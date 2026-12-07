"""Data pipeline for everydomain.space.

Downloads the raw sources (IANA, ICANN, registrar price lists) into ``data/raw/``, parses each
into ``data/interim/`` and builds the site dataset in ``data/out/``. Sources and their limits:
``docs/data-sources.md``.
"""

import argparse
import logging
import signal
import sys

STEPS = ("iana", "icann", "reports")


def main() -> None:
    """Entry point of the ``everydomain-pipeline`` command."""
    parser = argparse.ArgumentParser(
        prog="everydomain-pipeline",
        description="Fetch the sources and parse them into data/interim/. Safe to re-run: "
        "downloads are cached in data/raw/ and only refreshed when stale.",
    )
    parser.add_argument(
        "steps",
        nargs="*",
        metavar="step",
        help=f"steps to run: {', '.join(STEPS)} (default: all). 'reports' needs about "
        "three hours per new month because of ICANN's crawl delay; it can be "
        "interrupted and resumed.",
    )
    parser.add_argument(
        "--refresh",
        action="store_true",
        help="revalidate every cached download and retry missing reports, however fresh",
    )
    parser.add_argument(
        "--month", metavar="YYYY-MM", help="report month for 'reports' (default: newest published)"
    )
    parser.add_argument(
        "--limit",
        type=int,
        metavar="N",
        help="fetch at most N per-TLD files per step (for testing)",
    )
    parser.add_argument("-v", "--verbose", action="store_true", help="log every request")
    args = parser.parse_args()
    if unknown := set(args.steps) - set(STEPS):
        parser.error(f"unknown step(s): {', '.join(sorted(unknown))}")
    steps = args.steps or STEPS

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(message)s",
        datefmt="%H:%M:%S",
    )

    # Turn SIGTERM into a normal exit so caches are saved by ``finally`` blocks.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))

    from . import iana, icann
    from .fetch import Fetcher

    fetcher = Fetcher(refresh=args.refresh)
    if "iana" in steps:
        iana.run(fetcher, limit=args.limit)
    if "icann" in steps or "reports" in steps:
        gtlds = icann.run_gtlds(fetcher)
        if "reports" in steps:
            icann.run_reports(fetcher, gtlds, month=args.month, limit=args.limit)
