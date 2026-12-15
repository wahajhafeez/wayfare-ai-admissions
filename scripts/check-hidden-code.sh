#!/usr/bin/env bash
# Fails when a text file in the repo contains hidden code (security rule 4.17):
#   - a line longer than 200 characters in a source or config file,
#   - a run of 40 or more spaces followed by more text (code pushed off-screen),
#   - invisible Unicode controls (bidi overrides, zero-width marks, tag characters).
# Checks tracked files and new files that are not ignored, so it also works before the first commit.
# Skipped for the length rule only: Markdown (prose and tables) and generated files, that is
# pnpm-lock.yaml and the drizzle-kit output in backend/src/database/migrations/.
# Usage: pnpm check:hidden-code   (from the repo root)
set -euo pipefail
export LC_ALL=C.UTF-8

max_length=200
status=0

while IFS= read -r -d '' file; do
  [ -f "$file" ] || continue
  case "$file" in
    *.svg | *.ico | *.png | *.jpg | *.jpeg | *.webp | *.gif | *.woff | *.woff2 | *.pdf)
      continue
      ;;
  esac

  # Skip binary and empty files.
  grep -Iq . "$file" || continue

  case "$file" in
    pnpm-lock.yaml | backend/src/database/migrations/* | *.md) ;;
    *)
      if ! awk -v max="$max_length" -v file="$file" '
          length($0) > max { printf "%s:%d: line has %d characters (max %d)\n", file, NR, length($0), max; bad = 1 }
          END { exit bad }' "$file"; then
        status=1
      fi
      ;;
  esac

  # A "|" or box-drawing character after the spaces is a table cell or an ASCII diagram, not hidden code.
  if grep -nP ' {40,}[^\s|│▼▲]' "$file"; then
    echo "$file: text after a long run of spaces"
    status=1
  fi

  if grep -nP '[\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2060}-\x{2069}\x{E0001}\x{E0020}-\x{E007F}]' "$file"; then
    echo "$file: invisible Unicode control characters"
    status=1
  fi
done < <(git ls-files -z --cached --others --exclude-standard)

if [ "$status" -ne 0 ]; then
  echo "::error::Hidden-code check failed. See the lines above."
  exit 1
fi

echo "Hidden-code check passed."
