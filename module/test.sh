#!/bin/sh
# Tests the module in a running Mendix app. Needs a running Epistola and these variables: EPISTOLA_URL, EPISTOLA_TENANT,
# EPISTOLA_REGISTRY, EPISTOLA_NAMESPACE, EPISTOLA_API_KEY (makes documents) and EPISTOLA_IMPORT_KEY (imports a catalog).
# Use a test tenant: this adds releases to the catalog "mendix-module-test".
#   test.sh            build, start, test, stop
#   test.sh --keep     the same, but leave the app running; stop it with: podman rm -f epistola-mendix-module-test
#   test.sh --rerun    convert again and test, on the app that --keep left running
set -eu
cd "$(dirname "$0")"
CATALOG=mendix-module-test
CONTAINER=epistola-mendix-module-test
PORT=${TEST_APP_PORT:-4180}
export TEST_APP_URL="http://127.0.0.1:$PORT"
: "${EPISTOLA_URL:?}" "${EPISTOLA_TENANT:?}" "${EPISTOLA_REGISTRY:?}" "${EPISTOLA_NAMESPACE:?}" "${EPISTOLA_API_KEY:?}" "${EPISTOLA_IMPORT_KEY:?}"

convert() {
  rm -rf build/converted build/documents
  node ../converter/src/cli.ts build/Insurer/Insurer.mpr --out build/converted --catalog "$CATALOG" >build/convert.log
  node test/import-catalog.ts build/converted/catalog.zip
}

start() {
  # In the container, this computer has another name.
  MX_Epistola_Url="$(echo "$EPISTOLA_URL" | sed -E 's#//(localhost|127\.0\.0\.1)#//host.containers.internal#')"
  MX_Epistola_Tenant="$EPISTOLA_TENANT" MX_Epistola_Registry="$EPISTOLA_REGISTRY" MX_Epistola_Namespace="$EPISTOLA_NAMESPACE"
  MX_Epistola_Catalog="$CATALOG" MX_Epistola_ApiKey="$EPISTOLA_API_KEY"
  export MX_Epistola_Url MX_Epistola_Tenant MX_Epistola_Registry MX_Epistola_Namespace MX_Epistola_Catalog MX_Epistola_ApiKey
  podman run -d --name "$CONTAINER" -p "127.0.0.1:$PORT:8080" -v "$PWD:/module:ro" -v "$PWD/build:/build" -v "$PWD/../build/maven:/maven:ro" \
    -e MX_Epistola_Url -e MX_Epistola_Tenant -e MX_Epistola_Registry -e MX_Epistola_Namespace -e MX_Epistola_Catalog -e MX_Epistola_ApiKey \
    localhost/epistola-mendix-toolbox:latest sh /module/scripts/in-container.sh run-app >/dev/null
  echo "Starting the app..."
  tries=0
  until curl -s -o /dev/null "$TEST_APP_URL"; do
    tries=$((tries + 1))
    if [ $tries -gt 180 ] || ! podman container inspect -f '{{.State.Running}}' "$CONTAINER" | grep -q true; then
      podman logs --tail 60 "$CONTAINER"
      echo "The app did not start." >&2
      exit 1
    fi
    sleep 1
  done
}

stop() {
  podman logs "$CONTAINER" >build/app.log 2>&1
  podman rm -f "$CONTAINER" >/dev/null 2>&1
}

if [ "${1:-}" = --rerun ]; then
  convert
  podman exec "$CONTAINER" sh /module/scripts/in-container.sh new-mappings
else
  ./build.sh test-app
  convert
  [ "${1:-}" = --keep ] || trap stop EXIT
  start
fi
node --test test/module.test.ts
