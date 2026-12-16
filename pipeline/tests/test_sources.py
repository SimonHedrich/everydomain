"""Tests for the price, Tranco and availability parsers and the build's pure functions."""

import json

from everydomain_pipeline.build import backend_of, base_record, country, policy, registrations, slug
from everydomain_pipeline.names import classify, parse_rdap
from everydomain_pipeline.prices import parse_cloudflare, parse_porkbun
from everydomain_pipeline.tranco import count_by_tld


def test_parse_porkbun_strips_separators_and_second_level():
    """Thousands separators are removed; second-level zones like co.uk are dropped."""
    text = json.dumps(
        {
            "status": "SUCCESS",
            "pricing": {
                "sexy": {"registration": "2,060.25", "renewal": "2,575.00", "transfer": "1"},
                "co.uk": {"registration": "5.00", "renewal": "5.00"},
                "dot": {"registration": "0.00", "renewal": "0.00"},
            },
        }
    )
    assert parse_porkbun(text) == {
        "sexy": {"registration": 2060.25, "renewal": 2575.0, "transfer": 1.0},
    }


def test_parse_cloudflare():
    """Cloudflare's numeric prices become floats; the date field is dropped."""
    text = json.dumps({"ai": {"registration": 80, "renewal": 80, "updatedAt": "2026-12-15"}})
    assert parse_cloudflare(text) == {"ai": {"registration": 80.0, "renewal": 80.0}}


def test_count_by_tld_tiers_and_best():
    """Entries are counted per tier and the best-ranked domains kept."""
    rows = "\n".join(f"{i},site{i}.{'io' if i % 2 else 'com'}" for i in range(1, 2001))
    counts = count_by_tld(rows)
    assert counts["io"]["top_1000"] == 500
    assert counts["io"]["top_1000000"] == 1000
    assert counts["io"]["best"] == [[1, "site1.io"], [3, "site3.io"], [5, "site5.io"]]


def test_parse_rdap_registrar_and_date():
    """Registration date, registrar name and IANA ID come out of an RDAP record."""
    record = {
        "events": [{"eventAction": "registration", "eventDate": "1997-04-30T04:00:00Z"}],
        "entities": [
            {
                "roles": ["registrar"],
                "publicIds": [{"type": "IANA Registrar ID", "identifier": "9999"}],
                "vcardArray": ["vcard", [["fn", {}, "text", "Registry Reserved"]]],
            }
        ],
    }
    assert parse_rdap(record) == {
        "registered": "1997-04-30",
        "registrar_id": 9999,
        "registrar": "Registry Reserved",
    }


def test_classify():
    """Each RDAP/DNS combination maps to the documented status."""
    assert classify("found", ["ns1.dan.com"], {})[0] == "for_sale"
    assert classify("found", ["ns1.bodis.com"], {})[0] == "parked"
    assert classify("found", ["a.ns.cloudflare.com"], {})[0] == "in_use"
    assert classify("found", [], {"registrar_id": 9995})[0] == "reserved"
    assert classify("found", [], {})[0] == "registered"
    assert classify("not_found", [], {}) == ("available", "rdap+dns")
    assert classify(None, [], {}) == ("unknown", "dns")
    # RDAP says free but the name is delegated: DNS wins.
    assert classify("not_found", ["ns1.example.net"], {})[0] == "in_use"


def test_country_exceptions():
    """.uk is GB, .eu has no country, IDN ccTLDs use the IANA code."""
    assert country("uk", {})["code"] == "GB"
    assert country("eu", {})["code"] is None
    assert country("xn--p1ai", {"country_code": "RU"})["numeric"] == "643"


def test_kind_and_policy():
    """Brand TLDs are closed, legacy sponsored ones keep their rule."""
    iana = {"tld": "google", "label": "google", "type": "generic", "status": "active"}
    record = base_record(iana, {"brand": True, "delegated": "2014-09-04"})
    assert record["kind"] == "brand"
    assert policy("google", record, None)["access"] == "closed"
    gov = base_record({"tld": "gov", "label": "gov", "type": "generic", "status": "active"}, None)
    assert gov["kind"] == "sponsored"
    assert policy("gov", gov, None)["access"] == "restricted"


def test_registrations_yoy():
    """Growth is computed against the same month a year before."""
    regs = {
        "month": "2026-08",
        "as_of": "2026-08-31",
        "tlds": {"dev": {"total_domains": 110, "adds": 1, "deletes": 0, "registrars": 3}},
        "history": {"2025-08": {"dev": 100}},
    }
    out = registrations("dev", regs, None)
    assert out["yoy"] == 0.1
    assert out["count_year_before"] == 100


def test_backend_and_slug():
    """Known RDAP hosts map to a back-end name, unknown ones to their domain."""
    backends = [{"host_suffix": "identitydigital.services", "backend": "Identity Digital"}]
    assert backend_of(["https://rdap.identitydigital.services/rdap/"], backends) == (
        "Identity Digital"
    )
    assert backend_of(["https://rdap.nic.example/"], backends) == "nic.example"
    assert slug("Amazon Registry Services, Inc.") == "amazon-registry-services-inc"
