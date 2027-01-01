#!/usr/bin/env bash
# Builds a signed APT repository: build-apt-repo.sh <directory with .deb files> <output directory>
# Needs apt-ftparchive, gpg and GPG_KEY_ID (the key must already be imported). GPG_PASSPHRASE is optional.
set -euo pipefail

debs=$(cd "$1" && pwd)
mkdir -p "$2"
cd "$2"

mkdir -p pool/main dists/stable/main/binary-amd64
cp "$debs"/*.deb pool/main/

apt-ftparchive packages pool > dists/stable/main/binary-amd64/Packages
gzip -9kf dists/stable/main/binary-amd64/Packages

# Written outside dists first, so that Release does not list itself.
release=$(mktemp)
apt-ftparchive \
  -o APT::FTPArchive::Release::Origin="Music Tag Editor" \
  -o APT::FTPArchive::Release::Label="Music Tag Editor" \
  -o APT::FTPArchive::Release::Suite=stable \
  -o APT::FTPArchive::Release::Codename=stable \
  -o APT::FTPArchive::Release::Architectures=amd64 \
  -o APT::FTPArchive::Release::Components=main \
  release dists/stable > "$release"
install -m 644 "$release" dists/stable/Release
rm "$release"

sign() {
  gpg --batch --yes --pinentry-mode loopback --passphrase-fd 3 --local-user "$GPG_KEY_ID" "$@" 3<<< "${GPG_PASSPHRASE:-}"
}
sign --clearsign -o dists/stable/InRelease dists/stable/Release
sign --armor --detach-sign -o dists/stable/Release.gpg dists/stable/Release
gpg --batch --yes --export "$GPG_KEY_ID" > music-tag-editor.gpg
