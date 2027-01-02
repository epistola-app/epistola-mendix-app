#!/bin/sh
# The test app: a fictional insurer in Mendix, with the module and an Epistola of its own (compose.yml).
#   test-app.sh start   build what changed, start both, and leave them running
#   test-app.sh test    the same, and test; stops them afterwards, unless they were running already
#   test-app.sh stop    stop both and remove their data
#   test-app.sh build   only build what changed
# Settings, all optional: TEST_APP_PORT and EPISTOLA_PORT; TEST_APP_NAME, for a second one next to it from another working copy;
# TEST_APP_MENDIX, to run the module in another version of Mendix than it is made with, such as 11.18; and TEST_APP_POPUP=true, to
# complete letters in a pop-up. That needs an Epistola newer than 2.2.2 (EPISTOLA_SUITE_IMAGE).
set -eu
cd "$(dirname "$0")"
export TEST_APP_PORT="${TEST_APP_PORT:-4180}" EPISTOLA_PORT="${EPISTOLA_PORT:-4181}"
export TEST_APP_POPUP="${TEST_APP_POPUP:-false}"
# For a page of Epistola, two names, as in real life: browsers treat them as two sites. In a pop-up that takes https, or one name.
HOST=127.0.0.1
[ "$TEST_APP_POPUP" != true ] || HOST=localhost
export TEST_APP_URL="http://$HOST:$TEST_APP_PORT" EPISTOLA_URL="http://127.0.0.1:$EPISTOLA_PORT"
export EPISTOLA_IMPORT_KEY=epk_demo_000000000000000000000000000000000000
export TEST_APP_MENDIX="${TEST_APP_MENDIX:-}"
NAME="${TEST_APP_NAME:-epistola-mendix-test}"
APP=${NAME}_app_1

compose() {
  podman-compose -p "$NAME" -f compose.yml "$@" >build/compose.log 2>&1 || { cat build/compose.log >&2; return 1; }
}

running() { # and on the port that we want
  [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' "$TEST_APP_URL")" = 200 ] && podman container exists "$APP"
}

outdated() { # result, sources...: whether any of them changed since it was made
  [ ! -f "$1" ] || { result=$1; shift; [ -n "$(find "$@" -newer "$result")" ]; }
}

wait_for() { # name, container, curl arguments...: until it answers with 200
  name=$1 container=$2; shift 2
  tries=0
  until [ "$(curl -s -m 2 -o /dev/null -w '%{http_code}' "$@")" = 200 ]; do
    tries=$((tries + 1))
    if [ $tries -gt 180 ] || [ "$(podman container inspect -f '{{.State.Running}}' "$container")" != true ]; then
      podman logs --tail 60 "$container" >&2
      echo "$name did not start." >&2
      exit 1
    fi
    sleep 1
  done
}

rebuilt=
build() { # what changed
  PACKAGE=build/package/Epistola.mpk
  if outdated $PACKAGE module.scm letters.scm dutch.scm javasource javascriptsource themesource scripts toolbox ../connector/src/main marketplace ../docs/marketplace-licences.md ../LICENSE ../NOTICE; then
    echo "Building the module, half a minute..."
    ./build.sh
  fi
  [ "$(cat build/Insurer.version 2>/dev/null)" = "$TEST_APP_MENDIX" ] || rm -f build/Insurer.tar
  if outdated build/Insurer.tar $PACKAGE test-app scripts toolbox; then
    echo "Building the app, a quarter of a minute..."
    ./build.sh test-app
    echo "$TEST_APP_MENDIX" >build/Insurer.version
    rebuilt=yes
  fi
}

start() {
  mkdir -p build
  echo "Starting Epistola..."
  compose up -d epistola
  build
  [ -z "$rebuilt" ] || podman rm -f "$APP" >/dev/null 2>&1 || true
  wait_for Epistola "${NAME}_epistola_1" -H "Authorization: ApiKey $EPISTOLA_IMPORT_KEY" "$EPISTOLA_URL/api/tenants/demo/catalogs"
  rm -rf build/converted
  node ../converter/src/cli.ts build/Insurer/Insurer.mpr --out build/converted --catalog "Old templates" >build/convert.log
  node test-app/letters.ts build/letters.zip
  node test/import-catalog.ts build/converted/catalog.zip build/letters.zip
  # Epistola's form only goes back to addresses that it knows. By hand: Settings, Applications, Form return addresses.
  podman exec "${NAME}_postgres_1" psql -q -U epistola -d epistola -c \
    "update applications set allowed_return_urls = '{$TEST_APP_URL}' where tenant_key = 'demo'"
  [ "$TEST_APP_POPUP" != true ] || podman exec "${NAME}_postgres_1" psql -q -U epistola -d epistola -c \
    "update applications set allowed_embed_origins = '{$TEST_APP_URL}' where tenant_key = 'demo'" 2>/dev/null ||
    echo "This Epistola is too old for a pop-up. The app says so under Letters."
  if running; then
    podman exec "$APP" sh /module/scripts/in-container.sh new-mappings
  else
    echo "Starting the app..."
    podman rm -f "$APP" >/dev/null 2>&1 || true
    compose up -d app
    wait_for "The app" "$APP" "$TEST_APP_URL"
    wait_for "The first letters" "$APP" "$TEST_APP_URL/test/ready"
  fi
}

stop() {
  podman logs "$APP" >build/app.log 2>&1 || true
  compose down -v
}

case "${1:-}" in
  build) mkdir -p build; build ;;
  start)
    start
    echo "The test app: $TEST_APP_URL"
    echo "Its Epistola: $EPISTOLA_URL (admin@local, local-dev-admin)"
    echo "Stop them with: mise run test-app:stop"
    ;;
  test)
    running || trap stop EXIT
    start
    rm -rf build/documents
    (
      cd ../connector
      export EPISTOLA_TENANT=demo EPISTOLA_REGISTRY=exchange.epistola.app EPISTOLA_NAMESPACE=demo
      export EPISTOLA_CATALOG=old-templates EPISTOLA_API_KEY=$EPISTOLA_IMPORT_KEY
      ./gradlew test --tests '*EpistolaIT' --rerun # Gradle does not see that Epistola changed
    ) >build/connector.log 2>&1 &
    connector=$!
    failed=0
    node --test test/*.test.ts || failed=1
    wait $connector || failed=1
    cat build/connector.log
    exit $failed
    ;;
  stop) stop ;;
  *) sed -n '2,5s/^# //p' test-app.sh >&2; exit 2 ;;
esac
