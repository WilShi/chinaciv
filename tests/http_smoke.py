"""Start an ephemeral local server, fetch real app assets, and stop it."""

import functools
import json
import threading
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"


def main():
    handler = functools.partial(SimpleHTTPRequestHandler, directory=WEB)
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = f"http://127.0.0.1:{server.server_port}"
    try:
        paths = ["index.html", "js/app.js", "js/map.js", "css/style.css", "data/provinces.json", "data/cities.json", "data/hexes.json", "data/sources.json"]
        for path in paths:
            with urllib.request.urlopen(f"{base}/{path}", timeout=10) as response:
                payload = response.read()
                assert response.status == 200
                assert len(payload) > 100
                print(f"PASS {response.status} {path} ({len(payload)} bytes)")
                if path == "index.html":
                    text = payload.decode("utf-8")
                    assert "ChinaCiv" in text and "中华方略图" in text and "来源与方法" in text
                elif path.endswith(".json"):
                    parsed = json.loads(payload)
                    assert parsed["sourceIds"] and "units" in parsed and "vintages" in parsed
        print("HTTP smoke test: PASS; ephemeral server stopped")
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


if __name__ == "__main__":
    main()
