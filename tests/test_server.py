import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import server  # noqa: E402


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.save_path = os.path.join(self.tmp.name, "saves", "progress.json")
        self.srv = server.make_server(ROOT, 0, self.save_path)
        self.port = self.srv.server_address[1]
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.thread.join()
        self.tmp.cleanup()

    def url(self, path):
        return "http://127.0.0.1:%d%s" % (self.port, path)

    def request(self, method, path, body=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode()
        elif isinstance(body, str):
            body = body.encode()
        req = urllib.request.Request(self.url(path), data=body, method=method)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def read_file(self):
        with open(self.save_path) as f:
            return f.read()

    def get(self):
        status, body = self.request("GET", "/api/progress")
        return status, json.loads(body)

    def put(self, body):
        status, data = self.request("PUT", "/api/progress", body)
        return status, json.loads(data)

    def test_get_missing_returns_rev0(self):
        self.assertEqual(self.get(), (200, {"rev": 0}))

    def test_put_then_get(self):
        self.assertEqual(self.put({"rev": 0, "x": 1}), (200, {"rev": 1}))
        self.assertEqual(self.get(), (200, {"rev": 1, "x": 1}))

    def test_stale_put_409_and_unchanged(self):
        self.put({"rev": 0, "x": 1})
        self.assertEqual(self.put({"rev": 0, "x": 2}), (409, {"rev": 1}))
        status, data = self.get()
        self.assertEqual(data["x"], 1)

    def test_invalid_json_400(self):
        self.put({"rev": 0, "x": 1})
        before = self.read_file()
        status, _ = self.request("PUT", "/api/progress", "{nope")
        self.assertEqual(status, 400)
        status, _ = self.request("PUT", "/api/progress", {"x": 1})  # no rev
        self.assertEqual(status, 400)
        self.assertEqual(self.read_file(), before)

    def test_oversize_400(self):
        body = b" " * 1_048_577
        status, _ = self.request("PUT", "/api/progress", body)
        self.assertEqual(status, 400)
        self.assertFalse(os.path.exists(self.save_path))

    def test_corrupt_file_get_rev0(self):
        os.makedirs(os.path.dirname(self.save_path))
        with open(self.save_path, "w") as f:
            f.write("{bad")
        self.assertEqual(self.get(), (200, {"rev": 0}))
        self.assertEqual(self.put({"rev": 0, "y": 2}), (200, {"rev": 1}))

    def test_write_failure_500_and_old_file_unchanged(self):
        self.put({"rev": 0, "x": 1})
        before = self.read_file()
        folder = os.path.dirname(self.save_path)
        os.chmod(folder, 0o500)
        try:
            if os.access(folder, os.W_OK):
                self.skipTest("cannot make directory read-only (running as root?)")
            status, data = self.request("PUT", "/api/progress", {"rev": 1, "x": 2})
        finally:
            os.chmod(folder, 0o700)
        self.assertEqual(status, 500)
        self.assertIn("error", json.loads(data))
        self.assertEqual(self.read_file(), before)

    def test_deeply_nested_json_400(self):
        body = "[" * 100000 + "]" * 100000
        status, _ = self.request("PUT", "/api/progress", body)
        self.assertEqual(status, 400)
        self.assertFalse(os.path.exists(self.save_path))

    def test_nan_infinity_400(self):
        for lit in ("NaN", "Infinity", "-Infinity"):
            status, _ = self.request("PUT", "/api/progress", '{"rev": 0, "x": %s}' % lit)
            self.assertEqual(status, 400, lit)
        self.assertFalse(os.path.exists(self.save_path))

    def test_unreadable_file_get_500_and_put_500(self):
        self.put({"rev": 0, "x": 1})
        before = self.read_file()
        os.chmod(self.save_path, 0)
        try:
            if os.access(self.save_path, os.R_OK):
                self.skipTest("cannot make file unreadable (running as root?)")
            status, data = self.request("GET", "/api/progress")
            self.assertEqual(status, 500)
            self.assertIn("error", json.loads(data))
            status, data = self.request("PUT", "/api/progress", {"rev": 0, "x": 2})
            self.assertEqual(status, 500)
        finally:
            os.chmod(self.save_path, 0o600)
        self.assertEqual(self.read_file(), before)

    def test_malformed_request_line_does_not_crash_handler(self):
        import contextlib
        import io
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            c = http.client.HTTPConnection("127.0.0.1", self.port)
            c.connect()
            c.sock.sendall(b"A B C D\r\n\r\n")
            c.sock.settimeout(5)
            data = c.sock.recv(4096)
            c.close()
            self.assertEqual(self.get(), (200, {"rev": 0}))
        self.assertIn(b"400", data)
        self.assertNotIn("AttributeError", err.getvalue())

    def test_array_body_400(self):
        status, _ = self.request("PUT", "/api/progress", [1, 2])
        self.assertEqual(status, 400)
        self.assertFalse(os.path.exists(self.save_path))

    def test_bool_rev_400(self):
        status, _ = self.request("PUT", "/api/progress", {"rev": True})
        self.assertEqual(status, 400)
        self.assertFalse(os.path.exists(self.save_path))

    def test_put_non_api_path_not_written(self):
        status, _ = self.request("PUT", "/other", {"rev": 0})
        self.assertEqual(status, 404)
        self.assertFalse(os.path.exists(self.save_path))

    def test_missing_content_length_400(self):
        c = http.client.HTTPConnection("127.0.0.1", self.port)
        c.putrequest("PUT", "/api/progress")
        c.endheaders()
        r = c.getresponse()
        self.assertIn(r.status, (400, 411))
        c.close()
        self.assertFalse(os.path.exists(self.save_path))

    def test_cache_control_no_store(self):
        for path in ("/api/progress", "/app.js", "/styles.css", "/index.html"):
            req = urllib.request.Request(self.url(path))
            with urllib.request.urlopen(req) as r:
                self.assertEqual(r.headers.get("Cache-Control"), "no-store", path)

    def test_concurrent_puts_one_winner(self):
        results = []
        def go():
            results.append(self.request("PUT", "/api/progress", {"rev": 0})[0])
        threads = [threading.Thread(target=go) for _ in range(10)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(sorted(results), [200] + [409] * 9)
        self.assertEqual(self.get(), (200, {"rev": 1}))

    def test_nested_just_under_limit_does_not_drop_connection(self):
        # On CPython 3.9 (checked on 3.9.6) both json.loads and json.dump handle these depths (depth 1000 is
        # rejected at parse time with 400), so the server answers 200 for every depth below.
        # Still assert no stray .tmp file is left behind.
        for depth in (700, 800, 850, 900, 940):
            body = '{"rev": 0, "x": ' + "[" * depth + "]" * depth + "}"
            status, _ = self.request("PUT", "/api/progress", body)
            if sys.version_info[:2] == (3, 9):  # exact behaviour checked on CPython 3.9.6
                self.assertEqual(status, 200, depth)
            else:  # other versions have other recursion limits: any clean answer is fine
                self.assertIn(status, (200, 400, 500), depth)
            folder = os.path.dirname(self.save_path)
            leftovers = os.listdir(folder) if os.path.isdir(folder) else []
            self.assertEqual([f for f in leftovers if f.endswith(".tmp")], [], depth)
            os.unlink(self.save_path)

    def test_dump_recursion_error_500_and_tmp_cleaned(self):
        orig = server.json.dump
        def boom(*a, **k):
            raise RecursionError("maximum recursion depth exceeded")
        server.json.dump = boom
        try:
            status, data = self.request("PUT", "/api/progress", {"rev": 0})
        finally:
            server.json.dump = orig
        self.assertEqual(status, 500)
        self.assertIn("error", json.loads(data))
        folder = os.path.dirname(self.save_path)
        self.assertEqual(os.listdir(folder), [])
        self.assertFalse(os.path.exists(self.save_path))

    def test_static_index_served(self):
        status, body = self.request("GET", "/index.html")
        self.assertEqual(status, 200)
        self.assertIn(b"<title>", body)

    def test_binds_localhost(self):
        self.assertEqual(self.srv.server_address[0], "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
