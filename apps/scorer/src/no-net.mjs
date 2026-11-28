// Preloaded with `node --import <this file>` into every sandboxed scoring process (the checker child and the
// QA test-file grandchild). It replaces every outbound network entry point of Node with a throwing stub.
//
// It also disables the in-process inspector API (see the bottom of this file).
//
// Why a JS preload: Node 22/24's permission model (--permission) covers fs, child processes, workers, addons,
// WASI and the inspector, but NOT the network. process.binding()/internalBinding are blocked by --permission,
// so code in the sandbox cannot reach the raw tcp/udp/cares bindings underneath these modules. Inbound listening
// (net.Server.listen) is left alone: the web-development checker serves the unpacked site on 127.0.0.1.
//
// Limits (documented in apps/scorer/SECURITY.md): this is a same-process control. It holds only while
// --permission is on (otherwise process.binding would bypass it). Chromium, started by browser checkers, is a
// separate program and is NOT covered: it is restricted by its launch flags and by page routes instead.
import { createRequire, syncBuiltinESMExports } from 'node:module';

const require = createRequire(import.meta.url);
const DENY = 'network access is disabled in the scorer sandbox';
function blocked() {
  const e = new Error(DENY);
  e.code = 'ERR_SANDBOX_NO_NET';
  throw e;
}
async function blockedAsync() { blocked(); }
function lock(obj, key, value) {
  try { Object.defineProperty(obj, key, { value, writable: false, configurable: false, enumerable: true }); }
  catch { try { obj[key] = value; } catch { /* ignore */ } }
}

// Load every module first: some builtins assign to prototypes they inherit (https.Agent from http.Agent), which
// would fail once a parent prototype property is locked.
const MODS = ['node:net', 'node:tls', 'node:http', 'node:https', 'node:http2', 'node:dns', 'node:dns/promises', 'node:dgram', 'node:inspector', 'node:inspector/promises'];
for (const m of MODS) { try { require(m); } catch { /* not present in this Node version */ } }

const net = require('node:net');
lock(net, 'connect', blocked);
lock(net, 'createConnection', blocked);
lock(net.Socket.prototype, 'connect', blocked);

const tls = require('node:tls');
lock(tls, 'connect', blocked);

for (const name of ['node:http', 'node:https']) {
  const m = require(name);
  lock(m, 'request', blocked);
  lock(m, 'get', blocked);
  lock(m, 'ClientRequest', function ClientRequest() { blocked(); });
  if (m.Agent?.prototype) lock(m.Agent.prototype, 'createConnection', blocked);
  if (m.globalAgent) { try { m.globalAgent.createConnection = blocked; } catch { /* ignore */ } }
}

const http2 = require('node:http2');
lock(http2, 'connect', blocked);

const dns = require('node:dns');
// net.Server.listen(port, '127.0.0.1') calls dns.lookup on the literal; an IP literal never leaves the process,
// so lookups of IP literals are still answered (by the original function). Every name lookup throws.
const origLookup = dns.lookup;
const origLookupP = dns.promises?.lookup;
const DNS_FNS = ['lookup', 'lookupService', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname', 'resolveMx', 'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse'];
for (const f of DNS_FNS) {
  if (f === 'lookup') continue;
  if (typeof dns[f] === 'function') lock(dns, f, blocked);
  if (dns.Resolver?.prototype && typeof dns.Resolver.prototype[f] === 'function') lock(dns.Resolver.prototype, f, blocked);
  if (dns.promises && typeof dns.promises[f] === 'function') lock(dns.promises, f, blockedAsync);
  if (dns.promises?.Resolver?.prototype && typeof dns.promises.Resolver.prototype[f] === 'function') lock(dns.promises.Resolver.prototype, f, blockedAsync);
}
lock(dns, 'lookup', function lookup(host, ...rest) { if (typeof host === 'string' && net.isIP(host)) return origLookup.call(this, host, ...rest); blocked(); });
if (dns.promises && origLookupP) lock(dns.promises, 'lookup', async function lookup(host, ...rest) { if (typeof host === 'string' && net.isIP(host)) return origLookupP.call(this, host, ...rest); blocked(); });
try {
  const dnsp = require('node:dns/promises');
  for (const f of DNS_FNS) {
    if (f === 'lookup' && dnsp === dns.promises) continue;
    if (typeof dnsp[f] === 'function') lock(dnsp, f, f === 'lookup' ? dns.promises.lookup : blockedAsync);
    if (dnsp.Resolver?.prototype && typeof dnsp.Resolver.prototype[f] === 'function') lock(dnsp.Resolver.prototype, f, blockedAsync);
  }
} catch { /* ignore */ }

const dgram = require('node:dgram');
lock(dgram, 'createSocket', blocked);
for (const f of ['send', 'connect', 'bind', 'addMembership']) if (typeof dgram.Socket.prototype[f] === 'function') lock(dgram.Socket.prototype, f, blocked);

for (const g of ['fetch', 'WebSocket', 'EventSource']) {
  lock(globalThis, g, g === 'fetch' ? blockedAsync : function Blocked() { blocked(); });
}

// The QA base run needs --allow-inspector for node:test coverage (the test runner uses the internal profiler
// binding, not the public module). The public inspector API could be used to pause inside Node internals and reach
// internalBinding (which would undo every stub above), so in-process sessions and inspector.open are disabled.
for (const name of ['node:inspector', 'node:inspector/promises']) {
  let m;
  try { m = require(name); } catch { continue; }
  lock(m, 'open', blocked);
  if (m.Session?.prototype) for (const f of ['connect', 'connectToMainThread', 'post']) lock(m.Session.prototype, f, blocked);
}

// keep `import { connect } from 'node:net'` style named ESM exports in step with the patched CJS objects
syncBuiltinESMExports();
