import { describe, expect, it } from 'vitest';
import { parseFrames } from '../src/realtime/stomp-broker';
import { buildVietQrPayload } from '../src/services/payos-service';

describe('STOMP frame parser', () => {
  it('parses CONNECT and SUBSCRIBE frames, skipping heart-beats and unescaping headers', () => {
    const raw = 'CONNECT\naccept-version:1.2\nhost:x\n\n\u0000\n\nSUBSCRIBE\nid:sub-0\ndestination:/topic/tables\nnote:a\\cb\n\n\u0000';
    const frames = parseFrames(raw);
    expect(frames.map((f) => f.command)).toEqual(['CONNECT', 'SUBSCRIBE']);
    expect(frames[1].headers.destination).toBe('/topic/tables');
    expect(frames[1].headers.note).toBe('a:b');
  });

  it('keeps the first value of a repeated header (STOMP 1.2)', () => {
    const [f] = parseFrames('SEND\ndestination:/a\ndestination:/b\n\nhello\u0000');
    expect(f.headers.destination).toBe('/a');
    expect(f.body).toBe('hello');
  });
});

describe('VietQR payload', () => {
  it('builds an EMV payload whose CRC16-CCITT checksum verifies', () => {
    const payload = buildVietQrPayload('970422', '0000000000', 142000, 'ROMS BILL1');
    expect(payload).toContain('A000000727');
    expect(payload).toContain('5406142000');
    const body = payload.slice(0, -4);
    let crc = 0xffff;
    for (const byte of Buffer.from(body, 'utf8')) {
      crc ^= byte << 8;
      for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    expect(payload.slice(-4)).toBe(crc.toString(16).toUpperCase().padStart(4, '0'));
  });
});
