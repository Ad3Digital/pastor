"""Isolated WebAuthn ES256 interoperability against the actual Blood HTTP server."""
from host import Server
from pathlib import Path
import base64
import hashlib
import json
import secrets
import tempfile
import time
import unittest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec

def b(value):
    return base64.urlsafe_b64encode(value).decode().rstrip('=')

class Passkeys(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.old=Path(temp.name)/"previous"
        self.old.mkdir(mode=0o700)
        self.host="fixture.invalid"
        self.origin="https://"+self.host+":8443"
        self.s=Server(temp.name,PASTOR_ORIGIN=self.origin,PASTOR_IMPORT_DIR=str(self.old))
        self.s.start()
        self.addCleanup(self.s.stop)
        self.h={"Host":self.host+":8443","Origin":self.origin}
        self.token=self.s.pair("Telefone",headers=self.h)
        self.key=ec.generate_private_key(ec.SECP256R1())
        n=self.key.public_key().public_numbers()
        self.cose=bytes.fromhex("a5010203262001215820")+n.x.to_bytes(32,'big')+bytes.fromhex('225820')+n.y.to_bytes(32,'big')
        self.id=secrets.token_bytes(32)

    def begin(self,op):
        status,data,_=self.s.call("/api/passkey/"+op+"/begin",{},self.token if op=="register" else "",headers=self.h)
        self.assertEqual(status,200)
        return data['challenge']

    def reply(self,op,count=0,label="Tablet",challenge=None,*,other=None,flags=5,origin=None,cross=False):
        client=json.dumps({'type':'webauthn.create' if op=="register" else 'webauthn.get',
                           'challenge':challenge or self.begin(op),'origin':origin or self.origin,'crossOrigin':cross}).encode()
        auth=hashlib.sha256(self.host.encode()).digest()+bytes([flags|(64 if op=="register" else 0)])+count.to_bytes(4,'big')
        if op=="register":
            auth+=bytes(16)+len(self.id).to_bytes(2,'big')+self.id+self.cose
        sig=(other or self.key).sign(auth+hashlib.sha256(client).digest(),ec.ECDSA(hashes.SHA256()))
        return dict(id=b(self.id),auth=b(auth),client=b(client),label=label,signature=b(sig))

    def send(self,op,answer,expect=200):
        status,data,_=self.s.call("/api/passkey/"+op,answer,self.token if op=="register" else "",headers=self.h)
        self.assertEqual(status,expect,data.get('error'))
        return data

    def test_user_verified_login(self):
        self.send('register',self.reply('register'))
        proof=self.reply('login',1)
        result=self.send('login',proof)
        self.assertEqual(self.s.call('/api/devices',token=result['token'],headers=self.h)[0],200)
        self.send('login',proof,403)
        self.send('login',self.reply('login',1,"Clone"),403)
        self.send('login',self.reply('login',2,"Outro"))
        self.s.cli("revoke","Telefone")
        self.assertEqual(self.s.call('/api/devices',token=result['token'],headers=self.h)[0],403)
        self.send('login',self.reply('login',3,'Terceiro'),403)

    def test_cross_origin_and_absent_verification(self):
        self.send('register',self.reply('register',flags=1),403)
        self.send('register',self.reply('register'))
        for options in [{"flags":1},{"origin":"https://wrong.invalid"},{"cross":True},
                        {"other":ec.generate_private_key(ec.SECP256R1())}]:
            self.send('login',self.reply('login',**options),403)
        self.send('login',self.reply('login',challenge=self.begin('register')),403)

    def test_existing_account(self):
        token=secrets.token_urlsafe(32)
        (self.old/'paired-devices.json').write_text(json.dumps({"devices":[
           dict(label="Antigo",tokenHash=hashlib.sha256(token.encode()).hexdigest(),createdAt=100,lastSeenAt=200)]}))
        keyfile=self.old/'passkeys.json'
        source=json.dumps([dict(id=b(self.id),publicKey=b(self.cose),counter=0,createdBy="Antigo",createdAt=200,transports=["internal"])])
        keyfile.write_text(source)
        login=self.send('login',self.reply('login',0))
        self.assertEqual(keyfile.read_text(),source)
        self.assertEqual(self.s.call('/api/devices',token=login['token'],headers=self.h)[0],200)
        (self.old/'paired-devices.json').write_text('{"devices":[]}')
        self.assertEqual(self.s.call('/api/devices',token=login['token'],headers=self.h)[0],403)

if __name__=='__main__':
    unittest.main()
