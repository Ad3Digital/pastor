"""Exercise a compiled desktop on a private Xvfb display and loopback server.

Run python3 tests/desktop.py [binary] after a desktop build. Uses xvfb-run,
libX11 and libXtst. Add --picker to exercise the system Zenity file chooser.
Only the disposable station, display, state and home receive test input.
"""
import argparse
import ctypes as c
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
AUTHORITY = "fixture.invalid:443"
ORIGIN = "https://" + AUTHORITY
KEY = "fixture-key"
CHANNEL = dict(id="t1", key=KEY, agent="codex", title="Projeto de teste", status="idle")
EVENTS = [dict(role="user" if n % 2 else "assistant", text=f"Mensagem de teste número {n}.",
               ts=f"2026-01-15T13:04:{n:02d}.000Z") for n in range(1, 31)]
FILE = b"temporary attachment"


class Station(ThreadingHTTPServer):
    def __init__(self):
        super().__init__(("127.0.0.1", 0), Request)
        self.code = f"{secrets.randbelow(100_000_000):08d}"
        self.token = secrets.token_urlsafe(32)
        self.calls = []
        self.failed = False
        self.block = False
        self.waiting = threading.Event()
        self.release = threading.Event()

    def handle_error(self, request, client_address):
        self.failed = True


class Request(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def serve(self):
        s = self.server
        assert self.headers.get_all("Host") == [AUTHORITY]
        assert self.headers.get_all("Origin") == [ORIGIN]
        assert "Tailscale-User-Login" not in self.headers
        path = self.path.split("?", 1)[0]
        pair = path == "/api/pair"
        expected = None if pair else ["Bearer " + s.token]
        assert self.headers.get_all("Authorization") == expected
        if self.command == "GET":
            if path == "/api/snapshot":
                answer = dict(station="Fixture", device="desktop", writable=True, channels=[CHANNEL])
            else:
                assert self.path.startswith("/api/pane/t1?key=" + KEY)
                answer = dict(id="t1", key=KEY, expected="current", stamp="fixture",
                              ready=True, writable=True, status="idle")
                if "&before=102" in self.path:
                    path = "older"
                    answer["history"] = dict(events=EVENTS[:10])
                elif "&stamp=" not in self.path:
                    answer["history"] = dict(events=EVENTS, more=True, offset=102)
        else:
            size = int(self.headers["Content-Length"])
            assert size <= 131072
            raw = self.rfile.read(size)
            if path == "/api/upload":
                assert self.headers["Content-Type"] == "application/octet-stream"
                assert self.headers["X-Pane"] == "t1" and self.headers["X-Session"] == KEY
                assert raw == FILE and "sample.txt" not in str(self.headers)
                answer = dict(id="attachment-ticket")
            else:
                assert self.headers["Content-Type"] == "application/json"
                data = json.loads(raw)
                if pair:
                    assert data == {"label": "desktop", "code": s.code}
                    answer = dict(label="desktop", token=s.token)
                else:
                    assert path == "/api/action" and data["op"] == "send"
                    assert data["key"] == KEY and data["id"] == "t1" and data["expected"] == "current"
                    assert data["nonce"] and data["value"] == "test42"
                    answer = dict(ok=True)
        s.calls.append(path)
        if s.block:
            s.waiting.set()
            s.release.wait(10)
            return
        payload = json.dumps(answer).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Pastor-Build", "fixture")
        self.end_headers()
        self.wfile.write(payload)

    do_GET = do_POST = serve


class Message(c.Structure):
    _fields_ = [("type", c.c_int), ("serial", c.c_ulong), ("send", c.c_int),
                ("display", c.c_void_p), ("window", c.c_ulong), ("atom", c.c_ulong),
                ("format", c.c_int), ("data", c.c_long * 5), ("padding", c.c_long * 16)]


class Screen:
    def __init__(self):
        self.x = x = c.CDLL("libX11.so.6")
        self.xt = c.CDLL("libXtst.so.6")
        x.XOpenDisplay.restype = c.c_void_p
        x.XDefaultRootWindow.restype = x.XInternAtom.restype = x.XGetSelectionOwner.restype = c.c_ulong
        self.d = c.c_void_p(x.XOpenDisplay(None))
        assert self.d
        self.root = c.c_ulong(x.XDefaultRootWindow(self.d))

    def find(self, title="Pastor Blood"):
        a, b, n, children = c.c_ulong(), c.c_ulong(), c.c_uint(), c.POINTER(c.c_ulong)()
        assert self.x.XQueryTree(self.d, self.root, c.byref(a), c.byref(b), c.byref(children), c.byref(n))
        try:
            for win in children[:n.value]:
                name = c.c_char_p()
                w = c.c_ulong(win)
                if self.x.XFetchName(self.d, w, c.byref(name)):
                    match = name.value == title.encode()
                    self.x.XFree(name)
                    if match and self.size(w)[0] > 1:
                        return w
        finally:
            if children:
                self.x.XFree(children)

    def size(self, w):
        numbers = [c.c_int() for _ in range(6)]
        assert self.x.XGetGeometry(self.d, w, c.byref(c.c_ulong()), *(c.byref(v) for v in numbers))
        return numbers[2].value, numbers[3].value

    def click(self, w, x, y, button=1, count=1):
        a, b = c.c_int(), c.c_int()
        self.x.XTranslateCoordinates(self.d, w, self.root, x, y, c.byref(a), c.byref(b), c.byref(c.c_ulong()))
        self.x.XSetInputFocus(self.d, w, 2, 0)
        self.xt.XTestFakeMotionEvent(self.d, -1, a.value, b.value, 0)
        for _ in range(count):
            self.xt.XTestFakeButtonEvent(self.d, button, 1, 3)
            self.xt.XTestFakeButtonEvent(self.d, button, 0, 3)
        self.x.XSync(self.d, 0)
        time.sleep(.16)

    def type(self, text):
        for ch in text:
            key = self.x.XKeysymToKeycode(self.d, ord(ch))
            assert key
            for down in (1, 0):
                self.xt.XTestFakeKeyEvent(self.d, key, down, 3)
        self.x.XSync(self.d, 0)
        time.sleep(.2)

    def close(self, w):
        event = Message(type=33, send=1, display=self.d, window=w,
                        atom=self.x.XInternAtom(self.d, b"WM_PROTOCOLS", 0), format=32)
        event.data[0] = self.x.XInternAtom(self.d, b"WM_DELETE_WINDOW", 0)
        self.x.XSendEvent(self.d, w, 0, 0, c.byref(event))
        self.x.XFlush(self.d)


def exercise(binary, picker):
    home = Path.home()
    screen = Screen()
    with Station() as station:
        threading.Thread(target=station.serve_forever, daemon=True).start()
        env = dict(os.environ, PASTOR_PORT=str(station.server_port), PASTOR_ORIGIN=ORIGIN)
        proc = subprocess.Popen([binary], env=env, cwd=home)

        def until(test, name):
            end = time.monotonic() + 7
            while time.monotonic() < end:
                if proc.poll() is not None:
                    raise RuntimeError(f"desktop exited with code {proc.returncode} at {name}")
                if station.failed:
                    raise AssertionError(f"unexpected HTTP request at {name}")
                result = test()
                if result:
                    return result
                time.sleep(.05)
            raise TimeoutError(name)

        try:
            w = until(screen.find, "window")
            assert screen.size(w) == (1100, 760)
            time.sleep(.5)
            screen.click(w, 546, 386)
            screen.type("desktop")
            screen.click(w, 546, 475)
            screen.type(station.code)
            screen.click(w, 546, 535)
            until(lambda: "/api/snapshot" in station.calls, "pairing")
            saved = list(Path(env["XDG_STATE_HOME"]).rglob("*"))
            token, = (f for f in saved if f.is_file() and f.read_text() == station.token)
            assert token.stat().st_mode & 0o777 == 0o600
            assert token.parent.stat().st_mode & 0o777 == 0o700
            time.sleep(.4)

            screen.click(w, 126, 290)
            until(lambda: "/api/pane/t1" in station.calls, "history")
            time.sleep(.6)
            screen.click(w, 710, 320, button=4, count=90)
            time.sleep(.2)
            screen.click(w, 718, 206)
            until(lambda: "older" in station.calls, "older messages")
            time.sleep(.45)
            screen.click(w, 892, 36)
            time.sleep(.3)
            screen.type("23")
            time.sleep(.3)
            # Only result 23 has its copy button here, even after scrolling.
            screen.click(w, 1046, 210)
            clipboard = screen.x.XInternAtom(screen.d, b"CLIPBOARD", 0)
            until(lambda: screen.x.XGetSelectionOwner(screen.d, clipboard), "filtered result copy")
            screen.click(w, 1048, 101)

            screen.click(w, 650, 727)
            screen.type("test42")
            screen.click(w, 1058, 726)
            until(lambda: "/api/action" in station.calls, "send")
            time.sleep(.6)

            if picker:
                sample = home / "sample.txt"
                sample.write_bytes(FILE)
                screen.click(w, 1013, 726)
                dialog = until(lambda: screen.find("Anexar arquivo ao Pastor"), "file chooser")
                time.sleep(.6)
                # The disposable home has just one visible file. Avoid GTK's
                # path completion and never type or select a real user path.
                screen.click(dialog, 62, 25)
                time.sleep(.5)
                screen.click(dialog, 220, 94)
                width, height = screen.size(dialog)
                screen.click(dialog, width - 36, height - 32)
                until(lambda: "/api/upload" in station.calls, "upload")
                time.sleep(.5)
                assert station.calls.count("/api/upload") == 1

            # A pending response must never delay closing the native window.
            station.block = True
            until(station.waiting.is_set, "periodic refresh")
            screen.close(w)
            assert proc.wait(timeout=2) == 0
            assert not station.failed
            assert station.calls.count("/api/pair") == station.calls.count("/api/action") == 1
            print("Desktop OK: pairing, private state, older history, search, clipboard, send,"
                  + (" upload," if picker else "") + " close during refresh")
        finally:
            station.release.set()
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=3)
            station.shutdown()
            screen.x.XCloseDisplay(screen.d)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", nargs="?", type=Path, default=ROOT / "dist/pastor-desktop")
    parser.add_argument("--picker", action="store_true")
    args = parser.parse_args()
    if args.picker and not shutil.which("zenity"):
        parser.error("--picker requires Zenity")
    binary = args.binary.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="pastor-desktop-") as tmp:
        root = Path(tmp).resolve()
        home = root / "home"
        home.mkdir(mode=0o700)
        runtime = root / "runtime"
        runtime.mkdir(mode=0o700)
        lib = ROOT / ".build/desktop/pkg/ui/linux/lib"
        libraries = [str(lib), os.environ.get("LD_LIBRARY_PATH", "")]
        env = dict(PATH=os.environ["PATH"], LANG="C.UTF-8", HOME=str(home), XDG_SESSION_TYPE="x11",
                   XDG_RUNTIME_DIR=str(runtime), XDG_STATE_HOME=str(root / "state"),
                   XDG_CONFIG_HOME=str(root / "config"), XDG_CACHE_HOME=str(root / "cache"),
                   PASTOR_BLOOD_REDUCED_MOTION="1", LD_LIBRARY_PATH=os.pathsep.join(filter(None, libraries)))
        # Never drive the invoking user's desktop, even if DISPLAY is set there.
        runner = ("import runpy, sys; runpy.run_path(sys.argv[1])['exercise']"
                  "(sys.argv[2], sys.argv[3] == '1')")
        subprocess.run(["xvfb-run", "-a", "-s", "-screen 0 1280x900x24 -nolisten tcp",
                        sys.executable, "-I", "-c", runner, str(Path(__file__).resolve()),
                        str(binary), str(int(args.picker))], env=env, cwd=home, check=True, timeout=70)


if __name__ == "__main__":
    main()
