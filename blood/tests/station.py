"""Synthetic Herdr, SQLite tabs, terminal pickers and file journals. No system agents."""
import json
from pathlib import Path
import socket
import sqlite3
import threading
import time
import re
import uuid

LINE = "─" * 74
def idle(agent):
    if agent=="opencode":
        return "\n".join(" "*60+s for s in [
            " Melhorias no painel   +", "", "                  ▄", "             █▀▀█ █▀▀█", "             █  █ █  █", "             ▀▀▀▀ ▀▀▀▀", "",
            "┃","┃  Ask anything…","┃","┃  Build · Aurora Local · high","╹"+"▀"*74,
            "~/                                         shift+tab agents  ctrl+p commands","","2.0.29"])
    if agent=="agy":
        return "\n".join([LINE,"> ",LINE,"Gemini | ctx 32% | 12 tok/s","5h 84% livre (2h30m) | sem 37% livre (1d8h)"])
    if agent=="codex":
        return "\n".join([LINE,"› Ask Codex to do anything",LINE,"  gpt-test · Context 72% left · weekly 63% left","  folder · branch · test","  mode · queue · low","  ← for agents · ? for shortcuts"])
    return "Projeto pronto\n~/workspace $"

def menu(agent,idx=0,effort=1):
    if agent=="codex":
        return "\n".join(["  Select Model and Effort",""]+[
            ("› " if idx==i else "  ")+str(i+1)+". "+name for i,name in enumerate(["Alpha","Bravo","Charlie"])
        ]+["","  enter select · esc back"])
    if agent=="agy":
        return "\n".join([LINE,">",LINE,"Switch Model","","  Search:","          ────────────────────",""]+[
            ("> " if i==idx else "  ")+x for i,x in enumerate(["Gemini Neon       (current)","Gemini Carbon","Gemini Helium","Gemini Hydrogen","Test model","Claude Opus 5.5","Claude Sonnet 5.5"])
        ]+["","  Effort  ◂     "+"──────".join("◉" if i==effort else "●" if i<effort else "○" for i in range(4))+"    ▸",
          "             low   medium   high  xhigh","       Description","",
          "Keyboard: ↑/↓ Navigate  ←/→ Effort  enter Select  esc Go Back","","Gemini Neon (Medium) | ctx 32% | 5h 84% livre"])
    return "\n".join(" "*48+x for x in ["Select model                                     esc","","Search",""]+[
        "\x1b[48;5;216m\x1b[1m"+s+"\x1b[0m" if n==idx else s for n,s in enumerate(["● Aurora","  Eclipse","  Nebula"])
    ]+["","View all integrations ctrl+a",""])

def write_log(path, rows):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows), encoding="utf-8")

class Station:
    def __init__(self, server, tab_count=2):
        self.tab_count=tab_count
        self.tab_index=0
        self.server=server
        self.home=server.base
        self.folder=self.home/"Projects"/"pastor"
        self.folder.mkdir(parents=True)
        (self.folder/"conversa.blood").write_text('namespace test\npub fn greeting() -> str { "Olá!" }\n',encoding="utf-8")
        self.addr=server.env["HC_SOCKET"]
        self.writes=[]
        self.peer=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        self.peer.bind(self.addr)
        self.peer.listen(10)
        self.peer.settimeout(.05)
        self.quitting=threading.Event()
        self.thread=threading.Thread(target=self.serve,daemon=True)
        self.terms={}
        self.screen={}
        self.positions={}
        self.errors=[]
        self.add("t7","agy","Organizar os arquivos do projeto","working")
        self.add("t8","opencode","OC | Melhorias no painel")
        self.add("t9","codex","Rever o histórico")
        self.add("t10","shell","Terminal")
        self.fill()
        self.thread.start()

    def add(self,id,agent,title,status='idle'):
        name="bash" if agent=="shell" else agent
        self.screen[id]=idle(agent)
        self.positions[id]=(0,1)
        self.terms[id]=dict(address=id,state="live",created_ms=1798035000000+len(self.terms),
            cwd=str(self.folder),title=title,foreground=dict(name=name,cwd=str(self.folder),pid=len(self.terms)+600,argv=[name]),
            labels={"herdr.space":"projetos","herdr.tab":"ab"+id,"where":"Projetos / "+title,
                    "resume.agent":name,"resume.session":str(uuid.uuid4())},
            status=dict(state=status,app=name))

    def fill(self):
        gid = self.terms["t7"]["labels"]["resume.session"]
        self.aglog=self.home/".gemini/antigravity-cli/brain"/gid/".system_generated/logs/transcript.jsonl"
        items=[
            dict(type="USER_INPUT",content="<USER_REQUEST>Quero ver o contexto inteiro do chat no celular.</USER_REQUEST>"),
            dict(type="PLANNER_RESPONSE",content="Vou organizar as **mensagens** por conversa e deixar cada ação junto da resposta.",tool_calls=[{"name":"view_file","args":{"Path":"Conversa.tsx"}}]),
            dict(type="GENERIC",content="Leitura concluída",status="DONE"),
            dict(type="PLANNER_RESPONSE",content="Encontrei o código em `Conversa.tsx`. Vou ajustar a leitura para telas pequenas."),
            dict(type="USER_INPUT",content="E deixa os balões mais fáceis de ler."),
            dict(type="PLANNER_RESPONSE",content="",tool_calls=[{"name":"replace_file_content","args":{"Path":"Conversa.tsx"}}])
        ]
        write_log(self.aglog,[dict(step_index=i,created_at=f"2026-12-23T14:2{i}:00Z",**item) for i,item in enumerate(items)])
        cid=self.terms["t9"]["labels"]["resume.session"]
        self.codexlog=self.home/".codex/sessions/2026/12/23"/f"rollout-2026-12-23T14-00-00-{cid}.jsonl"
        rows=[dict(type="session_meta",payload=dict(id=cid,cwd=str(self.folder)))]
        rows+=[dict(type="response_item",payload=dict(type="message",role="user" if i%2==0 else "assistant",content=[dict(type="text",text=f"Mensagem {i} do projeto")])) for i in range(140)]
        rows+=[dict(type="response_item",payload=dict(type="message",role="assistant",content=[
                dict(type="reasoning",text="NEVER-EXPOSE-THIS"),dict(type="output_text",text='Pronto. Mantive o contexto e os arquivos. <script>fail</script>')]))]
        rows+=[dict(type="event_msg",payload=dict(type="token_count",info=dict(last_token_usage=dict(total_tokens=76501,output_tokens=45),model_context_window=258000),
                rate_limits=dict(primary=dict(used_percent=72,window_minutes=300,resets_at=int(time.time())+10240),secondary=dict(used_percent=37,window_minutes=10080,resets_at=int(time.time())+123456))))]
        write_log(self.codexlog,[dict(timestamp="2026-12-23T14:00:00Z",**r) for r in rows])
        data=Path(self.server.env["XDG_DATA_HOME"])/"opencode/opencode.db"
        data.parent.mkdir(parents=True,exist_ok=True)
        db=sqlite3.connect(data)
        db.execute("CREATE TABLE session_v2(id TEXT PRIMARY KEY,title TEXT,directory TEXT,parent_id TEXT,time_archived INTEGER)")
        tabs=[dict(sessionID="ses_A1234567",title="Melhorias no painel"),dict(sessionID="ses_B1234567",title="Relatório semanal")]
        tabs.extend(dict(sessionID=f"ses_test{n:05}",title=f"Projeto mobile {n:03} · Conversa de exemplo") for n in range(3,self.tab_count+1))
        self.tabs=tabs
        for row in tabs: db.execute("INSERT INTO session_v2 VALUES(?,?,?,NULL,NULL)",(row['sessionID'],row['title'],str(self.folder)))
        db.execute("CREATE TABLE session_message(id TEXT PRIMARY KEY,session_id TEXT,type TEXT,seq INTEGER,time_created INTEGER,time_updated INTEGER,data TEXT)")
        for i,item in enumerate(tabs):
            when=int(time.time()*1000)
            for n,(ty,data) in enumerate([("user",dict(text="Rever o painel do projeto" if i==0 else "Qual foi o resultado semanal?")),
                    ("assistant",dict(time=dict(created=when-3000,completed=when),model=dict(providerID="unit",id="local"),
                    tokens=dict(input=1500,output=90,reasoning=0,cache=dict(read=0,write=0)),
                    content=[dict(type="reasoning",text="NEVER-EXPOSE-THIS"),dict(type="text",text="Ajustei a navegação no celular." if i==0 else "Resumo da semana." if i==1 else f"Conversa aberta no projeto {i+1}.")]))]):
                db.execute("INSERT INTO session_message VALUES(?,?,?,?,?,?,?)",(f"m{i}{n}",item["sessionID"],ty,n,when,when,json.dumps(data)))
        db.commit()
        db.close()
        tabfile=self.home/".local/state/opencode/latest/tui/tabs.json"
        tabfile.parent.mkdir(parents=True,exist_ok=True)
        tabfile.write_text(json.dumps({"cwd":{str(self.folder):{"tabs":tabs}}},ensure_ascii=False))

    def serve(self):
        while not self.quitting.is_set():
            try: conn,_ = self.peer.accept()
            except TimeoutError:continue
            with conn:
                conn.settimeout(3)
                try:
                    req=json.loads(conn.makefile('rb').readline())
                    data=self.answer(req["method"],req["params"])
                    if data is None:continue
                    conn.sendall((json.dumps(dict(jsonrpc="2.0",id=req["id"],result=data),ensure_ascii=False)+"\n").encode())
                except Exception as e:
                    self.errors.append(repr(e))

    def answer(self,method,args):
        if method=="terminal.list":return dict(terminals=list(self.terms.values()))
        if method=="hello":return dict(version="1",core_id="fixture",generation=1)
        if method=="terminal.run":
            self.writes.append((method,args))
            self.add("t20","codex" if getattr(self,"reviewer",False) else "shell","Nova aba")
            self.terms["t20"]["labels"]=args.get("labels",{})
            return self.terms["t20"]
        id=args["terminal"]
        row=self.terms[id]
        agent=row["status"]["app"]
        if method=="terminal.get":return row
        if method=="terminal.read":return dict(text=self.screen[id],complete=True)
        self.writes.append((method,args))
        if method=="terminal.kill":del self.terms[id]
        if method=="terminal.send":
            if args["text"] in ["/model","/models"]:self.screen[id]=menu(agent)
            if args["text"] in ["/status","/usage"]:self.screen[id]="Model: ABC\nCurrent usage\nesc close"
        if method=="terminal.keys":
            keys=args['keys']
            if keys==["ctrl+x","m"] or keys==["ctrl-x","m"]:
                self.screen[id]=menu(agent)
                return {}
            for key in keys:
                i,e=self.positions[id]
                if key in ["down","up","left","right"]:
                    i=max(0,min(6,i+(key=="down")-(key=="up")))
                    e=max(0,min(3,e+(key=="right")-(key=="left")))
                    self.positions[id]=(i,e)
                    self.screen[id]=menu(agent,i,e)
                if key in ["enter","escape","esc","s"]:self.screen[id]=idle(agent)
                if agent=="opencode" and (re.fullmatch("ctrl[+][1-9]",key) or key in ["alt+up","alt+down"]):
                    if key.startswith("ctrl"):self.tab_index=int(key[-1])-1
                    else:self.tab_index=(self.tab_index+(1 if key=="alt+down" else -1))%len(self.tabs)
                    row["title"]="OC | "+self.tabs[self.tab_index]["title"]
                    self.screen[id]=idle("opencode").replace("Melhorias no painel",row["title"][5:])
        return {}

    def stop(self):
        self.quitting.set()
        self.thread.join(3)
        self.peer.close()
        assert not self.errors,self.errors

if __name__=="__main__":
    from host import Server
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as temp:
        server=Server(temp)
        station=Station(server)
        try:
            server.start()
            token=server.pair()
            status,data,_=server.call("/api/snapshot",token=token)
            assert status==200, (status,str(data)[:100])
            for c in data["channels"]:print(c["id"],c["title"],c["agent"],len(c["tabs"]))
        finally:
            server.stop()
            station.stop()
