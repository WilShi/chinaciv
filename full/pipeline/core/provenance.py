"""Provenance URL hygiene for public redistribution.

Frozen manifests and the production catalog record retrieval provenance.
Signed download URLs (presigned S3 query credentials, listing continuation
tokens) are time-limited bearer material and must not be redistributed in a
public repository. Redaction keeps the URL structure, host, path and harmless
provenance parameters (algorithm, date, expiry, prefix, disposition) byte-for-byte
while replacing credential-bearing parameter values with REDACTED.
"""

from __future__ import annotations

import re

SENSITIVE_PARAMETERS = frozenset({
    "x-amz-signature",
    "x-amz-credential",
    "x-amz-security-token",
    "x-goog-signature",
    "continuation-token",
    "signature",
    "sig",
})
REDACTED = "REDACTED"
_PARAMETER = re.compile(r"([^&=]+)=[^&]*")


def redact_signed_url(url):
    """Return url with credential-bearing query values replaced by REDACTED.

    Non-string and empty inputs pass through unchanged. URLs without sensitive
    parameters are returned byte-identical. The transformation is idempotent.
    """
    if not isinstance(url, str) or not url:
        return url
    base, fragment_sep, fragment = url.partition("#")
    base, query_sep, query = base.partition("?")
    if not query_sep:
        return url

    def replace(match: re.Match) -> str:
        name = match.group(1)
        if name.lower() in SENSITIVE_PARAMETERS:
            return name + "=" + REDACTED
        return match.group(0)

    redacted_query = _PARAMETER.sub(replace, query)
    if redacted_query == query:
        return url
    return base + "?" + redacted_query + (fragment_sep + fragment if fragment_sep else "")
