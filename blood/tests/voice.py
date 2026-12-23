"""End-to-end call using local-only test host and fake signaling, WebSocket and terminal."""
from pathlib import Path
import json, time, os, secrets, sys, subprocess, tempfile, threading
import host, socket
from host import ROOT, Server
from station import Station

def dispatch(root,server,station,browser=None):
    server.start()
    device=server.pair()
    other=server.pair("other")
    _,index,_=server.call('/api/snapshot',token=device)
    assert index["phone_voice"]
    t=next(p for p in index["channels"] if p["id"]=="t9")
    nonce=secrets.token_hex(16)
    op=dict(nonce=nonce,id=t["id"],key=t["key"])
    def api(name,code=200,key=device,**opts):
        status,data,_=server.call('/api/live',dict(op,op=name)|opts,key)
        assert status==code,(status,name,data.get('error'))
        for private in ["Bearer ","DO_NOT_REPORT","rtc_demo","voice-provider-unit","/tmp/","access_token"]:
            assert private not in json.dumps(data)
        return data
    def await_phase(name):
        for _ in range(110):
            data=api('pulse')
            if data['phase']==name:return data
            assert data['phase']!='ended',data.get('note')
            time.sleep(.09)
        raise AssertionError('call timeout '+name)
    env=dict(PATH=os.environ['PATH'],HOME=str(root),LANG='C.UTF-8',WS_MODULE=os.getenv("WS_MODULE",'ws'))
    env['PLAYWRIGHT_MODULE']=os.getenv('PLAYWRIGHT_MODULE','playwright')
    if os.environ.get('WEBKIT_BIN'):env['WEBKIT_BIN']=os.environ['WEBKIT_BIN']
    env['PLAYWRIGHT_BROWSERS_PATH']=os.getenv('PLAYWRIGHT_BROWSERS_PATH',str(Path.home()/'.cache/ms-playwright'))
    env['CHROMIUM_BIN']=os.getenv('CHROMIUM_BIN','/usr/bin/chromium')
    env['SHOTS']=os.getenv('SHOTS','')
    if browser=='wk' and env.get('WEBKIT_BIN')==str(Path.home()/'.cache/pastor-blood/wk.sh'):
        script=root/'webkit.sh'
        script.write_text(Path(env['WEBKIT_BIN']).read_text().replace('$HOME/.cache/',str(Path.home())+'/.cache/'))
        script.chmod(0o700)
        env['WEBKIT_BIN']=str(script)
    offer="v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=fingerprint:sha-256 TEST\r\n"
    api('stop')
    api('offer',409,offer=offer,consent=True)
    op['nonce']=secrets.token_hex(16)
    api('offer',400,offer=offer)
    api('offer',409,offer=offer,consent=True,id='t7')
    api('offer',400,offer=offer.replace('audio','video'),consent=True)
    api('offer',offer=offer,consent=True)
    for _ in range(80):
        denied=api('pulse')
        if denied["phase"]=='ended':break
        time.sleep(.08)
    assert denied["phase"]=="ended" and "login" in denied["note"],denied
    print('Live transport without local provider login is refused without dialing',flush=True)
    api('stop')
    op['nonce']=secrets.token_hex(16)
    creds=root/'.codex/auth.json'
    assert not creds.exists()
    creds.write_text(json.dumps({"tokens": {"access_token":"voice-provider-unit-test-only","account_id":"fixture"}}))
    creds.chmod(0o600)
    def answer():
        rows=[]
        for item in (dict(type='task_started',turn_id='confirmed'),dict(type='user_message',message='Confira o arquivo de teste'),
                     dict(type='agent_reasoning',text='DO_NOT_REPORT'),dict(type='task_complete',turn_id='confirmed',last_agent_message=('Verificação 🌿 '*104)+'Resultado certificado 🌿')):
            rows.append(json.dumps(dict(type="event_msg",payload=item),ensure_ascii=False))
        with station.codexlog.open('a') as f:f.write('\n'.join(rows)+'\n')
    if browser:
        assert browser in ['wk','cr']
        payload=dict(url=server.origin,token=device,out=str(ROOT/'.build/screens'))
        proc=subprocess.Popen(["node",str(ROOT/"tests/voice.mjs"),browser],env=env,cwd=ROOT,stdin=subprocess.PIPE,text=True)
        try:
            proc.stdin.write(json.dumps(payload))
            proc.stdin.close()
            for _ in range(400):
                if station.writes or proc.poll() is not None:break
                time.sleep(.1)
            assert station.writes==[('terminal.send',{'terminal':'t9','text':'Confira o arquivo de teste'})],station.writes
            answer()
            assert proc.wait(timeout=40)==0
        finally:
            if proc.poll() is None:proc.kill();proc.wait()
        assert len(station.writes)==1
        return
    proc=subprocess.Popen(['node',str(ROOT/'tests/fake_voice.mjs')],cwd=ROOT,env=env,stdout=subprocess.PIPE,text=True)
    try:
        assert proc.stdout.readline().strip()=='ready'
        assert api('offer',offer=offer,consent=True)['phase']=='offer'
        api('pulse',409,key=other)
        assert api('stop',key=other)['phase']=='ended'
        reply=await_phase('answer')
        assert reply['sdp'].startswith('v=0')
        assert api('ready')['sdp']==''
        wait=await_phase('confirm')
        assert wait['prompt']=='Confira o arquivo de teste' and wait['user']=='Pode conferir o arquivo?'
        assert station.writes==[]
        api('send',409,item='stale',consent=True)
        api('send',409,item=wait['item'])
        api('send',item=wait['item'],consent=True)
        api('send',409,item=wait['item'],consent=True)
        assert station.writes==[('terminal.send',{'terminal':'t9','text':wait['prompt']})],station.writes
        time.sleep(.8)
        answer()
        for _ in range(70):
            value=api('pulse')
            if value['speaker']=='Arquivo conferido.':break
            assert value['phase']!='ended',value
            time.sleep(.15)
        assert value['speaker']=='Arquivo conferido.',value
        assert proc.stdout.readline().strip()=='reply-ok'
        api('stop')
        api('pulse',409)
        assert len(station.writes)==1
        print('Audio offer, private account boundary, WSS protocol, pending approval, exactly one HC send, final answer & hangup ok')
    finally:
        proc.terminate()
        proc.wait(timeout=5)

def run(browser=None):
    assert __debug__
    assert [name for _,name in socket.if_nameindex()]==["lo"], "Run via unshare -Urn with loopback up"
    directory=Path(os.environ['PASTOR_VOICE_TEST_DIR'])
    assert directory.resolve()==directory and directory.parent==Path('/tmp') and directory.name.startswith('voice-blood-')
    host.BIN=directory/'test-host'
    assert host.BIN.is_file() and not host.BIN.is_symlink()
    with tempfile.TemporaryDirectory(prefix='pastor-voice-',dir='/tmp') as d:
        server=Server(d,PASTOR_CODEX_VOICE='1')
        station=Station(server)
        try:dispatch(Path(d),server,station,browser)
        finally:server.stop();station.stop()
if __name__=='__main__':run(*sys.argv[1:])
