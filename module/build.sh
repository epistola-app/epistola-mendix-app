#!/bin/sh
# Builds the module package, build/package/Epistola.mpk, and with "test-app" also the app that tests it.
set -eu
cd "$(dirname "$0")"
IMAGE=localhost/epistola-mendix-toolbox:latest
podman image exists "$IMAGE" || podman build -t "$IMAGE" toolbox
mkdir -p build
podman run --rm -v "$PWD:/module:ro" -v "$PWD/../connector/src/main/java/epistola/connector:/connector:ro" \
  -v "$PWD/../LICENSE:/LICENSE:ro" -v "$PWD/../NOTICE:/NOTICE:ro" -v "$PWD/build:/build" \
  "$IMAGE" sh /module/scripts/in-container.sh "$@"
