#!/bin/sh
# Builds the module package, build/package/Epistola.mpk; or runs another task of scripts/in-container.sh, such as "test-app" for the
# app that tests that package. TEST_APP_MENDIX is the version of Mendix for that app, when it is not that of the module.
set -eu
cd "$(dirname "$0")"
VERSION=
[ "${1:-}" != test-app ] && [ "${1:-}" != review ] || VERSION=${TEST_APP_MENDIX:-}
IMAGE=localhost/epistola-mendix-toolbox:${VERSION:-latest}
# From the cache, unless the toolbox changed.
podman build --quiet ${VERSION:+--build-arg "MENDIX_VERSION=$VERSION"} -t "$IMAGE" toolbox >/dev/null
mkdir -p build
../connector/gradlew -q -p ../connector libraryChecksums
podman run --rm -v "$PWD:/module:ro" -v "$PWD/../connector/src/main/java/epistola/connector:/connector:ro" \
  -v "$PWD/../LICENSE:/LICENSE:ro" -v "$PWD/../NOTICE:/NOTICE:ro" -v "$PWD/../docs/marketplace-licences.md:/licensing.md:ro" \
  -v "$PWD/marketplace/package-readme.md:/package-readme.md:ro" -v "$PWD/build:/build" \
  "$IMAGE" sh /module/scripts/in-container.sh "$@"
