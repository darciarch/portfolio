#!/bin/sh
# release.sh: puts the machine from public/vm/ on GitHub, as a file of the release "machine", and writes its name and
# checksum into the file "release". The machine is far too large for the repository, and Cloudflare builds the site from
# the repository, so fetch.sh gets it from there. Needs gh, logged in. After it, commit "release" and push.
set -e
cd "$(dirname "$0")"
id=$(sed 's/.*"id":"\([0-9a-f]*\)".*/\1/' ../public/vm/current.json)
trap 'rm -f "out/$id.tar"' EXIT
# current.json comes last, because fetch.sh takes it as the sign that everything is there
tar c -C ../public/vm --owner=0 --group=0 --sort=name -f "out/$id.tar" "$id" current.json
gh release view machine > /dev/null 2>&1 || gh release create machine --latest=false --title "The Linux machine" \
    --notes "What the Quickshell and Waybar pages run, made by vm/build.sh. The site takes the one that vm/release names, so the others can be deleted."
gh release upload machine "out/$id.tar" --clobber
echo "$id $(sha256sum "out/$id.tar" | cut -d' ' -f1)" > release
cat release
