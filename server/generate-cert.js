const crypto = require('crypto');
const fs = require('fs');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
});

const cert = crypto.createCertificate({
  subject: { CN: '192.168.1.4' },
  issuer: { CN: '192.168.1.4' },
  days: 365,
  altNames: [{ type: 7, ip: '192.168.1.4' }],
  privateKey,
  publicKey,
});

fs.writeFileSync('192.168.1.4+3-key.pem', privateKey.export({ type: 'pkcs1', format: 'pem' }));
fs.writeFileSync('192.168.1.4+3.pem', cert);
console.log('✅ Certificate files created.'); 