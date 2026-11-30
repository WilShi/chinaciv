"""Dependency-free static HTTP handler with safe revalidation and real gzip.

The representation hash is always calculated from current file bytes. Gzip is
limited to JSON/JavaScript/CSS and is deterministic so HEAD and GET describe
exactly the same response body. No third-party packages are imported here.
"""

from __future__ import annotations

import gzip
import hashlib
import http.server
import io
import os
from pathlib import Path
from urllib.parse import urlsplit

GZIP_SUFFIXES = {".json", ".js", ".css"}
CACHE_CONTROL = "public, max-age=0, must-revalidate"


def accepts_gzip(header: str | None) -> bool:
    """Parse Accept-Encoding sufficiently for a server-driven gzip choice.

    An explicit gzip;q=0 overrides a wildcard. Unknown encodings are ignored;
    identity remains available and is never replaced by an unsupported coding.
    """
    if not header:
        return False
    codings: dict[str, float] = {}
    for part in header.lower().split(","):
        pieces = [piece.strip() for piece in part.split(";")]
        name = pieces[0]
        if not name:
            continue
        quality = 1.0
        for parameter in pieces[1:]:
            if parameter.startswith("q="):
                try:
                    quality = float(parameter[2:])
                except ValueError:
                    quality = 0.0
        codings[name] = min(1.0, max(0.0, quality))
    if "gzip" in codings:
        return codings["gzip"] > 0
    if "x-gzip" in codings:
        return codings["x-gzip"] > 0
    return codings.get("*", 0.0) > 0


def if_none_match(header: str | None, etag: str) -> bool:
    """Strong entity-tag comparison for If-None-Match (including lists and *)."""
    if not header:
        return False
    for value in header.split(","):
        value = value.strip()
        if value == "*" or value == etag:
            return True
        # A weak validator never strongly matches this strong representation.
    return False


class ChinaCivHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Static handler whose GET and HEAD share exact representation metadata."""

    def _send_common(self, etag: str, *, compressible: bool) -> None:
        self.send_header("ETag", etag)
        self.send_header("Cache-Control", CACHE_CONTROL)
        self.send_header("Last-Modified", self.date_time_string(self._mtime))
        if compressible:
            self.send_header("Vary", "Accept-Encoding")

    def send_head(self):
        """Return a binary stream; SimpleHTTPRequestHandler writes it for GET only."""
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            # Preserve the normal redirect for a directory missing its slash.
            parts = urlsplit(self.path)
            if not parts.path.endswith("/"):
                new_path = parts.path + "/"
                if parts.query:
                    new_path += "?" + parts.query
                self.send_response(301)
                self.send_header("Location", new_path)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return None
            for name in ("index.html", "index.htm"):
                index = os.path.join(path, name)
                if os.path.isfile(index):
                    path = index
                    break
            else:
                # The directory-listing fallback remains the standard library's
                # implementation; production application files use the path below.
                return super().send_head()
        try:
            raw = Path(path).read_bytes()
        except FileNotFoundError:
            self.send_error(404, "File not found")
            return None
        except IsADirectoryError:
            self.send_error(404, "File not found")
            return None
        except OSError:
            self.send_error(500, "Cannot read file")
            return None

        stat = os.stat(path)
        self._mtime = stat.st_mtime
        suffix = Path(path).suffix.lower()
        compressible = suffix in GZIP_SUFFIXES
        encoded = compressible and accepts_gzip(self.headers.get("Accept-Encoding"))
        body = gzip.compress(raw, compresslevel=6, mtime=0) if encoded else raw
        digest = hashlib.sha256(raw).hexdigest()
        # Content codings are distinct representations. Both tags are strong and
        # contain the source-content hash; a client cannot reuse the gzip tag for
        # a byte-different identity response.
        etag = f'"{digest}{"-gzip" if encoded else ""}"'
        not_modified = if_none_match(self.headers.get("If-None-Match"), etag)
        self.send_response(304 if not_modified else 200)
        self._send_common(etag, compressible=compressible)
        if not_modified:
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        content_type = self.guess_type(path)
        if suffix in GZIP_SUFFIXES | {".html", ".htm"}:
            content_type += "; charset=utf-8"
        self.send_header("Content-Type", content_type)
        if encoded:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return io.BytesIO(body)

    def log_message(self, format, *args):
        # Keep the standard access log; tests redirect it to their phase log.
        super().log_message(format, *args)
