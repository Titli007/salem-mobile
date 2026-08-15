#!/usr/bin/env bash
#
# audit-responsive.sh — surface places in the codebase that violate the
# responsive-design contract documented in constants/responsive.ts.
#
# Run from the mobile/ directory:
#   bash scripts/audit-responsive.sh
#
# Exit code: 0 if no violations, 1 otherwise. The violation count is
# printed at the end of stdout. (Earlier versions exited with the count,
# but bash wraps exit codes mod 256 — at 256/512/… violations the
# script accidentally exited 0, which would silently rubber-stamp a
# broken state in CI.)
#
# De-noising: matches run against a COMMENT-STRIPPED copy of every file
# (block comments /* */, JSX comments {/* */}, and // line comments are
# blanked). Commented-out JSX therefore no longer counts as a violation.
# Note: named text-size tokens are \b-anchored (text-lg, text-sm, …) so
# colour/weight classes like text-light or text-slate-400 never match.

set -uo pipefail
cd "$(dirname "$0")/.."

# ANSI colour helpers
B="\033[1m"; R="\033[31m"; Y="\033[33m"; G="\033[32m"; N="\033[0m"

# ---------------------------------------------------------------------------
# Build a comment-stripped corpus once: lines of "path:lineno:content" with
# every comment region blanked. The awk pass tracks multi-line /* */ blocks
# (which also covers JSX {/* */}) and blanks // line comments to EOL. String
# literals containing // (e.g. URLs) get truncated too — acceptable for an
# audit heuristic since we only scan className / style contexts.
# ---------------------------------------------------------------------------
if command -v rg >/dev/null 2>&1; then
  FILES=$(rg --files -g "*.ts" -g "*.tsx" app components 2>/dev/null)
else
  FILES=$(find app components -type f \( -name "*.ts" -o -name "*.tsx" \) 2>/dev/null)
fi

CORPUS="$(mktemp)"
trap 'rm -f "$CORPUS"' EXIT

printf "%s\n" "$FILES" | while IFS= read -r f; do
  [ -n "$f" ] || continue
  awk -v path="$f" '
    {
      line = $0; out = ""; i = 1; n = length(line)
      while (i <= n) {
        if (inblock) {
          rest = substr(line, i)
          idx = index(rest, "*/")
          if (idx == 0) { i = n + 1 } else { i = i + idx + 1; inblock = 0 }
          continue
        }
        two = substr(line, i, 2)
        if (two == "//") { break }            # line comment — drop rest
        if (two == "/*") { inblock = 1; i += 2; continue }
        out = out substr(line, i, 1)
        i++
      }
      print path ":" FNR ":" out
    }
  ' "$f"
done > "$CORPUS"

# ---------------------------------------------------------------------------
# Files EXEMPT from the responsive-design contract — filtered out of the corpus
# once so every section below skips them. Rationale per entry:
#   - components/RootErrorBoundary.tsx — renders ABOVE SafeAreaProvider when the
#     app has crashed, so it cannot use ResponsiveText/useResponsiveLayout (the
#     hooks would throw with no provider). Its fixed StyleSheet sizes are
#     deliberate and must stay.
#   - app/(screens)/debug/ — dev-only debug screens, never shipped to end users.
#   - components/audio/RecordingDiagnostic.tsx, SimpleRecordingTest.tsx —
#     dev-only audio diagnostics, not part of the product UI.
#   - components/ui/BannerWithText.tsx — legacy component, no longer rendered
#     (call sites replaced by ImageBackground); retained only for reference.
# ---------------------------------------------------------------------------
EXEMPT_RE='^(components/RootErrorBoundary\.tsx:|components/audio/RecordingDiagnostic\.tsx:|components/audio/SimpleRecordingTest\.tsx:|components/ui/BannerWithText\.tsx:|app/\(screens\)/debug/)'
grep -vE "$EXEMPT_RE" "$CORPUS" > "$CORPUS.filtered" && mv "$CORPUS.filtered" "$CORPUS"

# GREP scans the stripped corpus. Honours the same -e PATTERN (repeatable)
# and -g "!path-prefix" exclude flags the section() calls already use.
GREP() {
  local patterns=() excludes=()
  while [ $# -gt 0 ]; do
    case "$1" in
      -e) patterns+=("$2"); shift 2 ;;
      -g) excludes+=("${2#!}"); shift 2 ;;   # only the "!exclude" form is used
      *)  shift ;;
    esac
  done
  # NB: macOS ships bash 3.2, where "${arr[@]}" on an EMPTY array under
  # `set -u` aborts with "unbound variable". Guard every expansion with the
  # ${arr[@]+...} idiom so sections without a -g exclude still run.
  local combined=""
  local p
  for p in ${patterns[@]+"${patterns[@]}"}; do
    combined="${combined:+$combined|}$p"
  done

  local out; out=$(grep -E "$combined" "$CORPUS" || true)
  local ex
  for ex in ${excludes[@]+"${excludes[@]}"}; do
    out=$(printf "%s\n" "$out" | grep -v "^$ex:" || true)
  done
  printf "%s" "$out"
}

TOTAL=0

section () {
  local title="$1"; shift
  local found; found=$(GREP "$@" || true)
  local count; count=$(printf "%s" "$found" | grep -c . || true)
  if [ "$count" -gt 0 ]; then
    printf "\n${B}${Y}[%d]${N} %s\n" "$count" "$title"
    printf "%s\n" "$found" | head -25
    if [ "$count" -gt 25 ]; then
      printf "  … and %d more\n" "$((count - 25))"
    fi
    TOTAL=$((TOTAL + count))
  fi
}

printf "${B}Shalem responsive-design audit${N}\n"
printf "Scanning app/ and components/ for hard-coded layout values (comments stripped)…\n"

# 1. Hard-coded fontSize in inline styles. Should use ResponsiveText
#    or pull from typography().
section "Hard-coded fontSize: NN in inline style" \
  -e "fontSize:\s*[0-9]+"

# 2. Large fixed margin / padding via NativeWind utilities. mb-20 / mt-32
#    etc. usually indicate a layout sized for a specific device.
section "Large hard-coded margins or paddings (>=mb-20 / mt-20)" \
  -e "className=\"[^\"]*\b(m|p)[btlrxy]?-(2[0-9]|3[0-9]|4[0-9])\b"

# 3. (Retired) The old "flex-1 items-center justify-center" heuristic flagged
#    every legitimate centered layout (orb screens, loading states) — pure
#    noise, not a real violation. The actual Bug_02/04 overlap signature is a
#    hard-coded large bottom margin on a spacer, which section 2 already
#    catches; StackLayout/BottomActionBar is the fix.

# 4. Direct useWindowDimensions calls — every consumer should be the
#    useResponsiveLayout hook.
section "Direct useWindowDimensions usage (should be useResponsiveLayout)" \
  -e "useWindowDimensions\(\)"

# 5. Raw RefreshControl without the responsive wrapper. Bug_05.
# Exclude the wrapper itself — it has to use the raw component internally,
# and the kit comment that documents the anti-pattern.
section "Raw RefreshControl usage (should be ResponsiveRefreshControl)" \
  -e "<RefreshControl\b" \
  -g "!components/shared/ResponsiveRefreshControl.tsx"

# 6. PNG <Image> at small icon sizes — likely the blurry-icon pattern.
section "Small PNG <Image> (24×24-ish) — likely needs @2x/@3x or vector swap" \
  -e "<Image[^/]*className=\"[^\"]*\bw-[4-8]\s+h-[4-8]\b"

# 7. Hard-coded numeric HEIGHT >= 90 in styles. Tall fixed heights are the
#    clip-risk on short (4") devices; small fixed sizes (icons, avatars,
#    toggles, border radii, widths) are legitimately fixed, so they're not
#    flagged. Note: minHeight is case-sensitively distinct from height and
#    is the recommended fix, so it is intentionally NOT matched.
#    The char class excludes '-' so CSS max-height/min-height/line-height in
#    injected WebView HTML strings don't false-positive (those are not RN).
section "Hard-coded tall height (>=90) in style props — risks clipping on 4\"" \
  -e "[^a-zA-Z-]height:\s*(9[0-9]|[1-9][0-9][0-9]+)"

# 8. Tailwind text-size classes — these bake fontSize at one device
#    size. Prefer <ResponsiveText size="..."> or style={{ fontSize: scale(...) }}.
section "Tailwind text-size class in className (should be ResponsiveText)" \
  -e "className=\"[^\"]*\btext-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|7xl)\b"

# 9. NativeWind arbitrary text size — `text-[20px]`, `text-[14pt]`,
#    `leading-[24px]`, etc. Same anti-pattern as the named sizes above:
#    bakes a fontSize/lineHeight at one device size with no scaling.
section "NativeWind arbitrary text/leading size in className" \
  -e "className=\"[^\"]*\b(text|leading)-\[[0-9]"

printf "\n"
if [ "$TOTAL" -eq 0 ]; then
  printf "${G}✓ No responsive-contract violations found.${N}\n"
else
  printf "${R}✗ Found %d potential violations.${N} Review each against the contract in constants/responsive.ts.\n" "$TOTAL"
fi

if [ "$TOTAL" -eq 0 ]; then
  exit 0
else
  exit 1
fi
