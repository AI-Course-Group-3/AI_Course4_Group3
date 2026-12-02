import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { toJson } from '../lib/json';

// Minimal in-memory STOMP 1.2 broker over a plain WebSocket at /ws-roms-native.
// It replaces Spring's `enableSimpleBroker("/topic", "/queue")` so the ported client
// (@stomp/stompjs in utils/realtimeSync.ts) works unchanged. Like the old
// WebSocketConfig, clients may only SUBSCRIBE: a client SEND is rejected.

export const STOMP_PATH = '/ws-roms-native';

type Frame = { command: string; headers: Record<string, string>; body: string };

type Client = {
  ws: WebSocket;
  subscriptions: Map<string, string>; // subscription id -> destination
  alive: boolean;
};

const clients = new Set<Client>();
let messageCounter = 0;

const escapeHeader = (v: string) => v.replace(/\\/g, '\\\\').replace(/\r/g, '\\r').replace(/\n/g, '\\n').replace(/:/g, '\\c');
const unescapeHeader = (v: string) =>
  v.replace(/\\(.)/g, (_m, c: string) => (c === 'n' ? '\n' : c === 'r' ? '\r' : c === 'c' ? ':' : c));

function serialize(command: string, headers: Record<string, string>, body = ''): string {
  const lines = [command];
  for (const [k, v] of Object.entries(headers)) lines.push(`${escapeHeader(k)}:${escapeHeader(v)}`);
  return `${lines.join('\n')}\n\n${body}\u0000`;
}

export function parseFrames(raw: string): Frame[] {
  const frames: Frame[] = [];
  for (const chunk of raw.split('\u0000')) {
    const text = chunk.replace(/^[\r\n]+/, ''); // heart-beats are bare EOLs
    if (!text) continue;
    const sep = text.search(/\r?\n\r?\n/);
    const head = sep === -1 ? text : text.slice(0, sep);
    const body = sep === -1 ? '' : text.slice(sep).replace(/^\r?\n\r?\n/, '');
    const [command, ...headerLines] = head.split(/\r?\n/);
    const headers: Record<string, string> = {};
    for (const line of headerLines) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const key = unescapeHeader(line.slice(0, idx));
      if (!(key in headers)) headers[key] = unescapeHeader(line.slice(idx + 1)); // first value wins (STOMP 1.2)
    }
    frames.push({ command: command.trim(), headers, body });
  }
  return frames;
}

function handleFrame(client: Client, frame: Frame) {
  switch (frame.command) {
    case 'CONNECT':
    case 'STOMP':
      // heart-beat 0,0: the server does not require or send STOMP heart-beats; liveness uses WebSocket pings.
      client.ws.send(serialize('CONNECTED', { version: '1.2', 'heart-beat': '0,0', server: 'roms-express/1.0' }));
      break;
    case 'SUBSCRIBE': {
      const id = frame.headers.id;
      const destination = frame.headers.destination;
      if (id && destination) client.subscriptions.set(id, destination);
      break;
    }
    case 'UNSUBSCRIBE':
      if (frame.headers.id) client.subscriptions.delete(frame.headers.id);
      break;
    case 'SEND':
      client.ws.send(
        serialize('ERROR', { message: 'Client không được phép gửi tin nhắn trực tiếp qua broker WebSocket' }, frame.headers.destination ?? ''),
      );
      break;
    case 'DISCONNECT':
      if (frame.headers.receipt) client.ws.send(serialize('RECEIPT', { 'receipt-id': frame.headers.receipt }));
      client.ws.close();
      break;
    default:
      break;
  }
  if (frame.headers.receipt && frame.command !== 'DISCONNECT' && frame.command !== 'CONNECT') {
    client.ws.send(serialize('RECEIPT', { 'receipt-id': frame.headers.receipt }));
  }
}

/** Broadcast a JSON payload to every subscriber of `destination` (SimpMessagingTemplate.convertAndSend). */
export function publishToDestination(destination: string, payload: unknown): void {
  const body = toJson(payload);
  for (const client of clients) {
    for (const [subId, dest] of client.subscriptions) {
      if (dest !== destination || client.ws.readyState !== client.ws.OPEN) continue;
      messageCounter += 1;
      client.ws.send(
        serialize(
          'MESSAGE',
          {
            subscription: subId,
            'message-id': `roms-${messageCounter}`,
            destination,
            'content-type': 'application/json',
            'content-length': String(Buffer.byteLength(body, 'utf8')),
          },
          body,
        ),
      );
    }
  }
}

export function connectedClientCount(): number {
  return clients.size;
}

/** Attach the broker to the HTTP server (handles the WebSocket upgrade on STOMP_PATH). */
export function attachStompBroker(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (pathname !== STOMP_PATH && pathname !== `${STOMP_PATH}/`) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    const client: Client = { ws, subscriptions: new Map(), alive: true };
    clients.add(client);
    ws.on('pong', () => {
      client.alive = true;
    });
    ws.on('message', (data) => {
      try {
        for (const frame of parseFrames(data.toString())) handleFrame(client, frame);
      } catch (err) {
        console.warn('[WS STOMP] Lỗi xử lý frame:', err);
      }
    });
    ws.on('close', () => clients.delete(client));
    ws.on('error', () => clients.delete(client));
  });

  const pingTimer = setInterval(() => {
    for (const client of clients) {
      if (!client.alive) {
        client.ws.terminate();
        clients.delete(client);
        continue;
      }
      client.alive = false;
      client.ws.ping();
    }
  }, 25_000);
  pingTimer.unref();
  wss.on('close', () => clearInterval(pingTimer));
  return wss;
}
