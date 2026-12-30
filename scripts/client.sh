#!/bin/sh
# Builds Epistola's Java client, app.epistola.contract:client-java, into build/maven. Only until it is on Maven Central
# (docs/open-questions.md): then this script, and the two places that read build/maven, can go.
#   scripts/client.sh ../epistola-contract   a checkout of https://github.com/epistola-app/epistola-contract
set -eu
CONTRACT=$(cd "${1:?Give the folder of a checkout of epistola-contract that has contracts/api/clients/java}" && pwd)
MAVEN=$(cd "$(dirname "$0")/.." && pwd)/build/maven
[ -f "$CONTRACT/contracts/api/build/openapi.yaml" ] || make -C "$CONTRACT" bundle
cd "$CONTRACT/contracts/api/clients/java"
./gradlew publishToMavenLocal -Pversion=2.2-SNAPSHOT -Dmaven.repo.local="$MAVEN"
