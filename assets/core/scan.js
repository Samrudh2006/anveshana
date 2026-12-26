/* On-demand host exposure scan, behind the authorization gate.
 *
 * This is Shodan's per-host behaviour done live: resolve, connect, read the
 * banner, pull the certificate, read the headers. It is not a global index and
 * does not pretend to be one - it only knows what it just saw on one host.
 *
 * Every scan goes through refuseIfNotAuthorized() first, with the declaration
 * recorded in the case. There is no path that opens a socket without it.
 */
import net from "node:net";
import tls from "node:tls";
import dns from "node:dns/promises";
import { refuseIfNotAuthorized } from "./authorize.js";

export const PORTS = [
  { port: 21, service: "ftp" }, { port: 22, service: "ssh" }, { port: 23, service: "telnet" },
  { port: 25, service: "smtp" }, { port: 80, service: "http" }, { port: 443, service: "https" },
  { port: 3306, service: "mysql" }, { port: 5432, service: "postgres" }, { port: 6379, service: "redis" },
  { port: 8080, service: "http-alt" }, { port: 8443, service: "https-alt" }, { port: 27017, service: "mongodb" }
];

const MANAGEMENT = new Set([21, 22, 23, 3306, 5432, 6379, 27017]);

function connect(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = net.connect({ host, port });
    let banner = "";
    let done = false;
    const finish = (open, error) => {
      if (done) return;
      done = true;
      try { socket.destroy(); } catch {}
      resolve({ port, open, ms: Date.now() - started, banner: banner.replace(/[\r\n]+/g, " ").trim().slice(0, 120) || null, error: error || null });
    };
    // The timeout is a connect timeout, not an idle timeout: a service that
    // accepts the connection and then says nothing (an HTTP server waits for a
    // request) is open, and an idle timer would report it closed.
    const timer = setTimeout(() => finish(false, "timeout"), timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.once("data", (buf) => { banner = buf.toString("utf8", 0, 200); });
      setTimeout(() => finish(true, null), 120);
    });
    socket.once("error", (err) => { clearTimeout(timer); finish(false, err.code || String(err)); });
  });
}

function certificate(host, timeoutMs) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host, timeout: timeoutMs, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerCertificate(true);
      const out = {
        subject: cert.subject ? cert.subject.CN || null : null,
        issuer: cert.issuer ? cert.issuer.O || cert.issuer.CN || null : null,
        valid_from: cert.valid_from || null,
        valid_to: cert.valid_to || null,
        san: cert.subjectaltname ? cert.subjectaltname.split(", ").map((s) => s.replace(/^DNS:/, "")) : [],
        authorised: socket.authorized === true
      };
      socket.destroy();
      resolve(out);
    });
    socket.once("timeout", () => { socket.destroy(); resolve(null); });
    socket.once("error", () => resolve(null));
  });
}

export async function scan(request, declaration, options = {}) {
  const decision = refuseIfNotAuthorized(request, declaration);
  const host = decision.target;
  const timeoutMs = options.timeoutMs || 1500;
  const started = Date.now();

  let addresses = [];
  let resolveError = null;
  try {
    addresses = (await dns.lookup(host, { all: true })).map((a) => a.address);
  } catch (err) {
    resolveError = err.code || String(err);
  }
  if (resolveError) {
    return { host, authorised: decision.statement, resolve_error: resolveError, ports: [], claims: [] };
  }

  const results = await Promise.all(PORTS.map((p) => connect(addresses[0], p.port, timeoutMs)));
  const open = results.filter((r) => r.open);
  const cert = open.some((r) => r.port === 443) ? await certificate(host, timeoutMs) : null;

  const claims = [];
  for (const r of open) {
    const meta = PORTS.find((p) => p.port === r.port);
    claims.push({
      field: "open_port", value: r.port, source: "live scan", source_class: "official",
      at: new Date().toISOString(), evidence: { service: meta.service, banner: r.banner, connect_ms: r.ms }
    });
  }
  if (cert) {
    claims.push({ field: "tls_subject", value: cert.subject, source: "live scan", source_class: "official", at: new Date().toISOString(), evidence: cert });
    for (const name of cert.san) {
      claims.push({ field: "tls_san", value: name, source: "live scan", source_class: "official", at: new Date().toISOString(), evidence: { issuer: cert.issuer, valid_to: cert.valid_to } });
    }
  }

  return {
    host,
    addresses,
    authorised: decision.statement,
    scanned_ports: PORTS.length,
    open_ports: open.map((r) => r.port),
    management_surfaces: open.filter((r) => MANAGEMENT.has(r.port)).map((r) => r.port),
    certificate: cert,
    claims,
    took_ms: Date.now() - started,
    limits: "one host, " + PORTS.length + " ports, no historical banners and no global index: a service that answers on a port this list does not cover is invisible to this scan"
  };
}
