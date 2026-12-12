import { generateToken, sha256Hex, type PairingStore } from "./pairing.ts";

// A browser may share its own device's access, never mint an independent pairing. These grants
// are intentionally separate from the operator's pending CLI code. A restart cancels all grants.
const LINK_SECONDS = 120;
const INSTALL_SECONDS = 300;
const MAX_PENDING = 256;
const PROOF = /^[A-Za-z0-9_-]{43}$/;
type Target = "browser" | "install";

export type HandoffScope = {
  binding: string;
  cookieName: string;
  cookiePath: string;
};

// The caller checks the transport, Tailscale identity and the device allowlist. For a handoff
// even a configured *different* allowed origin is ineligible. Include the port in the binding
// and cookie name because a browser's cookie jar is shared between ports on the same host.
export function handoffScope(
  req: Request, base: string, source: string, device: string | null,
): HandoffScope | null {
  const host = req.headers.get("host");
  const origin = req.headers.get("origin");
  if (!host || !source || origin !== "https://" + host || /[^!-~]|;/.test(base)) return null;
  const context = [origin, base, source, device, req.headers.get("tailscale-user-login")];
  return {
    binding: sha256Hex(JSON.stringify(context)),
    cookieName: "__Secure-pastor-install-" + sha256Hex(origin + base).slice(0, 16),
    cookiePath: base + "api/pair",
  };
}

export function installCookie(scope: HandoffScope, secret: string | null): string {
  const lifetime = secret === null ? 0 : INSTALL_SECONDS;
  return `${scope.cookieName}=${secret ?? ""}; Path=${scope.cookiePath}; Max-Age=${lifetime}; HttpOnly; Secure; SameSite=Strict`;
}

export function readInstallCookie(scope: HandoffScope, req: Request): string | null {
  const prefix = scope.cookieName + "=";
  const values = (req.headers.get("cookie") ?? "").split(";").map((s) => s.trim()).filter((s) => s.startsWith(prefix));
  return values.length === 1 ? values[0]!.slice(prefix.length) : null;
}

interface Grant {
  owner: string;
  issuer: string;
  binding: string;
  target: Target;
  deadline: number;
}

export class DeviceHandoffs {
  private readonly pending = new Map<string, Grant>();

  constructor(private readonly now: () => number = Date.now) {}

  private prepare(target: Target, binding: string, owner: string, issuer: string) {
    const now = this.now();
    for (const [key, grant] of this.pending) {
      if (grant.deadline <= now || (grant.owner === owner && grant.target === target)) this.pending.delete(key);
    }
    if (this.pending.size >= MAX_PENDING) this.pending.delete(this.pending.keys().next().value!);
    const proof = generateToken();
    const lifetime = target === "browser" ? LINK_SECONDS : INSTALL_SECONDS;
    this.pending.set(sha256Hex(proof), { owner, issuer, target, binding, deadline: now + lifetime * 1000 });
    return proof;
  }

  issue(store: PairingStore, token: string | null, scope: HandoffScope, target: Target) {
    const device = token && store.resolve(token);
    if (!device || !token) return null;
    const proof = this.prepare(target, scope.binding, device.tokenHash, sha256Hex(token));
    return {
      label: device.label,
      ticket: target === "browser" ? proof : null,
      cookie: target === "install" ? installCookie(scope, proof) : null,
    };
  }

  async claim(store: PairingStore, scope: HandoffScope, target: Target, proof: string | null) {
    if (!proof || !PROOF.test(proof)) return null;
    const digest = sha256Hex(proof);
    const grant = this.pending.get(digest);
    if (!grant || grant.binding !== scope.binding || grant.target !== target) return null;
    // Spend before any await. A second tab cannot claim concurrently, even on a slow disk.
    this.pending.delete(digest);
    if (grant.deadline <= this.now()) return null;
    const linked = await store.linkBrowser(grant.issuer, grant.deadline);
    if (!linked) return null;
    // iOS 17.2+ copies cookies but not localStorage at installation. Give the installed app
    // a separate, short-lived, one-use grant. A cookie is never accepted for any normal API.
    const install = target === "browser"
      ? this.prepare("install", scope.binding, grant.owner, sha256Hex(linked.token))
      : null;
    return { ...linked, cookie: installCookie(scope, install) };
  }
}
