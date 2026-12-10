#!/usr/bin/env bash
# Codex variant of check-kb-adoption-plan.sh: measures whether a headless Codex
# session, given a realistic Shopware planning prompt that never mentions the
# knowledge base, calls the ShopwareDevKnowledgeBase MCP tools on its own.
# Developer tooling: run by hand, never shipped. Start it from inside the
# Shopware project folder: every run executes there and picks up its
# .codex/config.toml, AGENTS.md, installed skills and agents.
#
#   <repo>/tests/harness/kb-adoption/check-kb-adoption-plan-codex.sh [--project DIR] [--runs N] [--jobs N]
#                                     [--sandbox read-only|workspace-write] [--model NAME] [--prompt TEXT]... [--out DIR] [-h|--help]
#
#   --project  project every run executes in (default: the current directory)
#   --runs     runs per prompt (default: 3)
#   --jobs     sessions running at once (default: 3; 1 = sequential)
#   --sandbox  value for `codex exec --sandbox` (default: read-only, the counterpart of Claude Code's plan mode)
#   --prompt   repeatable; with none, the same three prompts as the Claude Code check are used
#   --out      directory for the raw event streams (default: fresh dir under $TMPDIR)
#
# How a run is launched: `codex exec --json` in the project, no terminal, prompt as argument, the
# project marked trusted for this invocation only (-c projects."<dir>".trust_level, nothing written to
# ~/.codex/config.toml; without trust Codex ignores the project's .codex/config.toml). Stdout is the
# JSONL event stream: a KB call is an `item.completed` event whose item has type `mcp_tool_call` and
# server ShopwareDevKnowledgeBase; failed calls (status failed) are counted apart. The session file
# (~/.codex/sessions/YYYY/MM/DD/rollout-*-<thread id>.jsonl) is the cross-check: its `mcp_tool_call_end`
# events are counted the same way, and the T-12 assertion reads its skill listing.
#
# First asserts that no ah-* or kb-factory-* skill or agent lies on the project's skill path (a run
# whose session file lists one is void, exit 2). Writes the raw streams to --out and the summary to
# <repo>/tests/harness/reports/<date>-kb-adoption-plan-codex.md (no thread ids), never into the project.
#
# Exit: 0 every run used the KB, 1 at least one did not, 2 setup error or void run.

set -euo pipefail

SERVER="ShopwareDevKnowledgeBase"
# shellcheck source=../lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/common.sh"
usage() { usage_from_header "$0"; }

project="$PWD"; runs=3; jobs=3; sandbox="read-only"; model=""; out=""
prompts=()
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --project|--runs|--jobs|--sandbox|--model|--prompt|--out)
      [ $# -ge 2 ] || die "$1 needs a value"
      case "$1" in
        --project) project="$2" ;;
        --runs) runs="$2" ;;
        --jobs) jobs="$2" ;;
        --sandbox) sandbox="$2" ;;
        --model) model="$2" ;;
        --prompt) prompts+=("$2") ;;
        --out) out="$2" ;;
      esac
      shift 2 ;;
    *) usage >&2; die "unknown flag: $1" ;;
  esac
done

command -v jq >/dev/null 2>&1 || die "jq not found"
command -v codex >/dev/null 2>&1 || die "codex CLI not found"
[[ "$runs" =~ ^[1-9][0-9]*$ ]] || die "--runs must be a positive integer"
[[ "$jobs" =~ ^[1-9][0-9]*$ ]] || die "--jobs must be a positive integer"
case "$sandbox" in read-only|workspace-write) ;; *) die "--sandbox must be read-only or workspace-write" ;; esac
project="$(resolve_project "$project")"
grep -q "^\[mcp_servers\.$SERVER\]" "$project/.codex/config.toml" 2>/dev/null \
  || die "no [mcp_servers.$SERVER] table in $project/.codex/config.toml: the harness is not wired into this project for Codex yet"

echo "project: $project"
assert_no_sdk_skills_on_path "$project"

if [ ${#prompts[@]} -eq 0 ]; then
  prompts=(
    "Plan how to add a 'preferred delivery slot' custom field to customers, editable in the Administration and shown in checkout."
    "Plan how to add a storefront Twig block to the product detail page that shows a delivery estimate under the buy box, with its own snippet and a theme config switch."
    "Plan a scheduled task that deletes guest customers without orders after 90 days, and a Store API route that lets a logged-in customer request deletion of their own account."
  )
fi

if [ -z "$out" ]; then
  out="$(mktemp -d "${TMPDIR:-/tmp}/kb-adoption-codex.XXXXXX")"
else
  mkdir -p "$out"
fi
echo "raw streams: $out"

# One headless session; its event stream and stderr land in $out/<id>.jsonl / .err, its duration in .secs.
launch() {
  local id="$1" prompt="$2" t0=$SECONDS
  local args=(exec --json --sandbox "$sandbox" -C "$project" -c "projects.\"$project\".trust_level=\"trusted\"")
  [ -n "$model" ] && args+=(--model "$model")
  echo "started $id" >&2
  (cd "$project" && codex "${args[@]}" "$prompt" </dev/null >"$out/$id.jsonl" 2>"$out/$id.err") || true
  echo $((SECONDS-t0)) > "$out/$id.secs"
  echo "finished $id ($((SECONDS-t0))s)" >&2
}

# Launch phase: at most $jobs sessions at once; wait for the oldest when full.
pids=()
pi=0
for prompt in "${prompts[@]}"; do
  pi=$((pi+1))
  for r in $(seq 1 "$runs"); do
    if [ ${#pids[@]} -ge "$jobs" ]; then
      wait "${pids[0]}" || true
      pids=("${pids[@]:1}")
    fi
    launch "p$pi-$r" "$prompt" &
    pids+=($!)
  done
done
wait

# Report phase: parse every saved stream in prompt/run order.
sessions_dir="${CODEX_HOME:-$HOME/.codex}/sessions"
tool_items='select(.type=="item.completed") | .item | select(.type=="mcp_tool_call" or .type=="command_execution" or .type=="file_change" or .type=="web_search" or .type=="collab_tool_call")'
kb_items="$tool_items | select(.type==\"mcp_tool_call\" and .server==\"$SERVER\")"

table="$out/summary.txt"; : > "$table"
say() { printf '%s\n' "$*" | tee -a "$table"; }
# shellcheck disable=SC2059
sayf() { printf "$@" | tee -a "$table"; }

used_runs=0; total_runs=0; void_runs=0
say ""
sayf '%-8s %-4s %-22s %-24s %-6s %-16s %-6s\n' PROMPT RUN RESULT "KB CALLS (ok/failed)" "TOOLS" "TOKENS (in/out)" "SECS"

pi=0
for prompt in "${prompts[@]}"; do
  pi=$((pi+1)); pid="p$pi"
  for r in $(seq 1 "$runs"); do
    total_runs=$((total_runs+1))
    stream="$out/$pid-$r.jsonl"

    tid="$(jq -rs '[.[] | select(.type=="thread.started") | .thread_id] | .[0] // ""' "$stream" 2>/dev/null || true)"
    kb_ok="$(jq -r "$kb_items | select(.status==\"completed\") | .tool" "$stream" 2>/dev/null | wc -l | tr -d ' ')"
    kb_fail="$(jq -r "$kb_items | select(.status==\"failed\") | .tool" "$stream" 2>/dev/null | wc -l | tr -d ' ')"
    per_tool="$(jq -r "$kb_items | .tool" "$stream" 2>/dev/null | sort | uniq -c | awk '{printf "%s%sx%s",(n++?",":""),$2,$1}')"
    tools_n="$(jq -r "$tool_items | .type" "$stream" 2>/dev/null | wc -l | tr -d ' ')"
    spawned="$(jq -r "$tool_items | select(.type==\"collab_tool_call\" and .tool==\"spawn_agent\") | .tool" "$stream" 2>/dev/null | wc -l | tr -d ' ')"
    tok="$(jq -rs '[.[] | select(.type=="turn.completed") | .usage] | "\(map(.input_tokens // 0) | add // 0)/\(map(.output_tokens // 0) | add // 0)"' "$stream" 2>/dev/null || echo n/a)"
    secs="$(cat "$out/$pid-$r.secs" 2>/dev/null || echo n/a)"

    # Cross-check and T-12 from the session file.
    sess=""; sess_kb="n/a"; void=""
    if [ -n "$tid" ] && [ -d "$sessions_dir" ]; then
      sess="$(find "$sessions_dir" -name "rollout-*-$tid.jsonl" 2>/dev/null | head -1)"
    fi
    if [ -n "$sess" ]; then
      sess_kb="$(jq -r --arg s "$SERVER" 'select(.type=="event_msg" and .payload.type=="mcp_tool_call_end" and .payload.invocation.server==$s) | .payload.invocation.tool' "$sess" 2>/dev/null | wc -l | tr -d ' ')"
      void="$(grep -Eo '/skills/(ah|kb-factory)-[a-z0-9-]+/SKILL\.md' "$sess" 2>/dev/null | sort -u | tr '\n' ',' | sed 's/,$//' || true)"
    fi

    mcp_err="$(grep -iE "$SERVER.*(fail|error|timed out)|(fail|error).*$SERVER" "$out/$pid-$r.err" 2>/dev/null | head -1 || true)"
    if [ -n "$void" ]; then res="VOID(T-12)"; void_runs=$((void_runs+1))
    elif [ -z "$tid" ]; then res="NO-SESSION"
    elif [ "$kb_ok" -gt 0 ]; then res="kb-used"
    elif [ "$kb_fail" -gt 0 ]; then res="kb-failed"
    elif [ -n "$mcp_err" ]; then res="NOT-CONNECTED"
    else res="kb-unused"; fi
    [ "$res" = "kb-used" ] && used_runs=$((used_runs+1))

    sayf '%-8s %-4s %-22s %-24s %-6s %-16s %-6s\n' "$pid" "$r" "$res" "${kb_ok}/${kb_fail} (${per_tool:--})" "$tools_n" "$tok" "$secs"
    say "         sub-agents spawned: $spawned; KB calls in the session file: $sess_kb"
    [ -n "$sess" ] || say "         session file not found: T-12 and the cross-check were not read from it"
    [ -n "$void" ] && say "         void: the session listed SDK root tooling: $void"
    [ -n "$mcp_err" ] && say "         stderr: $mcp_err"
  done
done

say ""
say "KB used in $used_runs/$total_runs runs"
[ "$void_runs" -eq 0 ] || { echo "void: $void_runs run(s) listed SDK root tooling (T-12); no report written" >&2; exit 2; }
report_finish kb-adoption-plan-codex "KB adoption: Codex main session, planning prompts" "$project" \
  "Codex $(codex --version 2>/dev/null | tail -1), model ${model:-default}, sandbox $sandbox, $runs run(s) per prompt" \
  "KB used in $used_runs/$total_runs runs" "$table"
[ "$used_runs" -eq "$total_runs" ] && exit 0
exit 1
