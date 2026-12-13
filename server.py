#!/usr/bin/env python3
"""Cell Bio quiz server: static files plus a disk-backed /api/progress endpoint.

Stdlib only. Binds 127.0.0.1. Usage: python3 server.py [port]
Save file: saves/progress.json next to this script (override: CELLBIO_SAVE_PATH).
"""
import functools
import http.server
import json
import os
import sys
import tempfile
import threading

MAX_BODY = 1024 * 1024
API_PATH = "/api/progress"
_lock = threading.Lock()


def read_save(save_path):
    """Return the stored save object, or {"rev": 0} if missing or not valid JSON.

    Raises OSError if the file exists but cannot be read (callers answer 500).
    """
    try:
        with open(save_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except FileNotFoundError:
        return {"rev": 0}
    except (ValueError, RecursionError):
        return {"rev": 0}
    if not isinstance(data, dict) or not _is_int(data.get("rev")):
        return {"rev": 0}
    return data


def _reject_constant(name):
    raise ValueError("invalid JSON constant: %s" % name)


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def write_atomic(save_path, data):
    folder = os.path.dirname(save_path) or "."
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".progress-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(tmp, save_path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


class Handler(http.server.SimpleHTTPRequestHandler):
    save_path = None  # set by make_server

    def log_message(self, fmt, *args):
        pass  # silence request logging; errors go through log_error

    def log_error(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def end_headers(self):
        path = getattr(self, "path", "").split("?", 1)[0]
        if path.endswith((".js", ".css", ".html")) or path in ("/", API_PATH):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, status, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?", 1)[0] == API_PATH:
            try:
                with _lock:
                    data = read_save(self.save_path)
            except OSError:
                self._json(500, {"error": "could not read the save file"})
                return
            self._json(200, data)
        else:
            super().do_GET()

    def do_PUT(self):
        if self.path.split("?", 1)[0] != API_PATH:
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY:
            self.close_connection = True
            # Discard a modest oversize body so the client sees the 400, not a reset.
            left = length if 0 < length <= 8 * MAX_BODY else 0
            while left > 0:
                chunk = self.rfile.read(min(65536, left))
                if not chunk:
                    break
                left -= len(chunk)
            self._json(400, {"error": "body missing or larger than 1 MB"})
            return
        raw = self.rfile.read(length)
        try:
            body = json.loads(raw.decode("utf-8"), parse_constant=_reject_constant)
        except (ValueError, RecursionError):
            self._json(400, {"error": "invalid JSON"})
            return
        if not isinstance(body, dict) or not _is_int(body.get("rev")):
            self._json(400, {"error": "body must be an object with an integer rev"})
            return
        try:
            with _lock:
                stored = read_save(self.save_path)["rev"]
                if body["rev"] != stored:
                    self._json(409, {"rev": stored})
                    return
                body["rev"] = stored + 1
                write_atomic(self.save_path, body)
        except (OSError, RecursionError):
            self._json(500, {"error": "could not write the save file"})
            return
        self._json(200, {"rev": body["rev"]})


def make_server(root, port, save_path):
    # Subclass so save_path is bound per server without touching the base class.
    cls = type("BoundHandler", (Handler,), {"save_path": save_path})
    handler = functools.partial(cls, directory=root)
    return http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)


def main():
    root = os.path.dirname(os.path.abspath(__file__))
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    save_path = os.environ.get("CELLBIO_SAVE_PATH") or os.path.join(root, "saves", "progress.json")
    srv = make_server(root, port, save_path)
    print("Cell Bio quiz: http://localhost:%d" % srv.server_address[1], flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
