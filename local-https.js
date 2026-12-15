import { generateKeyPairSync, X509Certificate, randomBytes, createPublicKey } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

function pemKey(options = {}) {
  return generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({type:'pkcs8',format:'pem',...options});
}

// Only the short-lived server identity is retained. Temporary signing key material is encrypted with a one-use passphrase.
function issue(ips) {
  const dir = mkdtempSync(join(tmpdir(),'reviewer-'));
  function openssl(args,input) {
    const result = spawnSync('openssl',args,{input,cwd:dir,windowsHide:true,timeout:10000});
    if (result.error || result.status !== 0) throw Error(result.error?.message || result.stderr.toString());
    return result.stdout;
  }
  try {
    const passphrase=randomBytes(32).toString('hex'), key = pemKey();
    writeFileSync(join(dir,'issuer.key'),pemKey({cipher:'aes-256-cbc',passphrase}),{mode:0o600});
    writeFileSync(join(dir,'server.key'),key,{mode:0o600});
    const id = randomBytes(4).toString('hex');
    openssl(['req','-new','-x509','-key','issuer.key','-passin','stdin','-days','7','-sha256','-subj','/CN=Reviewer LAN '+id,
      '-addext','basicConstraints=critical,CA:TRUE,pathlen:0','-addext','keyUsage=critical,keyCertSign,cRLSign',
      '-out','root.pem'],passphrase+'\n');
    openssl(['req','-new','-key','server.key','-subj','/CN=Reviewer Party','-out','server.csr']);
    writeFileSync(join(dir,'leaf.cnf'),[
      'basicConstraints=critical,CA:FALSE','keyUsage=critical,digitalSignature,keyEncipherment',
      'extendedKeyUsage=serverAuth','subjectAltName='+ips.map(ip=>'IP:'+ip).join(',')
    ].join('\n'));
    const cert=openssl(['x509','-req','-in','server.csr','-CA','root.pem','-CAkey','issuer.key','-passin','stdin',
      '-set_serial','0x'+randomBytes(16).toString('hex'),'-sha256','-days','6','-extfile','leaf.cnf'],passphrase+'\n');
    return {cert:cert.toString(),key,ca:readFileSync(join(dir,'root.pem'),'utf8')};
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
}

export function localTLS(ips) {
  if (existsSync('cert.pem') && existsSync('key.pem')) {
    return {cert:readFileSync('cert.pem'),key:readFileSync('key.pem')};
  }
  if (!ips.length || process.env.NO_LOCAL_TLS==='1') return;
  try {
    const file='.local-tls/identity.json';
    let identity;
    if (existsSync(file)) {
      const stored=JSON.parse(readFileSync(file,'utf8'));
      const leaf=new X509Certificate(stored.cert);
      if (Date.parse(leaf.validTo)>Date.now()+3600000 && ips.every(ip=>leaf.checkIP(ip)) &&
        leaf.verify(new X509Certificate(stored.ca).publicKey) && leaf.publicKey.equals(createPublicKey(stored.key)))
        identity=stored;
    }
    if (!identity) {
      identity=issue(ips);
      mkdirSync('.local-tls',{recursive:true,mode:0o700});
      writeFileSync(file,JSON.stringify(identity),{mode:0o600});
    }
    const root=new X509Certificate(identity.ca);
    return {cert:identity.cert,key:identity.key,root};
  } catch (err) {
    console.warn('本地 HTTPS 不可用，请检查 OpenSSL 或证书。点按模式仍可用。',err.message);
  }
}


