import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerProfileTransport } from '../npm-package/lib/profile-transport.js';

function owner(connection = {}) {
  const disposers = [];
  const routes = [];
  const webServer = { register(route) { routes.push(route); return () => routes.splice(routes.indexOf(route), 1); } };
  const child = { connection, webServer,
    effect(callback) { const dispose = callback(); if (typeof dispose === 'function') disposers.push(dispose); return dispose; },
    // 0.3.0 resolves the WebServer through the service key (`owner.get('webServer')`)
    // instead of the `owner.webServer` property 0.2.x read, so the fixture offers
    // both shapes and the extracted register() decides which one is real.
    get(name) { return name === 'webServer' ? webServer : undefined; },
  };
  return { child, routes, dispose() { for (const cleanup of disposers.reverse()) cleanup(); } };
}

test('transport imports the native registration method and passes the injected caller explicitly', async () => {
  const { child, dispose } = owner({ marker: 'connection' });
  const handler = () => {};
  const marker = {};
  class HostConnectionService { register(ctx, channel, callback) {
    assert.equal(this, child.connection);
    assert.equal(ctx, child);
    assert.equal(channel, '/omds');
    assert.equal(callback, handler);
    return marker;
  } }
  assert.equal(await registerProfileTransport(child, handler, async (ctx, name) => {
    assert.equal(ctx, child);
    assert.equal(name, '@deepseek-ai/dsh-client-connection');
    return { HostConnectionService };
  }), marker);
  dispose();
});

test('disposed injection cannot register after an asynchronous host import finishes', async () => {
  const { child, dispose } = owner();
  let finish;
  const pending = registerProfileTransport(child, () => {}, () => new Promise(resolve => { finish = resolve; }));
  dispose();
  finish({ HostConnectionService: class { register() { assert.fail('late route registration'); } } });
  await pending;
});

test('missing native registration and failed imports are not silently swallowed', async () => {
  await assert.rejects(registerProfileTransport(owner().child, () => {}, async () => ({})), /native RPC registration/);
  await assert.rejects(registerProfileTransport(owner().child, () => {}, async () => { throw Error('host unavailable'); }), /host unavailable/);
});

const referenceDir = process.env.DSH_HOST_REFERENCE_DIR
  ? resolve(process.env.DSH_HOST_REFERENCE_DIR)
  : fileURLToPath(new URL('../../dsh-host-reference/dsh/node_modules/', import.meta.url));
const connectionFile = join(referenceDir, '@deepseek-ai', 'dsh-client-connection', 'lib', 'index.js');
const skip = existsSync(connectionFile) ? false
  : `Host transport integration unavailable at ${connectionFile}; set DSH_HOST_REFERENCE_DIR to a host node_modules root containing @deepseek-ai.`;

test('actual host register fences before bridge, forwards native handler and peer, and cleans up the caller route', { skip }, async () => {
  // Execute the real exported service's register method. Protocol helper seams
  // deliberately remain unchanged identities; full HTTP/schema/abort acceptance
  // belongs to the web-composition smoke, not to a fabricated wire implementation.
  const source = readFileSync(connectionFile, 'utf8');
  const begin = source.indexOf('\tregister(owner, channel, handler) {');
  const end = source.indexOf('\n\tregisterInterceptor(', begin);
  assert.ok(begin >= 0 && end > begin, 'real HostConnectionService.register source');
  const method = source.slice(begin, end).replace(/^\tregister\(/, 'function register(');
  // 0.2.x reads the admission verdict inside the handler; 0.3.0 declares
  // `auth: 'required'` on the route and lets the WebServer refuse first, so the
  // per-request fence assertion follows whichever shape this host ships.
  const fencesInHandler = /\badmission\b/.test(method);
  let bridged = 0;
  const peer = {};
  const signal = new AbortController().signal;
  const callback = async (endpoint, payload, cancel, actualPeer) => {
    assert.equal(endpoint, 'profile-list');
    assert.deepEqual(payload, {});
    assert.equal(cancel, signal);
    assert.equal(actualPeer, peer);
    return { ok: true, value: ['profile'] };
  };
  const nativeFetchHandler = {};
  let registrationPeer;
  const register = new Function('assertChannel', 'rpcFetchHandler', 'bridge', `return (${method});`)(
    channel => assert.equal(channel, '/omds'),
    (channel, handler, actualPeer) => {
      assert.equal(handler, callback);
      // 0.2.0 hands the peer to rpcFetchHandler at registration; 0.2.1 hands it
      // to the request bridge instead, so it is undefined here by design.
      if (actualPeer !== undefined) assert.equal(actualPeer, peer);
      registrationPeer = actualPeer;
      nativeFetchHandler.invoke = (requestPeer = registrationPeer) => handler('profile-list', {}, signal, requestPeer);
      return nativeFetchHandler;
    },
    async (req, res, handler, requestPeer) => {
      bridged++;
      assert.equal(handler, nativeFetchHandler);
      res.result = await handler.invoke(requestPeer);
    },
  );
  const connection = { operator: peer, admit: req => req.admission };
  const fixture = owner(connection);
  await registerProfileTransport(fixture.child, callback, async () => ({ HostConnectionService: { prototype: { register } } }));
  assert.equal(fixture.routes.length, 1);
  const route = fixture.routes[0];
  assert.equal(route.kind, 'prefix');
  assert.equal(route.path, '/omds');
  if (fencesInHandler) {
    for (const rejection of [401, 403]) {
      const res = { writeHead(status) { this.status = status; }, end(text) { this.text = text; } };
      await route.handler({ admission: { rejection } }, res);
      assert.equal(res.status, rejection);
      assert.equal(res.text, rejection === 401 ? 'unauthorized' : 'forbidden');
      assert.equal(bridged, 0, 'denial happens before any parsing/backend bridge');
    }
  } else {
    assert.equal(route.auth, 'required', 'the route declares the admission fence to the WebServer');
  }
  const response = {};
  await route.handler({ admission: { peer } }, response, peer);
  assert.deepEqual(response.result, { ok: true, value: ['profile'] });
  assert.equal(bridged, 1);
  fixture.dispose();
  assert.equal(fixture.routes.length, 0, 'caller-owned route cleanup');
});
