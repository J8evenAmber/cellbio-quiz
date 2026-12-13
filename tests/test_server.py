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

    def test_static_index_served(self):
        status, body = self.request("GET", "/index.html")
        self.assertEqual(status, 200)
        self.assertIn(b"<title>", body)

    def test_binds_localhost(self):
        self.assertEqual(self.srv.server_address[0], "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
