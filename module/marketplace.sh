#!/bin/sh
# Collects what the Mendix Marketplace asks for in build/marketplace: the package, its checksum, the reports and the pictures.
#   marketplace.sh             with the package that we build
#   marketplace.sh <package>   with one that Studio Pro exported from an app with this module; it gets the licences first
# docs/marketplace.md says what goes where.
set -eu
[ $# = 0 ] || given=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")"
OUT=build/marketplace

if [ $# = 1 ]; then
  mkdir -p build/package
  cp "$given" build/package/Epistola.mpk
  trap 'rm -f build/package/Epistola.mpk' EXIT # So that the next build makes our own again.
  ./build.sh add-texts
fi
./test-app.sh build # The package, unless there is one; and the app, because Mendix looks at the module in an app.
rm -rf $OUT && mkdir -p $OUT/pictures
cp build/package/Epistola.mpk $OUT/
(cd $OUT && shasum -a 256 Epistola.mpk >Epistola.mpk.sha256)

report() { # name, command...: runs it, and keeps what it says
  name=$1; shift
  "$@" >"$OUT/$name.txt" 2>&1 || { cat "$OUT/$name.txt" >&2; echo "Found something: $name" >&2; return 1; }
  echo "$name: nothing found"
}

vulnerabilities() { # The build has compared the libraries in the package with these.
  ../connector/gradlew -q -p ../connector cyclonedxDirectBom
  trivy sbom --quiet --exit-code 1 --severity MEDIUM,HIGH,CRITICAL --format table ../connector/build/reports/cyclonedx-direct/bom.json
}

malware() { # Here, so that the package goes nowhere. ClamAV also looks in the files in the package.
  podman run --rm -v "$PWD/$OUT/Epistola.mpk:/Epistola.mpk:ro" docker.io/clamav/clamav-debian:1.5 \
    sh -c 'freshclam --quiet && clamscan --allmatch --alert-encrypted /Epistola.mpk'
}

# The code is scanned by CodeQL on GitHub, for every change. This only asks for what is still open; notes are about style.
code() {
  gh api --paginate "repos/epistola-app/epistola-mendix-app/code-scanning/alerts?state=open&ref=refs/heads/main" --jq '.[]
    | select(.rule.security_severity_level) | select(.most_recent_instance.location.path | test("(^|/)test(-app)?/") | not)
    | "\(.rule.security_severity_level) \(.rule.id) \(.most_recent_instance.location.path):\(.most_recent_instance.location.start_line)"' |
    { ! grep .; }
}

mendix_review() {
  ./build.sh review && cp build/review.txt $OUT/mendix-review.txt && ! grep -qE '^(error|deprecation|recommendation) ' build/review.txt
}

failed=0
pids=
for check in vulnerabilities malware code; do
  report $check $check & pids="$pids $!"
done
if mendix_review; then echo "mendix-review: no errors"; else echo "Found something: mendix-review" >&2; failed=1; fi
for pid in $pids; do wait "$pid" || failed=1; done

# In the order of docs/marketplace.md.
number=0
for picture in policy letter-setup letter-form letter-design letters policies; do
  number=$((number + 1))
  cp "../docs/images/$picture.png" "$OUT/pictures/$number-$picture.png"
done
cp ../docs/images/cover.jpg $OUT/pictures/
echo "Everything for the Marketplace is in module/$OUT."
exit $failed
