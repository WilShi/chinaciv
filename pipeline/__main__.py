import argparse
import functools
import json
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from .build import build_all
from .check import check
from .paths import ROOT, WEB_DATA


def main():
    parser = argparse.ArgumentParser(description="ChinaCiv offline pipeline and local server")
    subparsers = parser.add_subparsers(dest="command")
    build = subparsers.add_parser("build", help="Build all browser data from cached raw files")
    build.add_argument("--hex-size", type=float, default=25.0, help="Hex centre-to-vertex radius in projected km")
    build.add_argument("--cities", type=int, default=80, help="Number of selected Natural Earth places (60–100)")
    subparsers.add_parser("check", help="Validate generated JSON")
    serve = subparsers.add_parser("serve", help="Serve the static app locally")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if args.command == "serve":
        handler = functools.partial(SimpleHTTPRequestHandler, directory=ROOT / "web")
        server = ThreadingHTTPServer((args.host, args.port), handler)
        print(f"ChinaCiv: http://{args.host}:{args.port}")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.server_close()
    elif args.command == "check":
        print(json.dumps(check(), ensure_ascii=False))
    else:
        if args.command not in (None, "build"):
            parser.error("Unknown command")
        hex_size = args.hex_size if args.command == "build" else 25.0
        cities = args.cities if args.command == "build" else 80
        result = build_all(hex_size=hex_size, city_limit=cities)
        result.update(check(WEB_DATA))
        print(json.dumps(result, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
