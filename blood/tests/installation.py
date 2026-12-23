"""Installation smoke, disposable HOME and isolated network. Never touch a live account."""
import json,os,shutil,socket,subprocess,sys,tempfile,time
from pathlib import Path
from urllib.request import urlopen
from host import ROOT

if not __debug__:
    raise SystemExit("isolation assertions required")
if os.getuid()!=0 or Path('/proc/self/uid_map').read_text().split()[-1]!='1':
    raise SystemExit("use unshare -Urn with ip link set lo up")
assert {n for i,n in socket.if_nameindex()}=={'lo'}
with tempfile.TemporaryDirectory(prefix='blood-install-') as root:
    home=Path(root)
    bindir=home/'.local/bin'
    cmd=bindir/'pastor-blood-native'
    runtime=home/'runtime'
    runtime.mkdir(mode=0o700)
    env=dict(PATH=os.environ['PATH'],HOME=root,XDG_RUNTIME_DIR=str(runtime),
             PBHOME=os.getenv('PBHOME',str(Path.home()/'.local/share/pastor-blood')),LANG='C.UTF-8',XDG_SESSION_TYPE='x11')
    def run(*argv):
        return subprocess.check_output(argv,env=env,cwd=ROOT,text=True,stderr=subprocess.PIPE,timeout=12).strip()
    for _ in range(2):
        run(ROOT/'scripts/install-linux.sh')
    assert run(cmd,'version')==(ROOT/'dist/www/build.txt').read_text().strip()
    assert len(list((home/'.local/share/pastor-blood-native/releases').iterdir()))==1
    run('desktop-file-validate',home/'.local/share/applications/pastor-blood-native.desktop')
    codes=set()
    for option in [[],['--next'],['--desktop']]:
        codes.add(run(cmd,*option,'pair'))
    assert len(codes)==3
    assert len(list((home/'.local/state/pastor-blood-native').glob('*/pairing-pending.json')))==3
    def state():
        try:
            with urlopen('http://127.0.0.1:18797/build-info.json',timeout=1) as r:return json.load(r)
        except OSError:return None
    assert not state()
    # Xvfb scope only. The wrapper owns a new private local host.
    proc=subprocess.Popen(['xvfb-run','-a','-s','-screen 0 1280x900x24 -nolisten tcp',
        str(cmd),'desktop'],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    try:
        for _ in range(100):
            if state() or proc.poll() is not None:break
            time.sleep(.08)
        assert state()['scope']=='desktop'
        procs=Path('/proc')
        desk=None
        for _ in range(120):
            for p in procs.glob('[0-9]*'):
                try:exe=os.readlink(p/'exe')
                except OSError:continue
                if exe.startswith(root+'/') and exe.endswith('/dist/pastor-desktop'):desk=p;break
            if desk:break
            time.sleep(.05)
        assert desk
        time.sleep(2)
        assert (desk/'exe').exists()
        assert os.readlink(desk/'exe').startswith(root+'/')
        os.kill(int(desk.name),15)
        proc.wait(timeout=12)
        assert not state()
    finally:
        if proc.poll() is None:proc.terminate();proc.wait(timeout=3)
    print('User-local installer idempotent, desktop file, 3 independent pairing codes, Blood window and loopback lifecycle OK')
