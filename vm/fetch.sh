#!/bin/sh
# fetch.sh: gets the machine that the file "release" names into public/vm/. Wrangler runs it before every deploy (see
# wrangler.jsonc), as Cloudflare builds the site from the repository, where the machine is missing. One that is already
# there stays, because it may be a newer one that build.sh has just made.
set -e
cd "$(dirname "$0")"
[ ! -f ../public/vm/current.json ] || exit 0
read -r id sum < release
mkdir -p out ../public/vm
trap 'rm -f "out/$id.tar"' EXIT
echo "Getting the Linux machine $id"
curl -fsSL --retry 3 -o "out/$id.tar" "https://github.com/darciarch/portfolio/releases/download/machine/$id.tar"
echo "$sum  out/$id.tar" | sha256sum -c -
tar x -C ../public/vm -f "out/$id.tar"
