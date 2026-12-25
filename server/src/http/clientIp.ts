import { isIP } from 'node:net';

export type ClientIp = { ok: true; ip: string } | { ok: false };

interface ClientIpSource {
  trustCfConnectingIp: boolean;
  cfConnectingIp: string | null;
  socketAddress: string | undefined;
}

export function resolveClientIp(source: ClientIpSource): ClientIp {
  if (source.trustCfConnectingIp) {
    const header = source.cfConnectingIp?.trim();
    return header && isIP(header) !== 0 ? { ok: true, ip: header } : { ok: false };
  }
  return { ok: true, ip: source.socketAddress ?? 'unknown' };
}

/** One home or phone usually holds a whole IPv6 /64, so every address in it is the same network. */
export function networkOf(ip: string): string {
  if (isIP(ip) !== 6 || ip.startsWith('::ffff:')) return ip;
  const [head, tail] = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(1, -1).split('::');
  const start = head.split(':').filter(Boolean);
  const end = tail?.split(':').filter(Boolean) ?? [];
  const zeros = Array<string>(8 - start.length - end.length).fill('0');
  return `${[...start, ...zeros, ...end].slice(0, 4).join(':')}::/64`;
}
