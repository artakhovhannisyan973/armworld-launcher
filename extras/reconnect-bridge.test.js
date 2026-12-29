const test = require('node:test');
const assert = require('node:assert/strict');
const { startReconnectBridge } = require('../src/reconnect-bridge');
test('bridge requires a capability and issues fresh tickets', async () => {
  let count = 0;
  const bridge = await startReconnectBridge({
    getStatus: async () => ({ online: true }),
    getTicket: async () => (++count).toString(16).padStart(64, '0')
  });
  try {
    assert.equal((await fetch(bridge.url + '/ticket', { method: 'POST' })).status, 403);
    const headers = { Authorization: 'Bearer ' + bridge.secret };
    assert.equal(await (await fetch(bridge.url + '/status', { headers })).text(), 'online');
    const a = await (await fetch(bridge.url + '/ticket', { method: 'POST', headers })).text();
    const b = await (await fetch(bridge.url + '/ticket', { method: 'POST', headers })).text();
    assert.notEqual(a, b);
    assert.match(a, /^[a-f0-9]{64}$/);
  } finally { bridge.close(); }
});
