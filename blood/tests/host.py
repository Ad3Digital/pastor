"""Black-box contract tests. Only isolated state and a private fake HC endpoint."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile
import time
import unittest

ROOT = Path(__file__).resolve().parents[1]
BIN = ROOT / "dist/pastor"

def port_free():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]

class Server:
    def __init__(self, base, **overrides):
        self.base = Path(base)
        self.state = self.base / "state"
        self.port = port_free()
        self.origin = f"http://127.0.0.1:{self.port}"
        self.env = dict(PATH=os.environ["PATH"], HOME=str(self.base),
                        PASTOR_PORT=str(self.port), PASTOR_STATE_DIR=str(self.state),
                        PASTOR_ASSETS=str(ROOT / "dist/www"), HC_SOCKET=str(self.base / "hc.sock"),
                        XDG_CONFIG_HOME=str(self.base / "config"), XDG_DATA_HOME=str(self.base / "data"))
        self.env.update(overrides)
        self.process = None

    def cli(self, *args):
        return subprocess.check_output([str(BIN), *args], env=self.env, cwd=self.base,
                                       stderr=subprocess.PIPE, text=True, timeout=5).strip()

    def call(self, path, body=None, token="", *, headers=None, method=None):
        method = method or ("POST" if body is not None else "GET")
        h = {}
        if body is not None:
            if isinstance(body, bytes):
                h["Content-Type"] = "application/octet-stream"
            else:
                body = json.dumps(body).encode()
                h["Content-Type"] = "application/json"
            h["Origin"] = self.origin
        if token:
            h["Authorization"] = "Bearer " + token
        if headers:
            h.update(headers)
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            conn.request(method, path, body, h)
            res = conn.getresponse()
            data = res.read()
            if data and res.getheader("Content-Type", "").startswith("application/json"):
                data = json.loads(data)
            return res.status, data, dict(res.getheaders())
        finally:
            conn.close()

    def start(self):
        self.process = subprocess.Popen([BIN, "serve"], env=self.env, cwd=self.base,
                                        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        for _ in range(200):
            if self.process.poll() is not None:
                raise RuntimeError("server exited " + self.process.stderr.read().decode()[:500])
            try:
                self.call("/api/health")
                return self
            except ConnectionRefusedError:
                time.sleep(.01)
        raise TimeoutError("host boot")

    def stop(self):
        if self.process and self.process.poll() is None:
            self.process.terminate()
            self.process.wait(3)
        if self.process:
            self.process.stderr.close()

    def pair(self, label="iPhone", days=None, headers=None):
        code = self.cli("pair", *([str(days)] if days is not None else []))
        result = self.call("/api/pair", {"code": code.lower(), "label": label}, headers=headers)
        assert result[0] == 200, (result[0], result[1].get("error",""))
        token = result[1]["token"]
        assert len(token) == 43
        return token

class HostCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.server = Server(self.tmp.name)
        self.addCleanup(self.server.stop)
        self.server.start()

    def test_separate_registries_and_revocation(self):
        s=self.server
        source=self.tmp.name
        watch=Server(Path(source)/'isolated', PASTOR_IMPORT_DIR=str(s.state))
        watch.base.mkdir()
        self.addCleanup(watch.stop)
        one=s.pair("iPhone")
        digest=hashlib.sha256(one.encode()).hexdigest()
        path=s.state/"paired-devices.json"
        initial=path.read_bytes()
        watch.start()
        status,data,_=watch.call("/api/devices",token=one)
        self.assertEqual(status,200)
        self.assertEqual(data["current"],"iPhone")
        other=watch.pair("Notebook")
        self.assertEqual(s.call("/api/devices",token=other)[0],403)
        self.assertEqual(watch.call("/api/devices",token=other)[0],200)
        self.assertNotIn(digest,json.dumps(json.loads((watch.state/'paired-devices.json').read_bytes())['devices']))
        watch.cli('revoke','iPhone')
        self.assertEqual(watch.call("/api/devices",token=one)[0],403)
        self.assertEqual(path.read_bytes(),initial)
        self.assertEqual(s.call("/api/devices",token=one)[0],200)
        extra=s.pair("Outro")
        self.assertEqual(watch.call("/api/devices",token=extra)[0],200)
        s.cli('revoke','Outro')
        self.assertEqual(watch.call("/api/devices",token=extra)[0],403)
        self.assertEqual(watch.call("/api/devices",token=other)[0],200)

    def test_busy_registry_fails_closed(self):
        import fcntl
        s=self.server
        code=s.cli("pair")
        with (s.state/".pairing.lock").open() as fd:
            fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            self.assertEqual(s.call("/api/pair",{"label":"Telefone","code":code})[0],503)
            self.assertEqual(s.call("/api/health")[0],200)
        self.assertEqual(s.call("/api/pair",{"label":"Telefone","code":code})[0],200)
        self.assertEqual(s.call("/api/pair",{"label":"Outro","code":code})[0],403)

    def test_front_door(self):
        s = self.server
        r, body, h = s.call("/api/health")
        self.assertEqual(r, 200)
        self.assertEqual(body["runtime"], "blood")
        self.assertIn("frame-ancestors 'none'", h["Content-Security-Policy"])
        self.assertEqual(h["Cache-Control"], "no-store")
        self.assertEqual(s.call("/api/health", method="HEAD")[:2], (200,b""))
        for k,v in [("Host","other"),("Origin","https://other"),("Sec-Fetch-Site","cross-site")]:
            self.assertEqual(s.call("/api/health",headers={k:v})[0],403)
        for path in ["/api/unknown", "/api/devices", "/api/snapshot", "/api/files", "/api/pair"]:
            self.assertEqual(s.call(path)[0], 403)
        self.assertEqual(s.call("/api/pair",{},headers={"Origin":""})[0],403)
        self.assertEqual(s.call("/api/devices",{},headers={"Content-Type":"text/plain"})[0],415)
        self.assertEqual(s.call("/api/devices",{"value":"a"*140000})[0],413)
        self.assertEqual(s.call("/api/health",method="DELETE")[0],405)
        self.assertEqual(s.call("/../paired-devices.json")[0],404)
        self.assertEqual(s.call("/api/health/../devices")[0],403)
        self.assertEqual(s.call("/api/health",headers={"Host":f"127.0.0.1:{s.port+1}"})[0],403)

    def test_duplicate_authority_and_origin(self):
        s = self.server
        for key, name in [("Origin",s.origin),("Authorization","Bearer fake"),("Host",f"127.0.0.1:{s.port}")]:
            with socket.create_connection(("127.0.0.1",s.port),timeout=3) as sock:
                line = f"Host: 127.0.0.1:{s.port}\r\n" if key!="Host" else ""
                req = f"GET /api/health HTTP/1.1\r\n{line}{key}: {name}\r\n{key}: wrong\r\nConnection: close\r\n\r\n"
                sock.sendall(req.encode())
                code = int(sock.recv(128).split()[1])
                self.assertIn(code, [400,403], key)

    def test_code_expires_and_attempts_are_bounded(self):
        s = self.server
        code = s.cli("pair")
        pend = s.state / "pairing-pending.json"
        self.assertEqual(pend.stat().st_mode & 0o777, 0o600)
        p = json.loads(pend.read_text())
        self.assertNotIn(code.replace("-",""), pend.read_text())
        self.assertEqual(p["attemptsLeft"], 5)
        for _ in range(5):
            self.assertEqual(s.call("/api/pair", {"code":"invalid","label":"A"})[0],403)
        self.assertFalse(pend.exists())
        self.assertEqual(s.call("/api/pair", {"code":code,"label":"A"})[0],403)
        p["expiresAt"]=1
        pend.write_text(json.dumps(p))
        self.assertEqual(s.call("/api/pair",{"code":code,"label":"A"})[0],403)
        self.assertFalse(pend.exists())

    def test_pair_expire_revoke(self):
        s = self.server
        a = s.pair()
        b = s.pair("Outro", 1)
        reg = s.state / "paired-devices.json"
        self.assertEqual(reg.stat().st_mode & 0o777,0o600)
        self.assertEqual(s.state.stat().st_mode & 0o777,0o700)
        self.assertNotIn(a, reg.read_text())
        self.assertNotIn(b,reg.read_text())
        d = json.loads(reg.read_text())
        self.assertEqual(d["devices"][0]["tokenHash"], hashlib.sha256(a.encode()).hexdigest())
        self.assertIn("expiresAt",d["devices"][1])
        self.assertNotIn("expiresAt",d["devices"][0])
        self.assertEqual(s.call("/api/devices",token="wrong")[0],403)
        r,out,_ = s.call("/api/devices",token=a)
        self.assertEqual(r,200)
        self.assertEqual(out["current"],"iPhone")
        self.assertNotIn("tokenHash",json.dumps(out))
        self.assertEqual(len(out["devices"]),2)
        self.assertEqual(s.call("/api/devices",token=b)[0],200)
        d["devices"][1]["expiresAt"]=1
        reg.write_text(json.dumps(d))
        self.assertEqual(s.call("/api/devices",token=b)[0],403)
        self.assertEqual(s.call("/api/devices/revoke",{"label":"Outro"},a)[0],200)
        self.assertEqual(len(json.loads(s.cli("devices"))),1)
        s.cli("revoke","iPhone")
        self.assertEqual(s.call("/api/devices",token=a)[0],403)

    def test_legacy_companions_and_unreadable_file(self):
        s=self.server
        a,b=[secrets.token_urlsafe(32) for _ in range(2)]
        h=lambda x:hashlib.sha256(x.encode()).hexdigest()
        reg=s.state/"paired-devices.json"
        reg.write_text(json.dumps({"devices":[{"label":"old","tokenHash":h(a),"linkedHashes":[h(b)],"createdAt":1,"lastSeenAt":1}]}))
        self.assertEqual(s.call("/api/devices",token=b)[0],200)
        self.assertEqual(s.call("/api/devices",token=a)[0],200)
        reg.write_text("{")
        self.assertEqual(s.call("/api/devices",token=b)[0],503)
        self.assertEqual(reg.read_text(),"{")

    def test_both_device_gates(self):
        self.server.stop()
        s=Server(self.tmp.name,PASTOR_TRUSTED_USER="local-test",PASTOR_DEVICE_HEADER="X-Device",PASTOR_DEVICE_ALLOWLIST="ok")
        self.addCleanup(s.stop)
        s.start()
        identity={"Tailscale-User-Login":"local-test"}
        full={**identity,"X-Device":"ok"}
        self.assertEqual(s.call("/api/health")[0],403)
        self.assertEqual(s.call("/api/health",headers=identity)[0],200)
        t=s.pair(headers=full)
        self.assertEqual(s.call("/api/devices",token=t,headers=identity)[0],200)
        self.assertEqual(s.call("/api/devices/revoke",{"label":"iPhone"},t,headers=identity)[0],403)
        self.assertEqual(s.call("/api/devices",headers=full)[0],403)
        self.assertEqual(s.call("/api/devices/revoke",{"label":"iPhone"},t,headers=full)[0],200)
if __name__=="__main__":
    unittest.main()
