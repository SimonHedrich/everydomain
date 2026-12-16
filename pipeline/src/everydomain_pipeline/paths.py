"""Filesystem locations shared by all pipeline steps.

All paths are derived from this file's location, so the pipeline works from any working
directory.
"""

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
"""Root of the git repository."""

RAW_DIR = REPO_ROOT / "data" / "raw"
"""Raw downloads and fetch caches (git-ignored, re-fetchable)."""

INTERIM_DIR = REPO_ROOT / "data" / "interim"
"""Each source parsed into clean JSON (git-ignored, rebuilt by the pipeline)."""

OUT_DIR = REPO_ROOT / "data" / "out"
"""Built dataset the site reads (committed)."""

HISTORY_DIR = REPO_ROOT / "data" / "history"
"""Per-month source totals kept over time (committed; growth is computed from it)."""
