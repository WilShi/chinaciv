"""Deterministic, atomic JSON storage for interim and browser contracts."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from .paths import INTERIM, WEB_DATA


def json_text(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"), sort_keys=True) + "\n"


def atomic_write_text(path: Path, text: str) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    try:
        tmp.write_text(text, encoding="utf-8", newline="\n")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def save_interim(name: str, data: dict, *, vintage: str | None = None) -> None:
    data = dict(data)
    files = data.pop("_files", None)
    payload = {"name": name, "vintage": vintage, "data": data}
    if files is not None:
        payload["files"] = sorted(str(f) for f in files)
    atomic_write_text(INTERIM / f"{name}.json", json_text(payload))


def load_interim_payload(name: str) -> dict:
    path = INTERIM / f"{name}.json"
    if not path.exists():
        raise FileNotFoundError(f"interim '{name}' missing – run: python -m pipeline process {name}")
    return json.loads(path.read_text(encoding="utf-8"))


def load_interim(name: str) -> Any:
    return load_interim_payload(name)["data"]


def load_web(name: str) -> Any:
    path = WEB_DATA / name
    if not path.exists():
        raise FileNotFoundError(f"web output '{name}' missing – run its builder first")
    return json.loads(path.read_text(encoding="utf-8"))


def write_web(name: str, data: Any) -> None:
    text = json_text(data)
    atomic_write_text(WEB_DATA / name, text)
    print(f"    → web/data/{name} ({len(text.encode('utf-8')) / 1e3:.0f} kB)")
