# Telegraph provider evidence inquiry — draft only

Status: **draft, not sent or posted**. Prepared Nov 28 2026 after the documented
`zkasuran/telegraph-catalog-miners` catalog repository and the raw YAML links
for miners `710637` and `7396` returned 404. No supplier input, wallet address,
or private run identifier belongs in this inquiry.

Possible routes observed on the public Telegraph site are `info@telegraphprotocol.com`,
Discord, and X. Choose a route explicitly before sending; do not post publicly by default.

## Draft message

Hello Telegraph team,

I am evaluating paid supplier-diligence evidence for a Telegraph Season II
proof and need source-version metadata for sanctions/vendor miners before
buying a rerun.

Could you publish or confirm the following for miners `710637`
(`zk-sanctions`), `731002` (`counterproof-sanctions-screener`), `7396`
(`datawire-vendor-verify`), and `7310099` (`vulnrank-triage`)?

1. The upstream source URL for each sanctions or registry dataset used.
2. The upstream publication/revision timestamp and the miner's last successful
   fetch time in UTC.
3. A SHA-256 digest or immutable upstream revision identifier for the exact
   dataset bytes or normalized snapshot.
4. How an individual miner response identifies the dataset snapshot it used.
5. The refresh cadence and the intended failure behavior when a source cannot
   be refreshed.

Context: on Nov 28, `710637` still advertised a Nov 9 OFAC SDN snapshot while
the current Treasury SDN export had a Nov 23 publication date, and `7396`'s
health endpoint exposed supported intents but no dataset version or refresh
time. `7310099` behaviorally matched current OFAC/UN record counts and
positive/negative controls, but it also does not expose a digest or immutable
revision. Count matches are useful hackathon evidence; they are not enough for
production compliance evidence.

A machine-readable `/health` or manifest field with the items above would let
buyers fail closed before spending on stale evidence.

Thanks.
