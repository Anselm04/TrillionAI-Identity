import json
import plistlib
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

SCRIPT = Path(__file__).with_name("generate-native-auth-associations.py")
NS = "{http://schemas.android.com/apk/res/android}"

CONFIG = {
    "verification_url": "https://auth.product.example/verified",
    "recovery_url": "https://recovery.product.example/reset",
    "android_package": "com.example.product",
    "android_sha256_fingerprints": [":".join(["ab"] * 32)],
    "apple_team_id": "AB123CD456",
    "apple_bundle_id": "com.example.product",
}


class AssociationGeneratorTest(unittest.TestCase):
    def generate(self, directory, config):
        source = directory / "config.json"
        source.write_text(json.dumps(config), encoding="utf-8")
        output = directory / "bundle"
        result = subprocess.run(
            [sys.executable, str(SCRIPT), str(source), str(output)],
            capture_output=True, check=False, text=True,
        )
        return result, output

    def test_generates_exact_platform_artifacts(self):
        with tempfile.TemporaryDirectory() as temp:
            result, output = self.generate(Path(temp), CONFIG)
            self.assertEqual(result.returncode, 0, result.stderr)
            manifest = ET.parse(output / "android-intent-filters.xml")
            links = set()
            for intent in manifest.getroot():
                self.assertEqual(intent.attrib[NS + "autoVerify"], "true")
                self.assertEqual(len(intent.findall("data")), 1)
                data = intent.find("data").attrib
                self.assertEqual(data[NS + "scheme"], "https")
                links.add((data[NS + "host"], data[NS + "path"]))
            self.assertEqual(links, {
                ("auth.product.example", "/verified"),
                ("recovery.product.example", "/reset"),
            })
            plist = plistlib.loads((output / "ios-associated-domains.entitlements").read_bytes())
            self.assertEqual(plist["com.apple.developer.associated-domains"], [
                "applinks:auth.product.example", "applinks:recovery.product.example",
            ])
            for host, path in links:
                well_known = output / host / ".well-known"
                associations = json.loads((well_known / "assetlinks.json").read_text())
                target = associations[0]["target"]
                self.assertEqual(target["package_name"], "com.example.product")
                self.assertEqual(target["sha256_cert_fingerprints"], [":".join(["AB"] * 32)])
                aasa = json.loads((well_known / "apple-app-site-association").read_text())
                self.assertEqual(aasa["applinks"]["details"], [{
                    "appIDs": ["AB123CD456.com.example.product"], "components": [{"/": path}],
                }])
            again, _ = self.generate(Path(temp), CONFIG)
            self.assertNotEqual(again.returncode, 0)

    def test_rejects_ambiguous_and_non_https_links_before_creating_output(self):
        for link in [
            "http://product.example/verified", "https://product.example:443/verified",
            "https://user@product.example/verified", "https://product.example/verified?next=/",
            "https://product.example/verified#", "https://product.example/a/../verified",
            "https://product.example/verify*", "https://product.example/a%2fverified",
            "https://product.example/a//verified", "https://product.example/verified\n",
        ]:
            with self.subTest(link=link), tempfile.TemporaryDirectory() as temp:
                result, output = self.generate(Path(temp), {**CONFIG, "verification_url": link})
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse(output.exists())

    def test_invalid_signing_identifier_is_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            result, output = self.generate(Path(temp), {**CONFIG, "android_sha256_fingerprints": ["AB"]})
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
