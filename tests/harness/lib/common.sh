# shellcheck shell=bash
# Shared by the harness checks: source it, never run it. Developer tooling, never shipped.
#
# Provides: die, usage_from_header, resolve_project, assert_no_sdk_listing (T-12),
# project_shopware_version, report_finish (dated summary under tests/harness/reports/).

HARNESS_DIR="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
REPO_ROOT="$(cd -P -- "$HARNESS_DIR/../.." && pwd -P)"
REPORTS_DIR="$HARNESS_DIR/reports"
# Root tooling of this repository; a project session must never list any of it (T-12).
SDK_TOOLING_RE='(^|[:/])(ah|kb-factory)-[a-z0-9-]+'

die() { echo "error: $*" >&2; exit 2; }

# Print the leading comment block of a script as its usage text.
usage_from_header() { awk 'NR==1{next} /^#/{sub(/^# ?/,""); print; next} {exit}' "$1"; }

# resolve_project <dir>: absolute path of the project under test; refuses the SDK root itself (T-3).
resolve_project() {
  [ -d "$1" ] || die "project dir not found: $1"
  local p; p="$(cd -P -- "$1" && pwd -P)"
  [ "$p" != "$REPO_ROOT" ] || die "the project is the SDK repository root; start the check from inside the Shopware project folder (cd shopware-project) or pass --project <dir>"
  echo "$p"
}

# T-12 for Claude Code: start a session in the project, read the init event's listing of skills,
# agents and slash commands, stop the session. Fails (exit 2) when anything from the SDK root loaded.
assert_no_sdk_listing_claude() {
  local project="$1" probe pid i names
  probe="$(mktemp "${TMPDIR:-/tmp}/kb-adoption-t12.XXXXXX")"
  ( cd "$project" && exec claude -p "ok" --permission-mode plan --output-format stream-json --verbose ) </dev/null >"$probe" 2>/dev/null &
  pid=$!
  for i in $(seq 1 90); do
    grep -q '"subtype":"init"' "$probe" 2>/dev/null && break
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  jq -e -s '[.[] | select(.type=="system" and .subtype=="init")] | length > 0' "$probe" >/dev/null 2>&1 \
    || die "T-12: the session did not report its init listing (claude CLI too old or not logged in)"
  names="$(init_sdk_names "$probe")"
  rm -f "$probe"
  [ -z "$names" ] || die "T-12 failed: the project session loaded SDK root tooling ($names). Run void. Give the project its own git repository (scripts/init-shopware-project.sh does) or move it out of this repository."
  echo "T-12: no ah-* or kb-factory-* skill or agent in the session listing"
}

# init_sdk_names <stream.jsonl>: SDK root tooling named in a stream's init listing, comma separated.
init_sdk_names() {
  jq -rs --arg re "$SDK_TOOLING_RE" '
    [.[] | select(.type=="system" and .subtype=="init") | ((.skills // []) + (.agents // []) + (.slash_commands // []))[] | tostring | select(test($re))]
    | unique | join(",")' "$1" 2>/dev/null || true
}

# T-12 for Codex, before any session: no ah-*/kb-factory-* skill folder in the project or in any
# folder above it up to the first git root (Codex reads .agents/skills along that path).
assert_no_sdk_skills_on_path() {
  local d="$1" hits="" f
  while :; do
    for f in "$d"/.agents/skills/ah-* "$d"/.agents/skills/kb-factory-* "$d"/.codex/agents/ah-* "$d"/.codex/agents/kb-factory-*; do
      [ -e "$f" ] && hits="$hits ${f#"$d"/}"
    done
    { [ -e "$d/.git" ] || [ "$d" = "/" ]; } && break
    d="$(dirname "$d")"
  done
  [ -z "$hits" ] || die "T-12 failed: SDK root tooling is on the project's skill path:$hits. Run void."
  echo "T-12: no ah-* or kb-factory-* skill or agent on the project's skill path"
}

# project_shopware_version <project>: core version from the project's vendor/composer.lock, or "unknown".
project_shopware_version() {
  local p="$1" v=""
  [ -f "$p/vendor/shopware/core/composer.json" ] && v="$(jq -r '.version // empty' "$p/vendor/shopware/core/composer.json" 2>/dev/null || true)"
  [ -n "$v" ] || { [ -f "$p/composer.lock" ] && v="$(jq -r '[.packages[]? | select(.name=="shopware/core")][0].version // empty' "$p/composer.lock" 2>/dev/null || true)"; }
  echo "${v#v}" | sed 's/^$/unknown/'
}

# report_finish <check> <title> <project> <host line> <outcome line> <table file>
# Writes tests/harness/reports/<date>-<check>.md (never overwrites; a second run the same day gets -2, -3, ...).
# The report holds the table and counts only: no session ids, no absolute paths, no raw streams.
report_finish() {
  local check="$1" title="$2" project="$3" host="$4" outcome="$5" table="$6" day n=1 file
  day="$(date +%Y-%m-%d)"
  mkdir -p "$REPORTS_DIR"
  file="$REPORTS_DIR/$day-$check.md"
  while [ -e "$file" ]; do n=$((n+1)); file="$REPORTS_DIR/$day-$check-$n.md"; done
  {
    echo "# $title - $day"
    echo
    echo "- Project: $(basename "$project"), Shopware $(project_shopware_version "$project")"
    echo "- Host: $host"
    echo "- Outcome: $outcome"
    echo
    echo '```text'
    cat "$table"
    echo '```'
  } > "$file"
  echo "report: ${file#"$REPO_ROOT"/}"
}
