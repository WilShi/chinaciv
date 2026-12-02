"""Build chinaciv.zip in the project root. It unzips to chinaciv/, with dist/chinaciv/ kept for local checks.

The site gets a copy of the source code as chinaciv-source.zip, linked from the in-app help, so anyone can download,
run and remix it. Both zips are deterministic (sorted entries, fixed timestamps), so rebuilding from unchanged files
gives byte-identical archives.
"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import zipfile
from pathlib import Path, PurePosixPath

from .core.paths import ROOT, WEB

NAME = "chinaciv"
DIST = ROOT / "dist"
SITE = DIST / NAME
SOURCE_ZIP = f"{NAME}-source.zip"

# What goes into the source zip (relative to ROOT). Downloads, caches and build output are left out: anyone can
# recreate them with `uv run python -m pipeline all`.
SOURCE_ITEMS = ["README.md", "LICENSE", "pyproject.toml", "uv.lock", "package.json", "package-lock.json", ".gitignore", "docs", "pipeline", "tests", "web", "data/reviewed"]
SKIP_NAMES = {"__pycache__", ".DS_Store"}
SKIP_SUFFIXES = {".pyc", ".part", ".png", ".jpg", ".jpeg"}
ALLOWED_IMAGES = {"web/og-image.png"}
# Dev-only pages (art gallery, trailer maker) ship in the source zip but not on the public site.
SITE_SKIP_DIRS = {"dev"}

ZIP_TIME = (2026, 1, 1, 0, 0, 0)
FORBIDDEN_DIRS = {"raw", "cache", "node_modules", "out", "dist", "__pycache__"}
SECRET_NAMES = {".env", "id_rsa", "id_ed25519", "credentials", "credentials.json"}
SECRET_SUFFIXES = {".p12", ".pfx", ".pem", ".key"}
SECRET_CONTENT = [
    re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(rb"\bghp_[A-Za-z0-9]{20,}\b"),
    re.compile(rb"\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
]


def _files(base: Path, rel_items, allowed_images=frozenset()):
    allowed_images = {PurePosixPath(item).as_posix() for item in allowed_images}
    for item in rel_items:
        p = base / item
        if p.is_file():
            yield p
        elif p.is_dir():
            for f in sorted(p.rglob("*")):
                rel = f.relative_to(base).as_posix()
                if not f.is_file() or SKIP_NAMES & set(f.relative_to(base).parts):
                    continue
                if f.suffix in SKIP_SUFFIXES and rel not in allowed_images:
                    continue
                yield f


def _zip(path: Path, files, base: Path, prefix: str) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".zip.part")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for f in sorted(set(files), key=lambda f: f.relative_to(base).as_posix()):
            info = zipfile.ZipInfo(f"{prefix}/{f.relative_to(base).as_posix()}", ZIP_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, f.read_bytes(), compresslevel=9)
    tmp.replace(path)
    return path.stat().st_size


def audit_archive(path: Path, *, kind: str, expected: set[str] | None = None, forbidden_text=()) -> dict:
    """Fail on inventory, safety, metadata, CRC or secret drift; return complete entry evidence."""
    errors = []
    path = Path(path)
    with zipfile.ZipFile(path) as archive:
        infos = archive.infolist()
        names = [info.filename for info in infos]
        if len(names) != len(set(names)):
            errors.append("duplicate entry names")
        if names != sorted(names):
            errors.append("entries are not in sorted order")
        if expected is not None and set(names) != expected:
            errors.append(f"inventory mismatch: missing={sorted(expected - set(names))}, unexpected={sorted(set(names) - expected)}")
        for info in infos:
            name = info.filename
            pure = PurePosixPath(name)
            parts = pure.parts
            relative = parts[1:] if parts and parts[0] == NAME else parts
            if not name.startswith(f"{NAME}/") or pure.is_absolute() or ".." in parts or "\\" in name or not pure.name:
                errors.append(f"unsafe path: {name}")
            if info.date_time != ZIP_TIME or (info.external_attr >> 16) & 0o7777 != 0o644:
                errors.append(f"non-deterministic metadata: {name}")
            if FORBIDDEN_DIRS & set(relative):
                errors.append(f"excluded directory pollution: {name}")
            if kind == "public" and "dev" in relative:
                errors.append(f"dev page in public archive: {name}")
            lower_name = pure.name.lower()
            if lower_name in SECRET_NAMES or pure.suffix.lower() in SECRET_SUFFIXES:
                errors.append(f"secret-like file: {name}")
            if info.is_dir() or info.flag_bits & 1:
                errors.append(f"directory or encrypted entry: {name}")
            allowed_image = name == f"{NAME}/og-image.png" or name == f"{NAME}/web/og-image.png"
            if pure.suffix.lower() in {".png", ".jpg", ".jpeg"} and not allowed_image:
                errors.append(f"non-whitelisted image: {name}")
            if pure.suffix.lower() == ".zip" and not (kind == "public" and name == f"{NAME}/{SOURCE_ZIP}"):
                errors.append(f"nested or source-tree archive: {name}")
        bad_crc = archive.testzip()
        if bad_crc:
            errors.append(f"CRC failure: {bad_crc}")
        required = {
            "public": {f"{NAME}/index.html", f"{NAME}/og-image.png", f"{NAME}/LICENSE", f"{NAME}/NOTICE", f"{NAME}/{SOURCE_ZIP}"},
            "source": {f"{NAME}/README.md", f"{NAME}/LICENSE", f"{NAME}/package.json", f"{NAME}/package-lock.json",
                       f"{NAME}/web/LICENSE", f"{NAME}/web/NOTICE", f"{NAME}/web/og-image.png",
                       f"{NAME}/web/dev/art.html", f"{NAME}/web/dev/trailer.html"},
        }[kind]
        production = {f"{NAME}/web/data/{name}.json" for name in (
            "admin_areas", "cities", "citizens", "counties", "disasters", "districts", "infrastructure", "land_cover",
            "lenses", "military", "nation", "resources", "sources", "states", "trade", "wonders", "world")}
        required |= production if kind == "source" else {f"{NAME}/data/{name}.json" for name in (
            "admin_areas", "cities", "citizens", "counties", "disasters", "districts", "infrastructure", "land_cover",
            "lenses", "military", "nation", "resources", "sources", "states", "trade", "wonders", "world")}
        missing_required = required - set(names)
        if missing_required:
            errors.append(f"missing required entries: {sorted(missing_required)}")
        for info in infos:
            body = archive.read(info)
            if any(pattern.search(body) for pattern in SECRET_CONTENT):
                errors.append(f"secret-like content: {info.filename}")
            if kind == "public" and info.filename != f"{NAME}/{SOURCE_ZIP}":
                for text in forbidden_text:
                    if text and text.encode() in body:
                        errors.append(f"source-tree absolute path in {info.filename}")
    if errors:
        raise ValueError(f"{path} archive audit failed:\n" + "\n".join(f"- {error}" for error in errors))
    return {
        "file": path.name, "kind": kind, "bytes": path.stat().st_size,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "crc": "PASS",
        "entries": [{"name": info.filename, "bytes": info.file_size, "compressedBytes": info.compress_size,
                     "crc32": f"{info.CRC:08x}", "timestamp": list(info.date_time),
                     "mode": f"{(info.external_attr >> 16) & 0o7777:04o}"} for info in infos],
    }


def _expected_public(source_zip: str = SOURCE_ZIP) -> set[str]:
    names = {f"{NAME}/{f.relative_to(WEB).as_posix()}" for f in _files(WEB, ["."], {"og-image.png"})
             if f.relative_to(WEB).parts[0] not in SITE_SKIP_DIRS}
    return names | {f"{NAME}/{source_zip}"}


def _expected_source() -> set[str]:
    return {f"{NAME}/{f.relative_to(ROOT).as_posix()}" for f in _files(ROOT, SOURCE_ITEMS, ALLOWED_IMAGES)}


def cmd_package(output_dir=None) -> None:
    output = Path(output_dir or os.environ.get("CHINACIV_PACKAGE_OUT", ROOT)).expanduser().resolve()
    dist = output / "dist"
    site = dist / NAME
    missing = [p for p in ("data/cities.json", "data/world.json", "index.html") if not (WEB / p).exists()]
    if missing:
        raise SystemExit(f"web/ is incomplete ({', '.join(missing)} missing): run `uv run python -m pipeline all` first")
    if site.exists():
        shutil.rmtree(site)
    site.mkdir(parents=True)

    # 1. The site: web/ without the dev pages.
    n_site = 0
    for f in _files(WEB, ["."], {"og-image.png"}):
        rel = f.relative_to(WEB)
        if rel.parts[0] in SITE_SKIP_DIRS:
            continue
        dst = site / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(f, dst)
        n_site += 1

    # 2. The source code, served next to the site.
    src_files = list(_files(ROOT, SOURCE_ITEMS, ALLOWED_IMAGES))
    src_size = _zip(site / SOURCE_ZIP, src_files, ROOT, NAME)
    source_report = audit_archive(site / SOURCE_ZIP, kind="source", expected=_expected_source())

    # 3. The whole site as one zip, for uploading.
    bundle = output / f"{NAME}.zip"
    site_size = _zip(bundle, _files(site, ["."], {"og-image.png", SOURCE_ZIP}), site, NAME)
    public_report = audit_archive(bundle, kind="public", expected=_expected_public(), forbidden_text=(str(ROOT), str(WEB)))
    (dist / f"{NAME}-site.zip").unlink(missing_ok=True)  # older layout

    mb = lambda b: f"{b / 1e6:.1f} MB"
    print(f"{bundle}  ({mb(site_size)})  ← upload this: it unzips to {NAME}/ ({n_site} site files + {SOURCE_ZIP})")
    print(f"  {SOURCE_ZIP}: {len(src_files)} files, {mb(src_size)}")
    print(f"  archive audit: {len(public_report['entries'])} public + {len(source_report['entries'])} source entries, CRC PASS")
