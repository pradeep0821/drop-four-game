import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import tls from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDbPool, resolveSslConfig, stripConflictingSslParams } from './index.js';

describe('@arcade/db TLS & Pool configuration', () => {
  let certDir = '';
  let caPem = '';
  let otherCaPem = '';
  let serverKey = '';
  let serverCert = '';

  beforeAll(() => {
    certDir = mkdtempSync(join(tmpdir(), 'arcade-pg-tls-'));
    // 1. Trusted CA
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', join(certDir, 'ca.key'),
      '-out', join(certDir, 'ca.crt'),
      '-days', '1',
      '-subj', '/CN=ArcadeTestCA',
    ]);
    // 2. Untrusted CA
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', join(certDir, 'other-ca.key'),
      '-out', join(certDir, 'other-ca.crt'),
      '-days', '1',
      '-subj', '/CN=UntrustedCA',
    ]);
    // 3. Server CSR + Cert signed by Trusted CA with SAN=DNS:localhost
    execFileSync('openssl', [
      'req', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', join(certDir, 'server.key'),
      '-out', join(certDir, 'server.csr'),
      '-subj', '/CN=localhost',
    ]);
    execFileSync('openssl', [
      'x509', '-req',
      '-in', join(certDir, 'server.csr'),
      '-CA', join(certDir, 'ca.crt'),
      '-CAkey', join(certDir, 'ca.key'),
      '-CAcreateserial',
      '-out', join(certDir, 'server.crt'),
      '-days', '1',
      '-extfile', '/dev/stdin',
    ], { input: 'subjectAltName=DNS:localhost\n' });

    caPem = readFileSync(join(certDir, 'ca.crt'), 'utf8');
    otherCaPem = readFileSync(join(certDir, 'other-ca.crt'), 'utf8');
    serverKey = readFileSync(join(certDir, 'server.key'), 'utf8');
    serverCert = readFileSync(join(certDir, 'server.crt'), 'utf8');
  });

  afterAll(() => {
    if (certDir) {
      rmSync(certDir, { recursive: true, force: true });
    }
  });

  it('strips conflicting SSL params from connectionString when explicit ssl object is supplied', () => {
    const cleaned = stripConflictingSslParams(
      'postgres://user:pass@db.example.com:5432/arcade?sslmode=require&application_name=api',
    );
    expect(cleaned).toBe('postgres://user:pass@db.example.com:5432/arcade?application_name=api');

    const resolved = resolveSslConfig(
      'postgres://user:pass@db.example.com:5432/arcade?sslmode=disable',
      { ssl: 'verify-full', caCertPem: caPem, nodeEnv: 'production' },
    );
    expect(resolved.connectionString).not.toContain('sslmode=');
    expect(resolved.ssl).toEqual({ rejectUnauthorized: true, ca: caPem });
  });

  it('fails closed in production when CA is missing, unreadable, or ssl is downgraded', () => {
    expect(() =>
      resolveSslConfig('postgres://u:p@db.example.com:5432/db', { nodeEnv: 'production' }),
    ).toThrow(/requires PGSSLROOTCERT or DATABASE_CA_CERT/);

    expect(() =>
      resolveSslConfig('postgres://u:p@db.example.com:5432/db', { nodeEnv: 'production', ssl: false }),
    ).toThrow(/Refusing to disable PostgreSQL TLS in production/);

    expect(() =>
      resolveSslConfig('postgres://u:p@db.example.com:5432/db', {
        nodeEnv: 'production',
        ssl: { rejectUnauthorized: false },
      }),
    ).toThrow(/Refusing rejectUnauthorized: false/);

    expect(() =>
      resolveSslConfig('postgres://u:p@db.example.com:5432/db', {
        nodeEnv: 'production',
        sslRootCertPath: join(certDir, 'nonexistent-ca.crt'),
      }),
    ).toThrow();
  });

  function startMockPgTlsServer(): Promise<{ port: number; close: () => Promise<void> }> {
    return new Promise((resolve) => {
      const net = require('node:net') as typeof import('node:net');
      const server = net.createServer((socket) => {
        socket.once('data', (chunk) => {
          // PostgreSQL SSLRequest startup packet (length=8, code=80877103)
          if (chunk.length >= 8 && chunk.readInt32BE(4) === 80877103) {
            socket.write('S');
            const tlsSocket = new tls.TLSSocket(socket, {
              isServer: true,
              key: serverKey,
              cert: serverCert,
            });
            // Send PG ErrorResponse after TLS handshake completes so client cleanly receives PG error
            tlsSocket.on('data', () => {
              const msg = Buffer.from('Mmock-pg-tls-ok\0\0', 'utf8');
              const pkt = Buffer.alloc(5 + msg.length);
              pkt[0] = 0x45; // 'E' ErrorResponse
              pkt.writeInt32BE(4 + msg.length, 1);
              msg.copy(pkt, 5);
              tlsSocket.end(pkt);
            });
            tlsSocket.on('error', () => {});
          } else {
            socket.destroy();
          }
        });
      });
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as import('node:net').AddressInfo;
        resolve({
          port: addr.port,
          close: () => new Promise<void>((res) => server.close(() => res())),
        });
      });
    });
  }

  it('verifies real pg driver TLS: valid CA + hostname succeeds, invalid CA fails, hostname mismatch fails', async () => {
    const srv = await startMockPgTlsServer();
    try {
      // 1. Valid CA via PGSSLROOTCERT + matching hostname (localhost) -> reaches PG protocol ('mock-pg-tls-ok')
      const validPool = createDbPool(`postgres://u:p@localhost:${srv.port}/arcade?sslmode=disable`, {
        ssl: 'verify-full',
        sslRootCertPath: join(certDir, 'ca.crt'),
        nodeEnv: 'production',
      });
      await expect(validPool.query('SELECT 1')).rejects.toThrow(/mock-pg-tls-ok/);
      await validPool.end();

      // 2. Invalid/untrusted CA -> TLS handshake fails before PG protocol
      const invalidCaPool = createDbPool(`postgres://u:p@localhost:${srv.port}/arcade`, {
        ssl: 'verify-full',
        caCertPem: otherCaPem,
        nodeEnv: 'production',
      });
      await expect(invalidCaPool.query('SELECT 1')).rejects.toThrow(/self-signed certificate|unable to verify|certificate/i);
      await invalidCaPool.end();

      // 3. Hostname mismatch (127.0.0.1 vs SAN=DNS:localhost) -> rejected by verify-full
      const mismatchPool = createDbPool(`postgres://u:p@127.0.0.1:${srv.port}/arcade`, {
        ssl: 'verify-full',
        caCertPem: caPem,
        nodeEnv: 'production',
      });
      await expect(mismatchPool.query('SELECT 1')).rejects.toThrow(/ERR_TLS_CERT_ALTNAME_INVALID|IP: 127\.0\.0\.1|altname/i);
      await mismatchPool.end();
    } finally {
      await srv.close();
    }
  });
});
