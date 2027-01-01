#!/bin/sh
# Builds the module package, build/package/Epistola.mpk; or with "test-app" the app that tests that package.
set -eu
cd "$(dirname "$0")"
IMAGE=localhost/epistola-mendix-toolbox:latest
podman build --quiet -t "$IMAGE" toolbox >/dev/null # From the cache, unless the toolbox changed.
mkdir -p build
../connector/gradlew -q -p ../connector libraryChecksums
podman run --rm -v "$PWD:/module:ro" -v "$PWD/../connector/src/main/java/epistola/connector:/connector:ro" \
  -v "$PWD/../LICENSE:/LICENSE:ro" -v "$PWD/../NOTICE:/NOTICE:ro" -v "$PWD/build:/build" \
  "$IMAGE" sh /module/scripts/in-container.sh "$@"
