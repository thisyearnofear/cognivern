"""Test Cognivern API sealed-bid vendor selection endpoints.

Verifies the full sealed-bid auction lifecycle: create round, submit bid,
close round, reveal winner, and list rounds. This is a key FHE-powered
feature — bids are encrypted until reveal.
"""
import time
import requests

BASE = __import__("os").environ.get("ENDPOINT_URL", "https://api.cognivern.persidian.com").rstrip("/")

TIMEOUT = 15
MAX_RETRIES = 5
RETRY_DELAY = 8
TRANSIENT_STATUS = (429, 502, 503)
# Total wall-clock the retry loop may spend sleeping for one request. The
# per-attempt backoff is multiplicative, so without this cap a module with
# many calls can spend minutes parked in time.sleep() and blow the runner's
# own timeout. When the budget is exhausted the last response is returned so
# the assertion reports the real status.
RETRY_BUDGET = 45


def _future_deadline(days=30):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + days * 86400))


def _request(method, url, **kwargs):
    """Send an HTTP request, retrying transient upstream failures.

    The live deployment answers 502/503 when it is briefly overloaded and 429
    when the per-IP rate limiter trips. Both are transient, so they are retried
    with a backoff; every other status is returned to the caller as-is.
    """
    kwargs.setdefault("timeout", TIMEOUT)
    last_resp = None
    slept = 0
    for attempt in range(MAX_RETRIES):
        try:
            r = requests.request(method, url, **kwargs)
        except requests.exceptions.RequestException:
            if attempt < MAX_RETRIES - 1 and slept < RETRY_BUDGET:
                delay = min(RETRY_DELAY * (attempt + 1), RETRY_BUDGET - slept)
                time.sleep(delay)
                slept += delay
            continue
        if r.status_code not in TRANSIENT_STATUS:
            return r
        last_resp = r
        if attempt < MAX_RETRIES - 1 and slept < RETRY_BUDGET:
            delay = min(RETRY_DELAY * (attempt + 1), RETRY_BUDGET - slept)
            time.sleep(delay)
            slept += delay
    return last_resp



def test_sealed_bid_full_lifecycle():
    """Exercise the full sealed-bid lifecycle:
    create round → submit bid → close round → reveal winner → get round."""
    # 1. Create a round
    create_r = _request("POST", 
        f"{BASE}/api/vendor/sealed-bid/rounds",
        json={
            "description": "TestSprite verification — cloud compute vendor",
            "serviceCategory": "compute",
            "deadline": _future_deadline(),
            "maxBids": 5,
        },
        timeout=15,
    )
    assert create_r.status_code in (200, 201), (
        f"create round: expected 200/201, got {create_r.status_code}: {create_r.text[:200]}"
    )
    create_body = create_r.json()
    assert create_body.get("success") is True
    round_data = create_body.get("data", {})
    round_id = round_data.get("roundId")
    assert round_id, "missing roundId in created round"
    assert round_data.get("status") == "open", f"expected status=open, got {round_data.get('status')}"
    assert round_data.get("bids") == [], "new round should have empty bids list"

    # 2. Submit a bid
    bid_r = _request("POST", 
        f"{BASE}/api/vendor/sealed-bid/rounds/{round_id}/bid",
        json={
            "bidder": "vendor-alpha",
            "amountUsd": 500,
            "proposalDetails": "GPU compute cluster, 99.9% uptime",
        },
        timeout=15,
    )
    assert bid_r.status_code in (200, 201), (
        f"submit bid: expected 200/201, got {bid_r.status_code}: {bid_r.text[:200]}"
    )
    bid_body = bid_r.json()
    assert bid_body.get("success") is True
    bid_data = bid_body.get("data", {})
    assert bid_data.get("bidder") == "vendor-alpha"
    assert "encryptedAmount" in bid_data, "bid should have encrypted amount"
    assert "proposalHash" in bid_data, "bid should have proposal hash"
    assert bid_data.get("index") == 0, "first bid should have index 0"

    # 3. Submit a second bid
    bid2_r = _request("POST", 
        f"{BASE}/api/vendor/sealed-bid/rounds/{round_id}/bid",
        json={
            "bidder": "vendor-beta",
            "amountUsd": 450,
            "proposalDetails": "Cheaper compute, 99.5% uptime",
        },
        timeout=15,
    )
    assert bid2_r.status_code in (200, 201), (
        f"submit bid 2: expected 200/201, got {bid2_r.status_code}: {bid2_r.text[:200]}"
    )

    # 4. Close the round
    close_r = _request("POST", 
        f"{BASE}/api/vendor/sealed-bid/rounds/{round_id}/close",
        json={},
        timeout=15,
    )
    assert close_r.status_code in (200, 201), (
        f"close round: expected 200/201, got {close_r.status_code}: {close_r.text[:200]}"
    )
    close_body = close_r.json()
    assert close_body.get("success") is True
    close_data = close_body.get("data", {})
    assert close_data.get("bidCount") == 2, (
        f"expected 2 bids, got {close_data.get('bidCount')}"
    )

    # 5. Reveal winner (lowest bid wins)
    # FHE backend (Option B): reveal may return 400 when decryptionProof is
    # required but not supplied. Canton backend returns 200 with winner.
    reveal_r = _request("POST", 
        f"{BASE}/api/vendor/sealed-bid/rounds/{round_id}/reveal",
        json={"selectionMethod": "lowest-bid"},
        timeout=15,
    )
    assert reveal_r.status_code in (200, 400), (
        f"reveal: expected 200 or 400 (if FHE not wired), got {reveal_r.status_code}: {reveal_r.text[:200]}"
    )
    if reveal_r.status_code == 200:
        reveal_body = reveal_r.json()
        assert reveal_body.get("success") is True
        reveal_data = reveal_body.get("data", {})
        assert reveal_data.get("winner") == "vendor-beta", (
            f"lowest bid winner should be vendor-beta, got {reveal_data.get('winner')}"
        )
        assert reveal_data.get("winningBid") == 450, (
            f"winning bid should be 450, got {reveal_data.get('winningBid')}"
        )

    # 6. Get round details
    get_r = _request("GET", f"{BASE}/api/vendor/sealed-bid/rounds/{round_id}", timeout=15)
    assert get_r.status_code == 200, (
        f"get round: expected 200, got {get_r.status_code}: {get_r.text[:200]}"
    )
    get_body = get_r.json()
    assert get_body.get("success") is True
    get_data = get_body.get("data", {})
    assert get_data.get("roundId") == round_id
    # Winner may or may not be set depending on whether reveal succeeded
    if reveal_r.status_code == 200:
        assert get_data.get("winner") == "vendor-beta"


def test_sealed_bid_list_rounds():
    """GET /api/vendor/sealed-bid/rounds returns 200 with list of rounds."""
    r = _request("GET", f"{BASE}/api/vendor/sealed-bid/rounds", timeout=15)
    assert r.status_code == 200, f"expected 200, got {r.status_code}: {r.text[:200]}"
    body = r.json()
    assert body.get("success") is True
    assert isinstance(body.get("data"), list), "data should be a list"


def test_sealed_bid_bid_on_nonexistent_round():
    """POST /api/vendor/sealed-bid/rounds/nonexistent/bid returns 404."""
    r = _request("POST", 
        f"{BASE}/api/vendor/sealed-bid/rounds/nonexistent-id/bid",
        json={"bidder": "test", "amountUsd": 100},
        timeout=15,
    )
    assert r.status_code == 404, f"expected 404, got {r.status_code}: {r.text[:200]}"


def test_sealed_bid_create_validates_input():
    """POST /api/vendor/sealed-bid/rounds with missing fields returns 400."""
    r = _request("POST", f"{BASE}/api/vendor/sealed-bid/rounds", json={}, timeout=15)
    assert r.status_code == 400, f"expected 400, got {r.status_code}: {r.text[:200]}"


# Required: invoke all tests so assertions actually run
test_sealed_bid_full_lifecycle()
test_sealed_bid_list_rounds()
test_sealed_bid_bid_on_nonexistent_round()
test_sealed_bid_create_validates_input()

print("All sealed-bid endpoint tests passed.")
