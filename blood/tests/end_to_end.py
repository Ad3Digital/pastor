from host import Server
from station import Station, idle, menu
import unittest
import tempfile
import secrets
import json
import time
import urllib.parse

class EndToEnd(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        s=Server(tmp.name)
        self.s=s
        self.fixture=Station(s)
        self.addCleanup(self.fixture.stop)
        self.addCleanup(s.stop)
        s.start()
        self.token=s.pair()
        self.prev={}
        self.snap()

    def snap(self):
        status,res,_=self.s.call("/api/snapshot",token=self.token)
        self.assertEqual(status,200)
        self.inbox=res
        self.items={p["id"]:p for p in res["channels"]}
        return res

    def feed(self,id,code=200,**query):
        q=urllib.parse.urlencode({"key":self.items[id]["key"],**query})
        status,res,_=self.s.call(f"/api/pane/{id}?{q}",token=self.token)
        self.assertEqual(status,code,res.get("error",""))
        if status==200:self.prev[id]=res
        return res

    def action(self,id,op,code=200,**fields):
        data={"id":id,"key":self.items[id]["key"],"nonce":secrets.token_hex(12),"op":op,
              "expected":self.prev.get(id,{}).get("expected",""), **fields}
        status,reply,_=self.s.call("/api/action",data,self.token)
        self.assertEqual(status,code,reply.get("error",""))
        return reply

    def test_discovery(self):
        self.assertEqual(set(self.items),{"t7","t8","t9","t10"})
        self.assertEqual(self.items["t7"]["status"],"working")
        self.assertEqual(self.items["t8"]["agent"],"opencode")
        self.assertEqual(len(self.items["t8"]["tabs"]),2)
        self.assertTrue(self.items["t8"]["tabs"][0]["active"])
        self.assertEqual(self.items["t9"]["title"],"Rever o histórico")
        self.assertNotIn(str(self.s.base), json.dumps(self.inbox))
        self.assertNotIn("ses_A1234567", json.dumps(self.inbox))
        self.assertEqual(self.fixture.writes,[])

    def test_load_paged_history(self):
        r=self.feed("t9")
        h=r["history"]
        self.assertTrue(h["more"],h["notice"])
        self.assertEqual(len(h["events"]),80)
        self.assertIn("Pronto.",h["events"][-1]["text"])
        self.assertNotIn("NEVER-EXPOSE",json.dumps(r))
        self.assertTrue(r["ready"])
        self.assertEqual(r["terminal"],"")
        self.assertGreaterEqual(r["usage"]["five"],0)
        self.assertEqual(r["usage"]["capacity"],258000)
        self.assertEqual(len(r["expected"]),64)
        newer=self.feed("t9",stamp=r["stamp"])
        self.assertIsNone(newer.get("history"))
        older=self.feed("t9",before=h["offset"])["history"]
        self.assertFalse(older["more"])
        all_events=older["events"]+h["events"]
        self.assertEqual(len(all_events),141)
        for i,row in enumerate(all_events[:-1]):
            self.assertEqual(row["text"],f"Mensagem {i} do projeto")
        ag=self.feed("t7")
        self.assertTrue(ag["ready"])
        self.assertEqual(len(ag["history"]["events"]),6,ag["history"]["notice"])
        self.assertIn("contexto inteiro",ag["history"]["events"][0]["text"])
        self.assertEqual(ag["usage"]["speed"],12)
        self.assertTrue(self.feed("t8")["ready"])
        self.assertIn("Projeto pronto",self.feed("t10")["terminal"])
        self.assertIn("Ask Codex",self.feed("t9",terminal=1)["terminal"])
        self.assertEqual(self.fixture.writes,[])

    def test_writes_reject_changed_session(self):
        self.feed("t9")
        self.fixture.terms["t9"]["created_ms"]+=1
        self.feed("t9",409)
        self.action("t9","send",409,value="não pode ir para outra aba")
        self.assertEqual(self.fixture.writes,[])

    def test_text_and_duplicate(self):
        self.feed("t9")
        nonce=secrets.token_hex(12)
        self.action("t9","send",value="Qual é o próximo passo?",nonce=nonce)
        self.action("t9","send",409,value="Qual é o próximo passo?",nonce=nonce)
        self.assertEqual(self.fixture.writes,[("terminal.send",{"terminal":"t9","text":"Qual é o próximo passo?"})])
        self.fixture.screen["t9"]=menu("codex")
        self.action("t9","send",409,value="não aceitar nada no menu")
        self.assertEqual(len(self.fixture.writes),1)

    def test_three_pickers(self):
        for pane in ["t7","t8","t9"]:
            r=self.feed(pane)
            self.assertTrue(r["ready"], pane)
            self.action(pane,"send",value="/models")
            r=self.feed(pane)
            self.assertEqual(r["menu"]["kind"],"models",pane)
            self.assertTrue(r["menu"]["options"][1]["key"])
            self.action(pane,"control",control={"action":"cancel"})
            self.assertTrue(self.feed(pane)["ready"])
        self.assertNotIn("/models",str(self.fixture.writes))
        self.assertIn(("terminal.keys",{"terminal":"t8","keys":["ctrl+x","m"]}),self.fixture.writes)

    def test_no_confirmation_past_changed_menu(self):
        self.feed("t9")
        self.action("t9","control",control={"action":"models"})
        grid=self.feed("t9")
        pick=grid["menu"]["options"][1]["key"]
        self.fixture.screen["t9"]=menu("codex").replace("Bravo","Changed")
        self.action("t9","control",409,control={"action":"choose","option":pick})
        self.assertEqual(len(self.fixture.writes),1)

    def test_open_code_models_and_tabs(self):
        r=self.feed("t8")
        self.assertIn("Rever o painel",r["history"]["events"][0]["text"])
        self.assertNotIn("semanal",json.dumps(r["history"]))
        self.assertNotIn("NEVER",json.dumps(r))
        self.action("t8","control",control={"action":"models"})
        r=self.feed("t8")
        pick=r["menu"]["options"][1]["key"]
        self.action("t8","control",control={"action":"choose","option":pick})
        self.assertEqual(self.fixture.writes[-1][1]["keys"],["enter"])
        self.assertTrue(self.feed("t8")["ready"])
        second=self.items["t8"]["tabs"][1]
        self.action("t8","tab",value=second["id"])
        self.feed("t8",409)
        self.snap()
        self.assertTrue(self.items["t8"]["tabs"][1]["active"])
        r=self.feed("t8")
        self.assertIn("semanal",r["history"]["events"][0]["text"])
        self.assertNotIn("painel",json.dumps(r["history"]))

    def test_attachments_are_bound_to_the_conversation(self):
        r=self.feed("t9")
        status,out,_=self.s.call("/api/upload",b"texto de teste",self.token,headers={"X-Pane":"t9","X-Session":r["key"]})
        self.assertEqual(status,200)
        ref=out["id"]
        self.feed("t7")
        self.action("t7","send",400,file=ref,value="tente")
        self.action("t7","send",400,file="../paired-devices.json",value="tente")
        self.assertFalse(self.fixture.writes)
        self.action("t9","send",file=ref,value="Confira")
        self.assertTrue(self.fixture.writes[-1][1]["text"].endswith(ref))

    def test_create_and_close(self):
        r=self.action("t7","launch",launcher="shell",value="Nova aba")
        self.assertEqual(r["id"],"t20")
        self.snap()
        self.assertIn("t20",self.items)
        self.action("t20","close",400)
        self.action("t20","close",confirm=True)
        self.assertNotIn("t20",self.fixture.terms)

    def test_launch_profiles_and_registry(self):
        import os, shutil
        self.assertIn("opencode",[p["key"] for p in self.inbox["launchers"]])
        cfg=self.s.state/"profiles.json"
        model=dict(title="Executar",role="work",agent="opencode",model="local/model2")
        other=dict(title="Outro",origin="https://other.example.test:8443")
        cfg.write_text(json.dumps(dict(profiles=[dict(model,model='xx/a;rm'),model],stations=[other,dict(other,origin="https://a/?token=secret")])))
        menu=self.snap()["directory"]
        self.assertEqual(menu["stations"],[other])
        self.assertEqual(len(menu["profiles"]),1)
        ref=menu["profiles"][0]["key"]
        self.action("t7","launch",409,launcher="shell",profile=ref)
        self.action("t7","launch",409,launcher="opencode",profile="stale")
        self.assertEqual(self.fixture.writes,[])
        r=self.action("t7","launch",launcher="opencode",value="Only a label; echo not-a-command", profile=ref)
        self.assertEqual(r["id"],"t20")
        self.assertEqual(len(self.fixture.writes),1)
        method,args=self.fixture.writes[0]
        self.assertEqual(method,"terminal.run")
        self.assertEqual(args["argv"],[shutil.which("opencode"),"--standalone"])
        self.assertEqual(json.loads(args["env"]["OPENCODE_CONFIG_CONTENT"]),dict(model=model["model"]))
        self.assertEqual(args["labels"]["pastor.model"],model["model"])
        self.assertNotIn("line",args)
        self.assertNotIn("command",args)
        cfg.write_text(json.dumps(dict(profiles=[dict(model,model="local/model1")])))
        self.action("t7","launch",409,launcher="opencode",profile=ref)
        self.assertEqual(len(self.fixture.writes),1)
        self.assertNotEqual(self.snap()["directory"]["profiles"][0]["key"],ref)
        cfg.write_text("malformed")
        self.assertEqual(self.snap()["directory"]["profiles"],[])
        self.assertEqual(self.s.call("/",headers={"Sec-Fetch-Mode":"navigate","Sec-Fetch-Site":"same-site"})[0],200)
        self.assertEqual(self.s.call("/api/snapshot",headers={"Sec-Fetch-Mode":"navigate","Sec-Fetch-Site":"same-site"},token=self.token)[0],403)

    def test_opencode_profile_requires_current_model_on_first_send(self):
        self.fixture.terms["t8"]["labels"]["pastor.model"]="local/model2"
        feed=self.feed("t8")
        self.assertEqual(feed["requested"],"local/model2")
        self.assertEqual(feed["usage"]["model"],"Aurora Local")
        self.action("t8","send",409,value="pedido de teste")
        self.fixture.screen["t8"]=self.fixture.screen["t8"].replace("Aurora Local","Outro modelo Local")
        self.action("t8","send",409,value="pedido de teste",confirm=True)
        self.assertEqual(self.fixture.writes,[])
        shown=self.feed("t8")
        self.assertEqual(shown["usage"]["model"],"Outro modelo Local")
        self.action("t8","send",value="pedido de teste",confirm=True)
        self.assertEqual(self.feed("t8")["requested"],"")
        self.action("t8","send",value="outra mensagem")
        self.assertEqual([r[0] for r in self.fixture.writes],["terminal.send","terminal.send"])

    def test_files_and_path_scope(self):
        def browse(kind,path,expected):
            query=urllib.parse.urlencode(dict(id="t9",key=self.items["t9"]["key"],kind=kind,path=path))
            status,data,_=self.s.call("/api/files?"+query,token=self.token)
            self.assertEqual(status,expected,data.get("error",""))
            return data
        self.assertIn("conversa.blood",[x["name"] for x in browse("list","",200)["items"]])
        self.assertIn("Olá",browse("file","conversa.blood",200)["text"])
        for item in ["../../state/paired-devices.json","/etc/passwd","../","bad/../../other"]:
            browse("file",item,403)
        link=self.fixture.folder/"sibling"
        link.symlink_to(self.s.state)
        browse("file","sibling/paired-devices.json",403)
        self.assertFalse(self.fixture.writes)

    def test_zombie_drafts_are_never_sent_to_an_overlay(self):
        self.feed("t8")
        self.action("t8","control",control={"action":"models"})
        self.assertEqual(self.feed("t8")["menu"]["kind"],"models")
        self.action("t8","send",409,value="Isto é um rascunho")
        self.fixture.terms["t8"]["title"]="OC | Relatório semanal"
        self.action("t8","control",409,control={"action":"cancel"})
        self.assertEqual(len(self.fixture.writes),1)

if __name__=="__main__":
    unittest.main()
