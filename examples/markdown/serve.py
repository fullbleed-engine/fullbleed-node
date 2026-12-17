"""Serve the assembled editors on loopback with portable module and Wasm MIME types."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

SITE = Path(__file__).resolve().parent / "output/site"


class EditorHandler(SimpleHTTPRequestHandler):
    # Windows file associations can map .mjs to text/plain, which Chrome rejects.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
        ".css": "text/css",
    }

    def log_message(self, format, *args):
        pass


def server(site, port):
    if not (site / "fullbleed/engine.wasm").is_file():
        raise FileNotFoundError("Run examples/markdown/prepare.py before starting the editor server.")
    return ThreadingHTTPServer(("127.0.0.1", port), partial(EditorHandler, directory=site))


@contextmanager
def local_site(site):
    with server(site, 0) as httpd:
        thread = Thread(target=httpd.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{httpd.server_port}/"
        finally:
            httpd.shutdown()
            thread.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    with server(args.site.resolve(), args.port) as httpd:
        print(f"Open http://127.0.0.1:{httpd.server_port}/ and press Ctrl+C to stop.", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
