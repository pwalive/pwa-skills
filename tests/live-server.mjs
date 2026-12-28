// A very small WebSocket server for the tests: short text messages only, no packages.
import { createHash } from 'node:crypto';

/** Answers WebSocket calls on an existing server. `onOpen` gets one connection, `quiet` stops all answers like a dead network. */
export function liveServer(server, onOpen) {
  const live = { calls: [], open: new Set(), quiet: false, at: [] };
  server.on('upgrade', (request, socket) => {
    const url = new URL(request.url, 'http://x');
    live.calls.push(url.search); live.at.push(Date.now());
    socket.on('error', () => {}); socket.on('close', () => live.open.delete(one));
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    const frame = (kind, data) => { if (live.quiet || socket.destroyed) return; const body = Buffer.from(data); socket.write(Buffer.concat([Buffer.from(body.length < 126 ? [0x80 | kind, body.length] : [0x80 | kind, 126, body.length >> 8, body.length & 255]), body])); };
    const one = { got: [], send: (message) => frame(1, JSON.stringify(message)), end: (code) => { frame(8, [code >> 8, code & 255]); socket.end(); }, cut: () => socket.destroy() };
    live.open.add(one);
    let rest = Buffer.alloc(0);
    socket.on('data', (data) => {
      rest = Buffer.concat([rest, data]);
      while (rest.length >= 6) {
        const short = rest[1] & 127; const head = short === 126 ? 4 : 2; const size = short === 126 ? rest.readUInt16BE(2) : short;
        if (rest.length < head + 4 + size) return;
        const mask = rest.subarray(head, head + 4); const text = Buffer.from(rest.subarray(head + 4, head + 4 + size)).map((byte, i) => byte ^ mask[i % 4]).toString(); const kind = rest[0] & 15;
        rest = rest.subarray(head + 4 + size);
        if (kind === 8) { socket.end(); return; }
        if (kind === 1) { one.got.push(text); if (JSON.parse(text).type === 'ping') one.send({ type: 'pong' }); }
      }
    });
    onOpen(one, url.searchParams);
  });
  return live;
}
