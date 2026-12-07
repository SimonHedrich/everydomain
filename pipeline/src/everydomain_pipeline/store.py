"""Reading and writing JSON files atomically and in a stable, diff-friendly format."""

import json
import os
from pathlib import Path
from typing import Any


def write_json(path: Path, data: Any) -> None:
    """Write ``data`` as pretty-printed UTF-8 JSON, replacing ``path`` atomically.

    Keys are sorted and indentation is fixed so a re-run with unchanged data yields an
    identical file and git diffs stay small.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    text = json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def read_json(path: Path, default: Any = None) -> Any:
    """Return the parsed JSON in ``path``, or ``default`` if the file doesn't exist."""
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))
