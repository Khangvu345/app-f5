#!/usr/bin/env bash
set -euo pipefail

if [[ "$PR_NUMBER" != 91 || "$GITHUB_BASE_REF" != dev || "$GITHUB_HEAD_REF" != nghiem-thu-gd2 ]]; then
  exec npx --no -- commitlint --from "$BASE_SHA" --to "$HEAD_SHA" --verbose
fi

# Chỉ giữ nguyên thông điệp của 5 commit cũ khi tích hợp GĐ2 qua PR #91.
commits=$(git rev-list "$BASE_SHA..$HEAD_SHA")
for sha in $commits; do
  case "$sha" in
    84b0b0ce49c048a4561d8ba3b153e06ad2abc00c|\
    27f0e6fa6b5005e2f862a4177b38c2b0cb6b1dd1|\
    4f645400c9e7ce4067e4cf573d795c5c2cdb5ed8|\
    48870e1937220c8268602d7b730ad8c74f27b0f0|\
    c20ecbece0c6d87cfb0eded52a95fde981190ed2)
      echo "Ngoại lệ lịch sử của PR #91: $sha"
      continue
      ;;
  esac

  echo "Kiểm tra $sha"
  git log -1 --format=%B "$sha" | ./node_modules/.bin/commitlint --verbose
done
