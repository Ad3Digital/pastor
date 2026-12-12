# 0104 — Browser access shares the device lifetime

- **Status** Accepted
- **Date** 2026-12-12
- **Shipped in** Unreleased
- **Trail** The AD3 mobile installation request of 2026-12-12 proposed a phone button
  to run `pastor pair` on the PC. The alternative affects `bridge/pairing.ts`,
  `bridge/pair-handoff.ts` and the browser's install and startup flows.
- **Related** [ADR 0086](./0086-reads-need-the-pairing-token.md)

## Context

An operator who has paired Brave on an iPhone can still arrive in Safari with empty
local storage. The same thing happens on first launch from the Home Screen.
[WebKit copies cookies at installation on iOS and iPadOS 17.2 and later](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/).
The device credential lives in local storage.

Issuing a normal pairing code from the web would replace a pending CLI code. A fresh,
independent device could also stay authorised after the operator revoked the original
phone. Putting the existing bearer token on the clipboard would expose that credential
for its whole lifetime.

## Decision

Use the existing device as the unit of revocation. Require an explicit action by a
paired browser and the write gate at `POST /api/devices/handoff`. Check HTTPS, exact
origin, configured device identity and the same source at redemption. Use the
existing proxy boundary for the source address. Keep a digest of each random 256-bit
grant in memory and spend it before a registry write can race a second claim.

Carry the browser grant in the URL fragment for up to two minutes. Remove it before
initialising navigation. Use the rate-limited pairing route to redeem it. Carry a
separate five-minute installation grant in a Secure, HttpOnly, SameSite=Strict cookie
scoped to the mounted pairing path. Use the cookie only to exchange that grant.
Normal API requests still need a bearer token.

Issue each new context its own credential. Keep its digest on the same device record
and recheck the issuer in the serialised registry queue. Keep the original credential
and at most four linked credentials. When adding a fifth, retire the oldest linked
credential other than the issuer. Never export these extra digests in the device list
or the crew standby protocol.

## Consequences

A revoke, expiry or replacement applies to all browsers under that record. Linked
browsers share the device label in the audit trail. Each browser still owns its local
data and notification permission. A restart cancels pending grants. A proxy or network
change can also require a new link. Source binding helps constrain mistakes but cannot
distinguish all callers behind a shared address, so the one-use link must stay private.

An existing Home Screen app cannot inherit cookies retroactively. It can accept a
fresh link pasted explicitly. A new device still needs the host code or a registered
passkey. The original pairing remains the credential for crew standby. Revisit the
wire format separately if linked browsers need independent failover access.
