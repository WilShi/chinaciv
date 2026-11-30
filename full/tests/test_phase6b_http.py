"""Phase 6B real HTTP compression, validators and representation-boundary tests.

These tests intentionally run against a real ThreadingHTTPServer, not a mocked
handler. urllib, http.client and curl all observe the bytes on the wire.
"""

from __future__ import annotations

import gzip
import hashlib
import http.client
import json
import os
import shutil
import subprocess
import tempfile
import threading
import unittest
import urllib.request
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get("CHINACIV_OUT", ROOT / "out")) / "progress" / "phase6b"
REQUESTS: list[dict] = []


@contextmanager
def serving(directory: Path):
    # Deliberately imported here so the Phase 6A baseline fails these tests:
    # SimpleHTTPRequestHandler had no gzip/entity-validator implementation.
    from pipeline.http_server import ChinaCivHTTPRequestHandler

    handler = lambda *args, **kwargs: ChinaCivHTTPRequestHandler(*args, directory=str(directory), **kwargs)
    server = __import__("http.server", fromlist=["ThreadingHTTPServer"]).ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield server.server_address[1]
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=5)


def wire_request(port: int, path: str, *, method: str = "GET", headers: dict | None = None, record: bool = True):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
    try:
        connection.request(method, path, headers=headers or {})
        response = connection.getresponse()
        body = response.read()
        result = {
            "method": method,
            "path": path,
            "status": response.status,
            "headers": {key.lower(): value for key, value in response.getheaders()},
            "body": body,
        }
        if record:
            compressed = result["headers"].get("content-encoding") == "gzip"
            REQUESTS.append({
                "method": method,
                "url": f"http://127.0.0.1:{port}{path}",
                "requestHeaders": headers or {},
                "status": response.status,
                "responseHeaders": result["headers"],
                "wireBytes": len(body),
                "decodedBytes": len(gzip.decompress(body)) if compressed and body else 0,
            })
        return result
    finally:
        connection.close()


class Phase6BHTTPTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.web = Path(self.temp.name)
        for folder in ("data", "js", "css", "media"):
            (self.web / folder).mkdir()
        self.json_bytes = (json.dumps({"name": "测试", "rows": list(range(80))}, ensure_ascii=False) + "\n").encode()
        (self.web / "data/sample.json").write_bytes(self.json_bytes)
        self.js_bytes = "// UTF-8 中文边界\nexport const value = '中国';\n".encode()
        (self.web / "js/sample.js").write_bytes(self.js_bytes)
        self.css_bytes = "/* 中文注释 */\nbody { content: '山河'; }\n".encode()
        (self.web / "css/sample.css").write_bytes(self.css_bytes)
        self.jpeg_bytes = bytes.fromhex("ffd8ffe000104a46494600") + bytes(range(256)) + bytes.fromhex("ffd9")
        self.mp4_bytes = b"\x00\x00\x00\x18ftypisom" + bytes(range(255, -1, -1))
        (self.web / "media/image.jpg").write_bytes(self.jpeg_bytes)
        (self.web / "media/movie.mp4").write_bytes(self.mp4_bytes)
        (self.web / "index.html").write_text("<!doctype html><title>中国</title>", encoding="utf-8")
        self.server = serving(self.web)
        self.port = self.server.__enter__()

    def tearDown(self):
        self.server.__exit__(None, None, None)
        self.temp.cleanup()
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / "phase6b-http-wire-report.json").write_text(json.dumps({
            "phase": "6B", "transport": "real ThreadingHTTPServer; http.client + urllib + curl --raw",
            "requests": REQUESTS,
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def request(self, path: str, **kwargs):
        return wire_request(self.port, path, **kwargs)

    def test_json_gzip_real_bytes_content_type_cache_and_hash_etag(self):
        response = self.request("/data/sample.json", headers={"Accept-Encoding": "br, gzip"})
        self.assertEqual(response["status"], 200)
        self.assertEqual(response["headers"].get("content-encoding"), "gzip")
        self.assertEqual(response["headers"].get("vary"), "Accept-Encoding")
        self.assertIn("must-revalidate", response["headers"].get("cache-control", ""))
        self.assertTrue(response["headers"].get("content-type", "").startswith("application/json"))
        self.assertIn("utf-8", response["headers"].get("content-type", ""))
        self.assertEqual(int(response["headers"]["content-length"]), len(response["body"]))
        self.assertEqual(gzip.decompress(response["body"]), self.json_bytes)
        etag = response["headers"].get("etag", "")
        self.assertTrue(etag.startswith('"') and etag.endswith('"') and not etag.startswith("W/"))
        self.assertIn(hashlib.sha256(self.json_bytes).hexdigest(), etag)

    def test_identity_and_gzip_q_zero_are_never_compressed(self):
        for headers in ({}, {"Accept-Encoding": "identity"}, {"Accept-Encoding": "gzip;q=0, br"}):
            response = self.request("/js/sample.js", headers=headers)
            self.assertEqual(response["status"], 200)
            self.assertNotIn("content-encoding", response["headers"])
            self.assertEqual(response["body"], self.js_bytes)
            self.assertEqual(int(response["headers"]["content-length"]), len(self.js_bytes))
            self.assertEqual(response["headers"].get("vary"), "Accept-Encoding")

    def test_head_gzip_has_get_representation_length_and_no_body(self):
        get = self.request("/css/sample.css", headers={"Accept-Encoding": "gzip"})
        head = self.request("/css/sample.css", method="HEAD", headers={"Accept-Encoding": "gzip"})
        self.assertEqual(head["status"], 200)
        self.assertEqual(head["body"], b"")
        self.assertEqual(head["headers"].get("content-encoding"), "gzip")
        self.assertEqual(head["headers"].get("content-length"), get["headers"].get("content-length"))
        self.assertEqual(head["headers"].get("etag"), get["headers"].get("etag"))
        self.assertTrue(head["headers"].get("content-type", "").startswith("text/css"))

    def test_matching_if_none_match_returns_bodyless_304_for_get_and_head(self):
        first = self.request("/data/sample.json", headers={"Accept-Encoding": "gzip"})
        etag = first["headers"]["etag"]
        for method in ("GET", "HEAD"):
            cached = self.request("/data/sample.json", method=method, headers={"Accept-Encoding": "gzip", "If-None-Match": etag})
            self.assertEqual(cached["status"], 304)
            self.assertEqual(cached["body"], b"")
            self.assertEqual(cached["headers"].get("etag"), etag)
            self.assertIn(cached["headers"].get("content-length"), (None, "0"))
            self.assertEqual(cached["headers"].get("vary"), "Accept-Encoding")

    def test_mismatch_is_200_and_strong_list_or_wildcard_can_match(self):
        first = self.request("/data/sample.json")
        etag = first["headers"]["etag"]
        mismatch = self.request("/data/sample.json", headers={"If-None-Match": '"not-the-content"'})
        self.assertEqual(mismatch["status"], 200)
        self.assertEqual(mismatch["body"], self.json_bytes)
        listed = self.request("/data/sample.json", headers={"If-None-Match": f'"other", {etag}'})
        self.assertEqual(listed["status"], 304)
        wildcard = self.request("/data/sample.json", headers={"If-None-Match": "*"})
        self.assertEqual(wildcard["status"], 304)

    def test_same_length_content_change_changes_etag_and_busts_cache(self):
        path = self.web / "data/sample.json"
        first = self.request("/data/sample.json")
        old_etag = first["headers"]["etag"]
        before = path.read_bytes()
        after = before.replace(b'"rows"', b'"ROWS"')
        self.assertEqual(len(before), len(after))
        path.write_bytes(after)
        changed = self.request("/data/sample.json", headers={"If-None-Match": old_etag})
        self.assertEqual(changed["status"], 200)
        self.assertEqual(changed["body"], after)
        self.assertNotEqual(changed["headers"]["etag"], old_etag)
        self.assertIn(hashlib.sha256(after).hexdigest(), changed["headers"]["etag"])

    def test_jpeg_mp4_and_png_are_not_gzipped_or_truncated(self):
        for path, expected in (("/media/image.jpg", self.jpeg_bytes), ("/media/movie.mp4", self.mp4_bytes)):
            response = self.request(path, headers={"Accept-Encoding": "gzip"})
            self.assertEqual(response["status"], 200)
            self.assertNotIn("content-encoding", response["headers"])
            self.assertEqual(response["body"], expected)
            self.assertEqual(int(response["headers"]["content-length"]), len(expected))
        with serving(ROOT / "web") as port:
            png = (ROOT / "web/og-image.png").read_bytes()
            response = wire_request(port, "/og-image.png", headers={"Accept-Encoding": "gzip"})
            self.assertEqual(response["body"], png)
            self.assertNotIn("content-encoding", response["headers"])

    def test_utf8_javascript_css_and_json_decompress_identically(self):
        for path, expected in (("/js/sample.js", self.js_bytes), ("/css/sample.css", self.css_bytes), ("/data/sample.json", self.json_bytes)):
            response = self.request(path, headers={"Accept-Encoding": "gzip"})
            self.assertEqual(gzip.decompress(response["body"]), expected)
            self.assertEqual(gzip.decompress(response["body"]).decode("utf-8"), expected.decode("utf-8"))

    def test_urllib_and_curl_raw_observe_real_gzip_and_conditional_304(self):
        url = f"http://127.0.0.1:{self.port}/data/sample.json"
        request = urllib.request.Request(url, headers={"Accept-Encoding": "gzip"})
        with urllib.request.urlopen(request, timeout=15) as response:
            body = response.read()
            etag = response.headers["ETag"]
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers["Content-Encoding"], "gzip")
            self.assertEqual(gzip.decompress(body), self.json_bytes)
        curl = shutil.which("curl")
        self.assertIsNotNone(curl, "the Phase 6B wire acceptance requires real curl")
        with tempfile.TemporaryDirectory() as tmp:
            headers_path, body_path = Path(tmp) / "headers", Path(tmp) / "body"
            subprocess.run([curl, "--raw", "--silent", "--show-error", "--fail", "-H", "Accept-Encoding: gzip", "-D", str(headers_path), "-o", str(body_path), url], check=True, timeout=20)
            self.assertEqual(gzip.decompress(body_path.read_bytes()), self.json_bytes)
            self.assertIn(b"Content-Encoding: gzip", headers_path.read_bytes())
            code = subprocess.check_output([curl, "--silent", "--show-error", "-o", os.devnull, "-w", "%{http_code}", "-H", "Accept-Encoding: gzip", "-H", f"If-None-Match: {etag}", url], text=True, timeout=20)
            self.assertEqual(code.strip(), "304")


if __name__ == "__main__":
    unittest.main()
