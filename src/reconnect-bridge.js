const http = require('node:http');
const crypto = require('node:crypto');

async function startReconnectBridge({ getStatus, getTicket }) {
  const secret = crypto.randomBytes(32).toString('hex');
  const expected = Buffer.from('Bearer ' + secret);
  const server = http.createServer(async (req, res) => {
    const auth = Buffer.from(req.headers.authorization || '');
    if (auth.length !== expected.length || !crypto.timingSafeEqual(auth, expected)) {
      res.writeHead(403).end(); return;
    }
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.method === 'GET' && req.url === '/status') {
        const status = await getStatus();
        res.writeHead(200).end(status.online ? 'online' : 'offline');
      } else if (req.method === 'POST' && req.url === '/ticket') {
        const ticket = await getTicket();
        if (!/^[a-f0-9]{64}$/.test(ticket)) throw new Error('Invalid ticket');
        res.writeHead(200).end(ticket);
      } else res.writeHead(404).end();
    } catch {
      res.writeHead(503).end();
    }
  });
  server.requestTimeout = 15000;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    secret,
    close: () => server.close()
  };
}
module.exports = { startReconnectBridge };
