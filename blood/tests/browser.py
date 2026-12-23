"""Run the compiled application in browsers against a disposable isolated station."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from host import ROOT, Server
from station import Station, write_log, menu

def run(*args):
    with tempfile.TemporaryDirectory(prefix="pastor-browser-") as temp:
        server=Server(temp, PASTOR_STATION="default")
        station=Station(server,tab_count=300 if 'many' in args else 2)
        try:
            server.start()
            env=dict(os.environ)
            payload=dict(url=server.origin,token=server.pair("Starter"),code=server.cli("pair"),out=str(ROOT/".build/screens"))
            script = "many.mjs" if "many" in args else "browser.mjs"
            if "transition" in args:script="transition.mjs"
            if "groups" in args:
                script="groups.mjs"
                station.screen["t7"]=menu("agy")
                items=[dict(type="USER_INPUT",content="<USER_REQUEST>Revise os arquivos.</USER_REQUEST>"),
                       dict(type="PLANNER_RESPONSE",content="Vou conferir agora.")]
                for i in range(16):
                    items.append(dict(type="PLANNER_RESPONSE",content="",
                        tool_calls=[dict(name="view_file",args={"Path":f"etapa-{i}.blood"})]))
                    if i!=15:
                        items.append(dict(type="GENERIC",content=f"Saída do teste {i}",status="ERROR" if i==9 else "DONE"))
                write_log(station.aglog,[dict(step_index=i,created_at="2026-12-23T14:22:00Z",**item) for i,item in enumerate(items)])
            if "long" in args:
                script = "long.mjs"
                # Use the real terminal naming difference and enough complete
                # records to require fifteen pages from the Blood log reader.
                station.terms["t7"]["status"]["app"]="antigravity"
                station.screen["t8"]=station.screen["t8"].replace("Ask anything…","x")
                with station.codexlog.open("a",encoding="utf-8") as stream:
                    for i in range(1200):
                        line=dict(type="response_item",payload=dict(type="message",role="user" if i%2==0 else "assistant",
                            content=[dict(type="text",text=f"Histórico {i} · Próxima posição 🐾 **Texto**")]))
                        stream.write(json.dumps(line,ensure_ascii=False)+"\n")
            if "switch" in args or "review" in args:
                script = "switch.mjs" if "switch" in args else "review.mjs"
                if "review" in args:
                    station.reviewer=True
                (server.state/"profiles.json").write_text(json.dumps({
                    "profiles":[
                     {"agent":"opencode","title":"DeepSeek Flash","model":"local/model2","role":"work"},
                     {"agent":"codex","title":"Astra","model":"codex/fixture","role":"review"}],
                    "stations":[{"title":"Computador de testes","origin":"https://other.example.test:8443"},{"title":"Invalid","origin":"https://bad.t/?s"}]
                }))
            subprocess.run(["node",str(ROOT/"tests"/script),*args],env=env,input=json.dumps(payload),text=True,cwd=ROOT,timeout=210,check=True)
            if "review" in args:
                assert len(station.writes)==1 and station.writes[0][0]=="terminal.run"
                argv=station.writes[0][1]["argv"]
                assert Path(argv[0]).name=="codex" and argv[1:]==["--model","codex/fixture"]
                assert "arquivos" not in json.dumps(station.writes)
            if "groups" in args:assert not station.writes
            if "many" in args:
                assert station.tab_index==0
                assert all(m=="terminal.keys" and len(d["keys"])<=8 for m,d in station.writes)
            if station.errors:
                raise AssertionError(str(station.errors)[:400])
            print("Synthetic HC operations",len(station.writes))
        finally:
            server.stop()
            station.stop()

if __name__=="__main__":
    run(*sys.argv[1:])
