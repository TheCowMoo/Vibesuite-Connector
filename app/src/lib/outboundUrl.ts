import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { env } from '../config/env';

/**
 * Guard for requests the server makes to an address somebody typed into a settings page: webhook
 * URLs and a custom AI endpoint.
 *
 * Without it, a workspace admin can enter an address that only the server can reach — Redis and
 * the worker on the Docker network, the host's loopback, or a cloud metadata service — and have
 * the server send requests there on their behalf. Checking the text of the URL is not enough: a
 * public-looking name can resolve to a private address, and a public server can redirect to one.
 * So the check runs three times: on the URL as written, on every address the name resolves to at
 * connect time, and on every redirect.
 *
 * `ALLOW_PRIVATE_OUTBOUND_URLS=true` switches it off, for local development or a self-hosted AI
 * gateway on the same private network.
 */

const blocked = new net.BlockList();
// IPv4: "this network", private ranges, carrier-grade NAT, loopback, link-local (cloud metadata
// lives at 169.254.169.254), protocol assignments, benchmarking, multicast and reserved.
for (const [prefix, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(prefix, bits, 'ipv4');
}
// IPv6: unspecified, loopback, unique-local, link-local and multicast.
blocked.addAddress('::', 'ipv6');
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 10, 'ipv6');
blocked.addSubnet('ff00::', 8, 'ipv6');

const V4_MAPPED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

/** True for an address that is not on the public internet. Anything unparseable is blocked. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, '');
  const mapped = V4_MAPPED.exec(ip);
  if (mapped) return blocked.check(mapped[1], 'ipv4');
  const family = net.isIP(ip);
  if (family === 4) return blocked.check(ip, 'ipv4');
  if (family === 6) {
    // The hex form of an IPv4-mapped address (::ffff:7f00:1) is still IPv4 underneath.
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (hex) {
      const hi = parseInt(hex[1], 16);
      const lo = parseInt(hex[2], 16);
      return blocked.check(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`, 'ipv4');
    }
    return blocked.check(ip, 'ipv6');
  }
  return true;
}

function hostProblem(hostname: string): string | null {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!host) return 'the address has no host name';
  if (net.isIP(host)) {
    return isPrivateAddress(host) ? 'it points at a private or internal address' : null;
  }
  // Names that only mean something inside a private network: localhost, Docker service names
  // such as "redis" (no dot), and the conventional internal suffixes.
  if (host === 'localhost' || !host.includes('.') || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)) {
    return 'it points at a private or internal address';
  }
  return null;
}

/**
 * Why this URL may not be requested, or null when it is fine. Use it when a URL is saved, so the
 * person gets the reason straight away instead of a failed delivery later.
 */
export function outboundUrlProblem(raw: string, allowPrivate: boolean = env.ALLOW_PRIVATE_OUTBOUND_URLS): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'it is not a valid URL';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'it must start with http:// or https://';
  if (allowPrivate) return null;
  return hostProblem(url.hostname);
}

export class BlockedOutboundUrlError extends Error {
  readonly code = 'EBLOCKED_OUTBOUND_URL';
  constructor(reason: string) {
    super(`request blocked: ${reason}`);
    this.name = 'BlockedOutboundUrlError';
  }
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address?: string | dns.LookupAddress[],
  family?: number,
) => void;

/**
 * DNS lookup that refuses a name resolving to a private address. It runs as part of opening the
 * connection, so the address that was checked is the address that is used.
 */
export function guardedLookup(hostname: string, options: dns.LookupOptions | LookupCallback, callback?: LookupCallback): void {
  const cb = (typeof options === 'function' ? options : callback) as LookupCallback;
  const opts: dns.LookupOptions = typeof options === 'function' ? {} : options;
  dns.lookup(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return cb(err);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((entry) => isPrivateAddress(entry.address))) {
      return cb(new BlockedOutboundUrlError(`${hostname} resolves to a private or internal address`));
    }
    if (opts.all) return cb(null, list);
    return cb(null, list[0].address, list[0].family);
  });
}

let guardedAgents: { httpAgent: http.Agent; httpsAgent: https.Agent } | undefined;

function agents(): { httpAgent: http.Agent; httpsAgent: https.Agent } {
  if (!guardedAgents) {
    const lookup = guardedLookup as unknown as net.LookupFunction;
    guardedAgents = {
      httpAgent: new http.Agent({ lookup } as http.AgentOptions),
      httpsAgent: new https.Agent({ lookup } as https.AgentOptions),
    };
  }
  return guardedAgents;
}

/** Axios options that apply the guard to the connection and to every redirect. */
export function guardedRequestConfig(allowPrivate: boolean = env.ALLOW_PRIVATE_OUTBOUND_URLS): AxiosRequestConfig {
  if (allowPrivate) return {};
  return {
    ...agents(),
    maxRedirects: 3,
    // A name is checked when it is resolved; an address written straight into a redirect is not
    // resolved at all, so check it here.
    beforeRedirect: (options: Record<string, unknown>) => {
      const problem = hostProblem(String(options.hostname ?? ''));
      if (problem) throw new BlockedOutboundUrlError(`a redirect was refused because ${problem}`);
    },
  };
}

/** Throws when the URL may not be requested. */
export function assertOutboundUrl(raw: string, allowPrivate: boolean = env.ALLOW_PRIVATE_OUTBOUND_URLS): void {
  const problem = outboundUrlProblem(raw, allowPrivate);
  if (problem) throw new BlockedOutboundUrlError(problem);
}

/** POST to an address a user configured, with the guard applied. */
export async function postToUserUrl<T = unknown>(
  url: string,
  payload: unknown,
  config: AxiosRequestConfig = {},
): Promise<AxiosResponse<T>> {
  assertOutboundUrl(url);
  return axios.post<T>(url, payload, { ...config, ...guardedRequestConfig() });
}
