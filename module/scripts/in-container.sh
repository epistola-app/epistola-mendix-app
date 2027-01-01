#!/bin/sh
# Runs in the toolbox container; build.sh starts it. Works on the disk of the container, because a Mendix app has
# thousands of small files, and copies only the results to /build.
set -eu
PACKAGE=/build/package/Epistola.mpk
export GRADLE_USER_HOME=/build/gradle
mkdir -p /work /build/package "$GRADLE_USER_HOME/init.d"

# Mendix gets Java libraries from Maven Central. Pre-releases of client-java are only on Epistola's own registry.
cat >"$GRADLE_USER_HOME/init.d/client-java.gradle" <<'GRADLE'
allprojects {
  repositories {
    maven {
      name = 'EpistolaPackages'
      url = 'https://packages.epistola.app/maven'
      content { includeGroup 'app.epistola.contract' }
    }
  }
}
GRADLE

timed() { # label, command...
  label=$1; shift
  start=$(date +%s%N)
  "$@" >"/work/$label.log" 2>&1 || { cat "/work/$label.log"; echo "FAILED: $label" >&2; exit 1; }
  echo "$label: $((($(date +%s%N) - start) / 1000000)) ms"
}

change() { # label, script...: runs the scripts on the app in this folder as one
  label=$1; shift
  { echo '(import (scheme base) (mendix))'; cat "$@" /module/scripts/save.scm; } >"/work/$label.scm"
  timed "$label" mendix script run ./*.mpr "/work/$label.scm" --fuel 50000000
}

new_app() { # name
  timed "$1-create" mendix app create --target-version "$MENDIX_VERSION" --app-name "$1" --output-dir "/work/$1"
  cd "/work/$1"
}

module() {
  new_app Module
  cp -R /module/javasource/. javasource/
  cp -R /module/javascriptsource/. javascriptsource/
  cp -R /module/themesource/. themesource/
  cp -R /connector javasource/epistola/
  change module /module/module.scm /module/letters.scm /module/scripts/translate.scm /module/dutch.scm
  for source in javasource javascriptsource; do
    diff -r "/module/$source/epistola/actions" "$source/epistola/actions" || {
      echo "The model and the code in $source declare a different action; copy the declaration above." >&2
      exit 1
    }
  done
  timed module-export mendix script run ./*.mpr -e "(export-module! 'Epistola \"/build/package\" 'replace)"
}

# The Marketplace wants a README and the licences in the package. Those of the libraries come out of the libraries themselves.
# Also for a package that Studio Pro exported from an app with this module.
add_texts() {
  mkdir -p /work/licences/libraries /work/licences/widgets
  cd /work/licences
  cp /LICENSE license.txt
  cp /NOTICE notice.txt
  cp /licensing.md licensing.txt
  cp /package-readme.md README.md
  unzip -qj "$PACKAGE" 'vendorlib/*' -d libraries
  unzip -qj "$PACKAGE" 'widgets/*' -d widgets
  (cd libraries && sha256sum * | sort -k 2) >libraries.sha256
  sort -k 2 /build/libraries.sha256 | diff - libraries.sha256 || {
    echo "Mendix downloaded other libraries (>) than those that the connector was tested with (<)." >&2
    exit 1
  }
  for library in libraries/*.jar; do
    texts=$(unzip -Z1 "$library" | grep -iE '^META-INF/(.*/)?[^/]*(licen[cs]e|notice)[^/]*$') || {
      echo "$library holds no licence; find out which one it has." >&2
      exit 1
    }
    printf '\n%s\n%s\n' "================ $(basename "$library")" "$texts"
    for text in $texts; do
      printf '\n---- %s\n\n' "$text"
      if unzip -p "$library" "$text" | cmp -s - license.txt; then
        echo "Apache License 2.0, the same text as license.txt"
      else
        unzip -p "$library" "$text"
      fi
    done
  done >third-party-licenses.txt
  # Mendix adds the widgets that the pages use. They list the libraries in them, with their licences.
  for widget in widgets/*.mpk; do
    for text in License.txt dependencies.txt; do
      printf '\n================ %s: %s\n\n' "$(basename "$widget")" "$text"
      unzip -p "$widget" "$text" || { echo "$widget holds no $text; find out which licence it has." >&2; exit 1; }
    done
  done >>third-party-licenses.txt
  jar --update --no-manifest --file "$PACKAGE" README.md license.txt licensing.txt notice.txt third-party-licenses.txt
}

test_app() {
  new_app Insurer
  cp /module/test-app/logo.png .
  cp -R /module/test-app/theme/web/. theme/web/
  cp -R /module/test-app/javasource/. javasource/
  timed import mendix script run ./*.mpr -e "(import-module! \"$PACKAGE\")"
  set --
  for part in domain templates microflows data layout comparison people letters pages rights; do
    set -- "$@" "/module/test-app/$part.scm"
  done
  change test-app "$@" /module/scripts/translate.scm /module/test-app/dutch.scm
  # The converter needs the model; run_app needs everything.
  rm -rf /build/Insurer && mkdir /build/Insurer
  cp -R ./*.mpr mprcontents /build/Insurer/
  # test-app.sh builds again when a source is newer than this file, so it must be there only when it is complete.
  tar -C /work -cf /build/Insurer.tar.new Insurer && mv /build/Insurer.tar.new /build/Insurer.tar
}

# What Mendix itself finds in the module: errors, warnings, deprecations, and its best practices and security recommendations.
review() {
  tar -C /work -xf /build/Insurer.tar
  cd /work/Insurer
  mendix app check ./*.mpr --warnings --deprecations --best-practice --info --enable-security-recommendations --module-names Epistola \
    >/build/review.txt || [ $? = 1 ] # 1: it found something, which is in the file.
}

run_app() { # serves the test app with the converted documents
  tar -C /work -xf /build/Insurer.tar
  # Its own copy: Gradle keeps the folder locked for as long as the app runs, and then the module could not be built.
  cp -R "$GRADLE_USER_HOME" /work/gradle
  export GRADLE_USER_HOME=/work/gradle
  cd /work/Insurer
  mkdir -p resources
  cp -R /build/converted/resources/. resources/
  exec mendix app run ./*.mpr --fresh-data
}

case "${1:-module}" in
  module) module; add_texts ;;
  add-texts) add_texts ;;
  review) review ;;
  test-app) test_app ;;
  run-app) run_app ;;
  new-mappings) cp -R /build/converted/resources/. /work/Insurer/deployment/model/resources/ ;;
  *) echo "Unknown task $1" >&2; exit 2 ;;
esac
