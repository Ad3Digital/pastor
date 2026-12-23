"""Exercise the installed OpenCode 2 CLI with a fake provider in an isolated network.
The agent, desktop key target, state, pairing, test bridge and model live in a temp directory.
Run after ./build.sh all build, with WEBKIT_BIN set for a custom WebKit executable.
"""

import json
import os
import shlex
import socket
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from host import Server

oc = Path(shutil.which("opencode") or "").resolve()
if not oc.is_file() or not shutil.which("hc"):
    raise SystemExit("OpenCode, Herdr Core and Linux user namespaces are required")
if not __debug__:
    raise SystemExit("Refusing to run without isolation assertions")
worker = os.getenv("TEST_WORKER") == "1"
roundtrip = os.getenv("TEST_ROUNDTRIP") == "1"
if roundtrip:
    assert worker
if worker:
    assert os.getuid() == 0 and Path('/proc/self/uid_map').read_text().split()[-1]=='1'
    assert {n for _,n in socket.if_nameindex()}=={'lo'}
    assert not os.getenv("TEST_PRESET")
root = Path(__file__).resolve().parents[1]
os.chdir(root)
with tempfile.TemporaryDirectory(prefix="pastor-oc-tabs-") as tmp:
    d = Path(tmp)
    hcbin = shutil.which("hc")
    run = d / "runtime"
    run.mkdir(mode=0o700)
    path = run / "herdr-core/default.sock"
    env = {
        "HOME": tmp,
        "PATH": os.environ["PATH"],
        "USER": os.environ["USER"],
        "LANG": "C.UTF-8",
        "XDG_RUNTIME_DIR": str(run),
        "XDG_CONFIG_HOME": tmp + "/config",
        "XDG_STATE_HOME": tmp + "/state",
        "XDG_CACHE_HOME": tmp + "/cache",
        "XDG_DATA_HOME": tmp + "/data",
        "HC_SOCKET": str(path),
    }
    cfg = {
        "autoupdate": False,
        "share": "disabled",
        "enabled_providers": ["local"],
        "provider": {
            "local": {
                "npm": "@ai-sdk/openai-compatible",
                "name": "Local",
                "options": {"baseURL": "http://127.0.0.1:18704/v1"},
                "models": {
                    "model1": {"name": "Test 1"},
                    "model2": {"name": "Test 2"},
                    "model3": {"name": "Test 3"},
                },
            }
        },
    }
    (d / "config.json").write_text(json.dumps(cfg))
    (d / "wd").mkdir()
    if worker:
        # HC starts the second program independently. Register its fake provider
        # in the ordinary XDG location as well as the test CLI environment.
        (d / "config/opencode").mkdir(parents=True)
        (d / "config/opencode/opencode.json").write_text(json.dumps(cfg))
    env.update(
        OPENCODE_CONFIG=tmp + "/config.json",
        OPENCODE_DISABLE_MODELS_FETCH="1",
        OPENCODE_DISABLE_AUTOUPDATE="1",
        OPENCODE_DISABLE_DEFAULT_PLUGINS="1",
        TMPDIR=tmp,
    )

    if os.getenv("TEST_PRESET"):
        env["OPENCODE_CONFIG_CONTENT"]=json.dumps({"model":"local/model2"})

    def hc(*args):
        return subprocess.check_output(
            [hcbin, *args], env=env, cwd=tmp, timeout=6, stderr=subprocess.STDOUT
        ).decode()

    status = json.loads(hc("server", "status"))
    assert path.is_socket() and status["live"] == 0 and status["finished"] == 0
    (d / "mock.py").write_text("""import http.server,json,time
class Mock(http.server.BaseHTTPRequestHandler):
 def do_POST(self):
  raw=self.rfile.read(int(self.headers.get('content-length','0')))
  body=json.loads(raw)
  answer=next((s.title() for s in ('alpha test','beta test','gamma test') if s in raw.decode().lower()),'Sem teste')
  model=body.get('model','')
  users=json.dumps([m.get('content') for m in body.get('messages',[]) if m.get('role')=='user'],ensure_ascii=False)
  if model=='model2' and 'CHECK-PLUM-731' in users:
   answer='Resultado OK-PLUM-731.'
  if model=='model3' and 'OK-PLUM-731' in users and 'CHECK-PLUM-731' not in users:
   answer='Validei a resposta VALID-PLUM-731.'
  self.send_response(200)
  choice=dict(index=0,finish_reason="stop")
  response={'id':'chatcmpl-test','object':'chat.completion','created':int(time.time()),'model':model,'choices':[choice],'usage':{'prompt_tokens':128,'completion_tokens':3,'total_tokens':131}}
  if body.get('stream'):
   self.send_header('Content-Type','text/event-stream')
   response['object']='chat.completion.chunk'
   msg={'role':'assistant','content':answer}
   items=[dict(response,choices=[dict(choice,delta=msg,finish_reason=None)]),dict(response,choices=[dict(choice,delta={})])]
   data=''.join('data: '+json.dumps(it)+chr(10)*2 for it in items)+'data: [DONE]'+chr(10)*2
  else:
   self.send_header('Content-Type','application/json')
   choice['message']={'role':'assistant','content':answer}
   data=json.dumps(response)
  self.send_header('Content-Length',str(len(data.encode())))
  self.end_headers()
  self.wfile.write(data.encode())
 def log_message(self,*args): pass
http.server.HTTPServer(('127.0.0.1',18704),Mock).serve_forever()
""")
    # The first OpenCode runs in a nested network namespace. Terminals
    # started through HC share the outer test-only loopback instead.
    provider = None
    try:
        if roundtrip:
            provider = subprocess.Popen(["python3", str(d/"mock.py")], env=env, cwd=tmp)
        res = json.loads(
            hc(
                "run",
                "--bg",
                "--no-notify",
                "--no-parent",
                "--cwd",
                tmp + "/wd",
                "--label",
                "fixture=local",
                "/usr/bin/unshare",
                "-Urn",
                "/bin/sh",
                "-c",
                "ip link set lo up; python3 "
                + shlex.quote(tmp + "/mock.py")
                + " & exec env -i "
                + shlex.join([k + "=" + v for k, v in env.items()])
                + " TERM=xterm-256color "
                + shlex.quote(str(oc))
                + " --standalone",
            )
        )
        pid = (res.get("terminal") or res)["address"]

        def get():
            return json.loads(hc("get", pid))

        assert get()["labels"]["fixture"] == "local"

        def screen():
            return hc("read", pid)

        def wait_for(predicate):
            for _ in range(85):
                if predicate():
                    return
                time.sleep(0.12)
            raise RuntimeError("The disposable TUI did not settle")

        def send(txt):
            hc("keys", pid, *("space" if c == " " else c for c in txt))
            wait_for(lambda: txt in screen())
            hc("keys", pid, "enter")

        for i, title in enumerate(("alpha test", "beta test", "gamma test")):
            if i > 0:
                hc("keys", pid, "ctrl+x", "n")
            # OpenCode paints the input before loading the provider and
            # model catalogue. A visible prompt alone is not a ready state.
            expected="Test 2" if os.getenv("TEST_PRESET") else "Test 1"
            wait_for(lambda: "Ask anything" in (ready:=screen()) and expected in ready)
            if i==0 and os.getenv("TEST_PRESET"):
                assert "Test 2" in screen()
                print("OpenCode 2 interactive preference selects local/model2")
                raise SystemExit(0)
            send(title)
            wait_for(
                lambda: (
                    get()["title"] == "OC | " + title.title()
                    and title.title() in screen()
                )
            )
            time.sleep(0.6)
        if os.getenv("TEST_PICKER_CAPTURE"):
            for phrase in ["test2","test","zzzzzz"]:
                hc("keys",pid,"ctrl+x","m")
                wait_for(lambda:"Select model" in screen())
                hc("keys",pid,*phrase)
                time.sleep(.6)
                (root/".build"/f"oc-query-{phrase}.txt").write_text(screen())
                hc("keys",pid,"esc")
                wait_for(lambda:"Select model" not in screen())
            raise SystemExit(0)

        test_draft = os.getenv("OC_HOST_DRAFT") == "1"
        if test_draft:
            hc("keys", pid, "]")
            wait_for(lambda: "┃  ]" in screen())

        if worker:
            (d/"state").mkdir(mode=0o700,exist_ok=True)
            profiles=[dict(title="Worker local",agent="opencode",role="work",model="local/model2")]
            if roundtrip:
                profiles.append(dict(title="Review local",agent="opencode",role="review",model="local/model3"))
            (d/"state/profiles.json").write_text(json.dumps({"profiles":profiles}))
        server = Server(tmp,**env)
        try:
            server.start()
            token=server.pair()
            status,snapshot,_=server.call("/api/snapshot",token=token)
            assert status==200, status
            assert len(snapshot["channels"])==1
            item=snapshot["channels"][0]
            assert item["id"]==pid and item["agent"]=="opencode",(item["agent"],pid)
            assert len(item["tabs"])==3, (len(item["tabs"]),item["title"])
            assert item["tabs"][2]["active"]
            resp,data,_=server.call(f"/api/pane/{pid}?key={item['key']}",token=token)
            assert resp==200 and len(data["history"]["events"])==2,(resp,data.get("notice"))
            if os.getenv("TEST_LOG_GRID"):
                (root/".build/oc-cold.txt").write_text(screen())
                print("can send",data["ready"])
            print("Isolated Herdr + OpenCode, 3 real tabs, 2 transcript messages",flush=True)
            browser_env=dict(os.environ)
            if worker:
                assert item["workspace"] and len(snapshot["directory"]["profiles"])==len(profiles)
                assert any(p["model"]=="local/model2" for p in snapshot["directory"]["profiles"])
                case="roundtrip" if roundtrip else "worker"
                subprocess.run(["node", str(root/"tests"/(case+".mjs"))],
                    input=json.dumps([server.origin,token,pid]).encode(),env=browser_env,check=True,timeout=85 if roundtrip else 50)
                status,after,_=server.call("/api/snapshot",token=token)
                if roundtrip:
                    assert status==200 and len(after["channels"])==3
                    assert "Test 1" in screen() and "CHECK-PLUM-731" not in screen()
                    seen=set()
                    for c in after["channels"]:
                        if c["id"]==pid:
                            continue
                        assert c["workspace"]==item["workspace"] and c["agent"]=="opencode"
                        st,result,_=server.call(f"/api/pane/{c['id']}?key={c['key']}",token=token)
                        assert st==200
                        history=result["history"]["events"]
                        prompts=[e["text"] for e in history if e["role"]=="user"]
                        answers=[e["text"] for e in history if e["role"]=="assistant"]
                        assert len(prompts)==len(answers)==1
                        if "CHECK-PLUM-731" in prompts[0]:
                            assert "OK-PLUM-731" in answers[0]
                            seen.add("worker")
                        else:
                            assert "OK-PLUM-731" in prompts[0] and "VALID-PLUM-731" in answers[0]
                            seen.add("reviewer")
                    assert seen=={"worker","reviewer"}
                    print("Three terminals, worker and reviewer each received one prompt with different models")
                    raise SystemExit(0)
                assert status==200 and len(after["channels"])==2
                new=next(c for c in after["channels"] if c["id"]!=pid)
                assert new["workspace"]==item["workspace"] and new["agent"]=="opencode"
                if os.environ.get("TEST_LOG_GRID"):
                    row=json.loads(hc("get",new["id"]))
                    proc=Path("/proc",str(row["foreground"]["pid"]))
                    assert proc.joinpath('cwd').resolve()==d/'wd'
                    placed=dict(x.split('=',1) for x in proc.joinpath('environ').read_text().split('\0') if '=' in x)
                    print('Dummy worker environment', [(name,placed.get(name)==value) for name,value in {**env,"OPENCODE_CONFIG_CONTENT":'{"model":"local/model2"}'}.items() if name.startswith(('OPENCODE','XDG','HOME'))])
                    print('Mock provider data', (d/"config/opencode/opencode.json").is_file())
                for attempt in range(50):
                    view=hc("read",new["id"])
                    if "Ask anything" in view and ("Test 1" in view or "Test 2" in view): break
                    time.sleep(.12)
                if os.environ.get("TEST_LOG_GRID"):
                    (root/".build/worker-grid.txt").write_text(view)
                    (root/".build/worker-parent.txt").write_text(screen())
                assert "Test 2" in view and "Ask anything" in view and "apenas para" not in view,[a.strip()[:80] for a in view.splitlines() if a.strip()][-6:]
                assert "Test 1" in screen(),[a.strip()[:80] for a in screen().splitlines() if a.strip()][-6:]
                print("Two real Herdr terminals, independent models and an untouched terminal input")
                raise SystemExit(0)
            subprocess.run(
                ["node", str(root/"tests/opencode.mjs")],
                input=json.dumps([server.origin,token,pid]).encode(),
                env=browser_env,check=True,timeout=120)
            if test_draft:
                wait_for(lambda:"Select model" not in screen())
                assert "┃  ]" in screen(),"OpenCode computer draft was lost"
                print("Original draft is still on the computer")
        finally:
            if os.getenv("TEST_LOG_GRID"):
                (root/".build/oc-last.txt").write_text(screen())
            server.stop()
    finally:
        try:
            hc("server","stop")
        finally:
            if provider is not None:
                provider.terminate()
                provider.wait(timeout=5)
