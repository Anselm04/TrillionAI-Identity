#!/usr/bin/env python3
"""Generate offline Android and iOS callback association files for a product."""
import argparse
import json
import plistlib
import re
from pathlib import Path
from urllib.parse import urlsplit

ANDROID_NS = "http://schemas.android.com/apk/res/android"
FIELDS = {
    "verification_url", "recovery_url", "android_package",
    "android_sha256_fingerprints", "apple_team_id", "apple_bundle_id",
}
DOMAIN = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}")
PATH = re.compile(r"(?:/[-A-Za-z0-9._~]+)+")
FINGERPRINT = re.compile(r"(?:[0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2}")
ANDROID_PACKAGE = re.compile(r"[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+")
APPLE_BUNDLE = re.compile(r"[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")


def callback(value):
    if not isinstance(value, str) or not value.isascii():
        raise ValueError("Callback must be an exact ASCII HTTPS URL.")
    parsed = urlsplit(value)
    if (
        len(parsed.netloc) > 253
        or not DOMAIN.fullmatch(parsed.netloc)
        or not PATH.fullmatch(parsed.path)
        or any(segment in {".", ".."} for segment in parsed.path.split("/"))
        or value != f"https://{parsed.netloc}{parsed.path}"
    ):
        raise ValueError("Callback must use an exact HTTPS host and literal path.")
    return parsed.netloc, parsed.path


def required_match(config, key, pattern):
    value = config[key]
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise ValueError(f"Invalid {key}.")
    return value


def json_bytes(value):
    return (json.dumps(value, indent=2, ensure_ascii=True) + "\n").encode()


def generate(config):
    if not isinstance(config, dict) or config.keys() != FIELDS:
        raise ValueError("Configuration must contain exactly the documented fields.")

    package = required_match(config, "android_package", ANDROID_PACKAGE)
    team = required_match(config, "apple_team_id", re.compile(r"[A-Z0-9]{10}"))
    bundle = required_match(config, "apple_bundle_id", APPLE_BUNDLE)
    fingerprints = config["android_sha256_fingerprints"]
    if (
        not isinstance(fingerprints, list)
        or not 1 <= len(fingerprints) <= 16
        or any(not isinstance(item, str) or not FINGERPRINT.fullmatch(item) for item in fingerprints)
    ):
        raise ValueError("Supply one to sixteen colon-delimited SHA-256 signing fingerprints.")
    fingerprints = sorted({fingerprint.upper() for fingerprint in fingerprints})

    routes = sorted({
        callback(config["verification_url"]),
        callback(config["recovery_url"]),
    })
    filters = []
    paths_by_host = {}
    for host, path in routes:
        paths_by_host.setdefault(host, []).append(path)
        filters.append(
            f'<intent-filter xmlns:android="{ANDROID_NS}" android:autoVerify="true">\n'
            '  <action android:name="android.intent.action.VIEW" />\n'
            '  <category android:name="android.intent.category.DEFAULT" />\n'
            '  <category android:name="android.intent.category.BROWSABLE" />\n'
            f'  <data android:scheme="https" android:host="{host}" android:path="{path}" />\n'
            '</intent-filter>'
        )

    assets = {
        "android-intent-filters.xml": (
            "<!-- Copy each intent-filter inside the existing callback activity. -->\n"
            + "<activity>\n" + "\n".join(filters) + "\n</activity>\n"
        ).encode(),
        "ios-associated-domains.entitlements": plistlib.dumps({
            "com.apple.developer.associated-domains": [
                f"applinks:{host}" for host in paths_by_host
            ]
        }),
        "supabase-redirect-allowlist.json": json_bytes([
            f"https://{host}{path}" for host, path in routes
        ]),
    }
    for host, paths in paths_by_host.items():
        assets[f"{host}/.well-known/assetlinks.json"] = json_bytes([{
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": package,
                "sha256_cert_fingerprints": fingerprints,
            },
        }])
        assets[f"{host}/.well-known/apple-app-site-association"] = json_bytes({
            "applinks": {
                "details": [{
                    "appIDs": [f"{team}.{bundle}"],
                    "components": [{"/": path} for path in paths],
                }]
            }
        })
    return assets


def unique_object(items):
    output = {}
    for key, value in items:
        if key in output:
            raise ValueError(f"Duplicate configuration key: {key}.")
        output[key] = value
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("output_directory", type=Path)
    args = parser.parse_args()
    try:
        config = json.loads(args.config.read_text(encoding="utf-8"), object_pairs_hook=unique_object)
        files = generate(config)
        args.output_directory.mkdir()
        for relative_path, content in files.items():
            destination = args.output_directory / relative_path
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(content)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Cannot generate native associations: {error}\n")


if __name__ == "__main__":
    main()
