"""Synthetic private HTTPS proxy and WebAuthn authenticator. No personal keys."""
import base64, hashlib, http.client, http.server, json, os, ssl, subprocess, tempfile, threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from station import Station
from host import ROOT, Server

def context(directory):
    key=ec.generate_private_key(ec.SECP256R1())
    pub=key.public_key()
    name=x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME,"localhost")])
    now=datetime.now(timezone.utc)
    cert=(x509.CertificateBuilder().issuer_name(name).subject_name(name).public_key(pub)
            .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(hours=1))
            .not_valid_after(now+timedelta(days=1)).add_extension(x509.SubjectAlternativeName([x509.DNSName("localhost")]),False)
            .sign(key,hashes.SHA256()))
    keyfile=Path(directory)/"test-local.pem"
    keyfile.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption())+cert.public_bytes(serialization.Encoding.PEM))
    target=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    target.load_cert_chain(keyfile)
    digest=hashlib.sha256(pub.public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)).digest()
    return target,base64.b64encode(digest).decode()

class Proxy(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def transfer(self):
        source=http.client.HTTPConnection('127.0.0.1',self.server.port,timeout=15)
        try:
            headers=dict(self.headers)
            headers['Tailscale-User-Login']='operator@fixture.invalid'
            body=self.rfile.read(int(self.headers.get('Content-Length','0'))) or None
            source.request(self.command,self.path,headers=headers,body=body)
            r=source.getresponse()
            self.send_response(r.status)
            for k,v in r.getheaders():
                if k.lower() not in ('connection','date','server'):self.send_header(k,v)
            self.end_headers()
            self.wfile.write(r.read())
        finally: source.close()
    do_GET=transfer
    do_POST=transfer
    do_HEAD=transfer

def run():
    with tempfile.TemporaryDirectory(prefix='pastor-auth-') as directory:
        tls,pub=context(directory)
        proxy=http.server.ThreadingHTTPServer(('127.0.0.1',0),Proxy)
        proxy.socket=tls.wrap_socket(proxy.socket,server_side=True)
        origin=f"https://localhost:{proxy.server_port}"
        server=Server(directory,PASTOR_ORIGIN=origin,PASTOR_TRUSTED_USER="operator@fixture.invalid")
        station=Station(server)
        server.start()
        proxy.port=server.port
        task=threading.Thread(target=proxy.serve_forever,daemon=True)
        task.start()
        try:
            env=dict(os.environ)
            payload=dict(origin=origin,cert=pub,code=server.cli("pair"))
            subprocess.run(["node",str(ROOT/"tests/https.mjs")],check=True,input=json.dumps(payload),text=True,cwd=ROOT,env=env,timeout=70)
        finally:
            proxy.shutdown()
            task.join(2)
            proxy.server_close()
            station.stop()
            server.stop()
if __name__=='__main__': run()
