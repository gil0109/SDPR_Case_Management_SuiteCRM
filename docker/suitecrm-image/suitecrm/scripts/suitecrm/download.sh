#!/bin/sh
set -eu

version=8.10.4
url='https://suitecrm.com/download/168/suite810/571064/suitecrm-8-10-4.zip'
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'exit 1' HUP INT TERM
archive="$work/SuiteCRM-$version.zip"

curl --fail --silent --show-error --location --retry 3 \
  --proto '=https' --proto-redir '=https' --output "$archive" "$url"
if [ -n "${SUITECRM_SHA256:-}" ]; then
  printf '%s  %s\n' "$SUITECRM_SHA256" "$archive" | sha256sum -c -
fi
unzip -q "$archive" -d "$work/unpacked"
root="$work/unpacked"
if [ ! -f "$root/bin/console" ]; then
  console=$(find "$root" -mindepth 3 -maxdepth 3 -type f -path '*/bin/console' -print)
  if [ -z "$console" ] || [ ! -f "$console" ]; then
    echo 'Could not identify a single SuiteCRM application root in the package.' >&2
    exit 1
  fi
  root=${console%/bin/console}
fi
for path in VERSION vendor/autoload.php public/index.php; do
  if [ ! -f "$root/$path" ]; then
    printf 'Packaged SuiteCRM file missing: %s\n' "$path" >&2
    exit 1
  fi
done
if [ "$(tr -d '[:space:]' < "$root/VERSION")" != "$version" ]; then
  echo 'SuiteCRM package VERSION does not match the pinned release.' >&2
  exit 1
fi
mkdir -p /suitecrm
if [ -n "$(find /suitecrm -mindepth 1 -maxdepth 1 -print -quit)" ]; then
  echo 'Refusing to overwrite a populated /suitecrm directory.' >&2
  exit 1
fi
cp -a "$root/." /suitecrm/
