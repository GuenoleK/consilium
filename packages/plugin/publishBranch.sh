#!/usr/bin/env bash
# Commit an assembled plugin folder to the `plugin` branch, which the tools install and update from.
# Usage, from the checkout of a GitHub Actions run: publishBranch.sh <assembled folder>
# The working tree is left alone, and the branch only ever moves forward: installed copies can always follow it.
set -euo pipefail

# It pushes: never from a developer's clone.
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "Only GitHub Actions publishes the plugin." >&2; exit 1; }

folder=$(cd "$1" && pwd)
branch=plugin
source=$(git rev-parse HEAD)

for file in .claude-plugin/marketplace.json .agents/plugins/marketplace.json plugins/consilium/packages/mcp/dist/index.js; do
  [ -f "$folder/$file" ] || { echo "Incomplete plugin: $file is missing" >&2; exit 1; }
done

if [ "$(git ls-remote origin refs/heads/main | cut -f1)" != "$source" ]; then
  echo "main has moved on: the run of its latest commit publishes the plugin."
  exit 0
fi

index=$(mktemp -d)
trap 'rm -rf "$index"' EXIT
export GIT_INDEX_FILE="$index/index"
git -c core.autocrlf=false --work-tree="$folder" add --all --force -- "$folder"
tree=$(git write-tree)

parent=()
if [ -n "$(git ls-remote origin "refs/heads/$branch")" ]; then
  git fetch --quiet --depth=1 origin "refs/heads/$branch"
  if [ "$(git rev-parse 'FETCH_HEAD^{tree}')" = "$tree" ]; then
    echo "The plugin has not changed."
    exit 0
  fi
  parent=(-p "$(git rev-parse FETCH_HEAD)")
fi

version=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$folder/package.json")
commit=$(git commit-tree "$tree" "${parent[@]}" -m "Build Consilium $version from ${source:0:7}")
git push --quiet origin "$commit:refs/heads/$branch"
echo "Published Consilium $version on the $branch branch."
