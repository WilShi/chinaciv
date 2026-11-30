"""Serve the real static app on an ephemeral port and request every browser contract."""

from __future__ import annotations

import functools
import http.server
import json
import sys
import threading
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from pipeline.http_server import ChinaCivHTTPRequestHandler

WEB = ROOT / "web"


def main():
    handler = functools.partial(ChinaCivHTTPRequestHandler, directory=str(WEB))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{server.server_address[1]}/"
        paths = ["", "dev/art.html", "dev/trailer.html", "css/style.css", "css/china.css", "css/cityview.css", "css/advisors.css"]
        paths += [f"data/{p.name}" for p in sorted((WEB / "data").glob("*.json"))]
        paths += [str(p.relative_to(WEB)) for p in (WEB / "js").rglob("*.js")]
        paths += ["dev/gallery.js", "dev/trailer/main.js", "dev/trailer/storyboard.js", "dev/trailer/score.js", "dev/trailer/mp4.js"]
        try:
            for path in paths:
                with urllib.request.urlopen(base + path, timeout=10) as response:
                    body = response.read()
                    if response.status != 200 or not body:
                        raise AssertionError(f"{path}: HTTP {response.status}, {len(body)} bytes")
                    if path.endswith(".json"):
                        json.loads(body)
            print(f"HTTP smoke: PASS — {len(paths)} page/style/data/JavaScript requests, all HTTP 200 with nonempty valid content")
        finally:
            server.shutdown()
            thread.join(timeout=5)


if __name__ == "__main__":
    main()
