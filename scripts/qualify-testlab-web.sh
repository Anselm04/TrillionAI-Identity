#!/usr/bin/env bash
# Tests a read-only snapshot of TestLab against an explicit Identity checkout.
# Run on the isolated qualification runner only; no provider is contacted.
set -euo pipefail
identity_root="$(cd -- "${1:?Identity checkout}" && pwd -P)"
testlab_root="$(cd -- "${2:?TestLab checkout}" && pwd -P)"
temp_root="$(cd -- "${3:?disposable scratch root}" && pwd -P)"
: "${IDENTITY_SOURCE_REVISION:?exact Identity revision required}"
: "${TESTLAB_SOURCE_REVISION:?exact TestLab revision required}"
if [[ ! "$IDENTITY_SOURCE_REVISION" =~ ^[0-9a-f]{40}$ || ! "$TESTLAB_SOURCE_REVISION" =~ ^[0-9a-f]{40}$ ||
      "$(git -C "$identity_root" rev-parse HEAD)" != "$IDENTITY_SOURCE_REVISION" ||
      "$(git -C "$testlab_root" rev-parse HEAD)" != "$TESTLAB_SOURCE_REVISION" ]]; then
  echo 'Identity or TestLab revision does not match its qualification input.' >&2
  exit 2
fi
git -C "$identity_root" diff --exit-code HEAD -- flutter
git -C "$testlab_root" diff --exit-code HEAD -- frontend

work="$(mktemp -d "$temp_root/identity-testlab.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
flutter --version
test "$(flutter --version --machine | jq -r .frameworkVersion)" = '3.50.1'
test "$(flutter --version --machine | jq -r .dartSdkVersion)" = '3.14.0'
echo "Identity revision: $IDENTITY_SOURCE_REVISION"
echo "TestLab revision: $TESTLAB_SOURCE_REVISION"
python3 "$identity_root/scripts/test-materialize-qualification-tree.py"
# Do not consume untracked files or working-tree-only contents from either
# project. Verified blob snapshots, generated lockfiles, and scaffolding all
# stay off both source checkouts.
python3 "$identity_root/scripts/materialize-qualification-tree.py" "$identity_root" "$IDENTITY_SOURCE_REVISION" flutter "$work/identity"
python3 "$identity_root/scripts/materialize-qualification-tree.py" "$testlab_root" "$TESTLAB_SOURCE_REVISION" frontend "$work/testlab"
flutter create --no-pub --empty --platforms=web --project-name=trillionai_testlab "$work/app"
# Keep TestLab's own analyzer configuration, not the generator's flutter_lints
# include from the scaffold manifest we replace below.
if [[ -f "$work/testlab/analysis_options.yaml" ]]; then
  cp "$work/testlab/analysis_options.yaml" "$work/app/analysis_options.yaml"
else
  rm -f -- "$work/app/analysis_options.yaml"
fi
cp -R "$work/testlab/lib/." "$work/app/lib/"
mkdir -p "$work/app/test"
cp -R "$work/testlab/test/." "$work/app/test/"
cp "$work/testlab/pubspec.yaml" "$work/app/pubspec.yaml"
python3 - "$work/identity" "$work/app/pubspec_overrides.yaml" <<'PY'
import json, sys
from pathlib import Path
Path(sys.argv[2]).write_text(
    "dependency_overrides:\n  trillionai_identity:\n    path: " + json.dumps(sys.argv[1]) + "\n"
)
PY
cd -- "$work/app"
flutter pub get
# Fail if the resolver used TestLab's old git pin rather than the nominated SDK.
python3 - "$work/identity" <<'PY'
import hashlib, json, sys
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
config = Path(".dart_tool/package_config.json").resolve()
packages = json.loads(config.read_text())["packages"]
matches = [pkg for pkg in packages if pkg["name"] == "trillionai_identity"]
if len(matches) != 1:
    sys.exit("Expected one resolved Identity package.")
uri = urlsplit(urljoin(config.as_uri(), matches[0]["rootUri"]))
if uri.scheme != "file" or uri.netloc or Path(unquote(uri.path)).resolve() != Path(sys.argv[1]).resolve():
    sys.exit("TestLab did not resolve the nominated Identity checkout.")
print("Resolved Identity from the tracked snapshot of the nominated checkout.")
print("Resolved lockfile SHA-256:", hashlib.sha256(Path("pubspec.lock").read_bytes()).hexdigest())
PY
flutter analyze --no-fatal-infos --no-pub
flutter test --no-pub
# Build (not run) the Identity-enabled path so it is not tree-shaken away.
flutter build web --release --no-pub \
  --dart-define=TESTLAB_IDENTITY_ENABLED=true \
  --dart-define=TESTLAB_IDENTITY_ORIGIN=https://identity.invalid \
  --dart-define=TESTLAB_IDENTITY_PUBLISHABLE_KEY=synthetic-build-placeholder \
  --dart-define=TESTLAB_API_ORIGIN=https://api.identity.invalid \
  --dart-define=TESTLAB_VERIFICATION_URL=https://testlab.identity.invalid/verified \
  --dart-define=TESTLAB_RECOVERY_URL=https://testlab.identity.invalid/reset
test -s build/web/main.dart.js
sha256sum build/web/main.dart.js
# Do not copy the binary back into either repository or upload it.
git -C "$identity_root" diff --exit-code HEAD -- flutter
git -C "$testlab_root" diff --exit-code HEAD -- frontend
