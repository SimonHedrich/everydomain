"""Tests for the source parsers, on small hand-written samples of each format."""

from datetime import date

from everydomain_pipeline.iana import parse_root_db_page, parse_tld_list
from everydomain_pipeline.icann import _shift_month, month_end, parse_report

REPORT = """registrar-name,iana-id,total-domains,net-adds-1-yr,net-adds-2-yr,net-renews-1-yr,\
deleted-domains-grace,deleted-domains-nograce
"Registrar A",1,100,5,1,10,2,3
"Registrar B",2,0,0,0,0,0,0
Totals,,100,5,1,10,2,3"""

PAGE = """<div id=rzdb-body>
<div class=row><div class="col-3 tld-label muted">String Information</div>
<div class=col-2><span class=tooltip-container><span class="tooltip muted">Category</span>
<span class=info-icon><span class=tooltiptext>Classification</span></span></span></div>
<div class=col-4><span class=index-label> Country-code top-level domain </span></div></div>
<div class=row><div class="col-3 tld-label muted">Manager</div><div class=col-9>
<h2>Example Registry</h2><div class=item-content>Street 1<br>City, 123<br>Germany</div>
</div></div>
<div class=row><div class="col-3 tld-label muted">Additional Information</div>
<div class="col-2 muted">Website</div><div class=col><a href=http://x>http://x</a></div></div>
<div class=row><div class="col-2 offset-3 muted">RDAP Base URLs</div><div class=col>-</div></div>
<div class=row><div class="col-3 tld-label muted">Technical Status</div><div class=col-8>
<span>Delegated</span> <span> since 2010-05-12</span></div></div>
<div class=row><div class="col-3 tld-label muted">Related Information</div><div class=col-8>
<div class=report-entry><span class=report-text><a href=/reports/x>Delegation of .ex</a>
(2010-05-01)</span></div></div></div>
<div class=row><div class="col-3 tld-label muted">Last Updated</div>
<div class=col-8>2026-08-04</div>
</div></div>"""


def test_parse_report():
    """Totals come from the Totals row; registrars count only those holding names."""
    assert parse_report(REPORT) == {
        "total_domains": 100,
        "registrars": 1,
        "adds": 6,
        "renews": 10,
        "deletes": 5,
    }


def test_parse_report_uppercase_totals():
    """Verisign's reports label the totals row "TOTALS"."""
    assert parse_report(REPORT.replace("\nTotals,", "\nTOTALS,"))["total_domains"] == 100


def test_parse_tld_list():
    """The header gives the zone version; labels are lowercased."""
    version, tlds = parse_tld_list("# Version 2026120700, Last Updated ...\nCOM\nXN--P1AI\n")
    assert version == "2026120700"
    assert tlds == {"com", "xn--p1ai"}


def test_parse_root_db_page():
    """Only name and country of the manager are kept; '-' means no value."""
    page = parse_root_db_page(PAGE)
    assert page["category"] == "Country-code top-level domain"
    assert page["manager"] == "Example Registry"
    assert page["manager_country"] == "Germany"
    assert page["website"] == "http://x"
    assert page["rdap"] == []
    assert page["delegated"] is True
    assert page["status_since"] == "2010-05-12"
    assert page["reports"] == [
        {
            "title": "Delegation of .ex",
            "date": "2010-05-01",
            "url": "https://www.iana.org/reports/x",
        }
    ]
    assert page["iana_updated"] == "2026-08-04"


def test_months():
    """Month arithmetic wraps years correctly."""
    assert _shift_month(date(2026, 2, 15), -3) == "2025-11"
    assert month_end("2026-02") == "2026-02-28"
    assert month_end("2026-12") == "2026-12-31"
