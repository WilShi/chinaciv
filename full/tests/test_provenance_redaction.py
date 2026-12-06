"""Focused tests for signed-download URL redaction in provenance."""

import unittest

from pipeline.core.provenance import REDACTED, redact_signed_url

SIGNED = (
    "https://ckan-prod-storage.s3.amazonaws.com/bucket/resource.zip"
    "?response-content-disposition=attachment%3B%20filename%3Dresource.zip"
    "&X-Amz-Algorithm=AWS4-HMAC-SHA256"
    "&X-Amz-Credential=AKIAEXAMPLEKEYID%2F20261127%2Fus-east-1%2Fs3%2Faws4_request"
    "&X-Amz-Date=20261127T010532Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host"
    "&X-Amz-Signature=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
)
LISTING = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/?list-type=2"
    "&prefix=v200%2F2021%2Fmap%2F&continuation-token=1nwrV4IKKzPzRHzD%2BwDFE7XkFSuOAvHbtimf2oxa7C"
)


class RedactSignedUrlTest(unittest.TestCase):
    def test_presigned_credential_and_signature_are_redacted(self):
        result = redact_signed_url(SIGNED)
        self.assertIn("X-Amz-Credential=" + REDACTED, result)
        self.assertIn("X-Amz-Signature=" + REDACTED, result)
        self.assertNotIn("AKIAEXAMPLEKEYID", result)
        self.assertNotIn("0123456789abcdef", result)

    def test_harmless_provenance_parameters_are_preserved_byte_identical(self):
        result = redact_signed_url(SIGNED)
        for fragment in (
            "response-content-disposition=attachment%3B%20filename%3Dresource.zip",
            "X-Amz-Algorithm=AWS4-HMAC-SHA256",
            "X-Amz-Date=20261127T010532Z",
            "X-Amz-Expires=3600",
            "X-Amz-SignedHeaders=host",
        ):
            self.assertIn(fragment, result)
        self.assertTrue(result.startswith("https://ckan-prod-storage.s3.amazonaws.com/bucket/resource.zip?"))

    def test_continuation_token_is_redacted_and_prefix_preserved(self):
        result = redact_signed_url(LISTING)
        self.assertIn("continuation-token=" + REDACTED, result)
        self.assertIn("list-type=2", result)
        self.assertIn("prefix=v200%2F2021%2Fmap%2F", result)
        self.assertNotIn("1nwrV4IKKzPzRHzD", result)

    def test_clean_url_is_unchanged(self):
        clean = "https://datasets.wri.org/dataset/53623dfd/resource/download/globalpowerplantdatabasev130.zip"
        self.assertEqual(clean, redact_signed_url(clean))

    def test_none_and_non_string_pass_through(self):
        self.assertIsNone(redact_signed_url(None))
        self.assertEqual(42, redact_signed_url(42))
        self.assertEqual("", redact_signed_url(""))

    def test_idempotent(self):
        once = redact_signed_url(SIGNED)
        self.assertEqual(once, redact_signed_url(once))

    def test_fragment_is_preserved(self):
        result = redact_signed_url("https://example.test/a?signature=abcdef0123456789abcdef#section")
        self.assertEqual("https://example.test/a?signature=" + REDACTED + "#section", result)


if __name__ == "__main__":
    unittest.main()
