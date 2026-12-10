#!/usr/bin/env bash
# Measures whether Claude Code's built-in Explore subagent, asked a realistic
# Shopware "where/how does X work" question that never mentions the knowledge
# base, calls the ShopwareDevKnowledgeBase MCP tools on its own. Developer
# tooling: run by hand, never shipped. Start it from inside the Shopware project
# folder: every run executes there and picks up its .mcp.json, settings,
# installed skills and agents.
#
#   <repo>/tests/harness/kb-adoption/check-kb-adoption-explore.sh [--project DIR] [--runs N] [--jobs N]
#                                        [--mode plan|default] [--model NAME] [--prompt TEXT]... [--out DIR] [-h|--help]
#
#   --project  project every run executes in (default: the current directory)
#   --runs     runs per prompt (default: 3)
#   --jobs     sessions running at once (default: 3; 1 = sequential); same token cost, less wall time
#   --mode     value for --permission-mode (default: plan, read-only)
#   --prompt   repeatable question for Explore; with none, three built-in questions are used
#   --out      directory for the raw streams (default: fresh dir under $TMPDIR)
#
# Each prompt is wrapped in a sentence telling the main session to delegate to
# Explore, so the parent writes Explore's brief as it would in real use. Only
# KB calls inside Explore's own transcripts count (subagents/agent-<id>.jsonl
# whose agent-<id>.meta.json says agentType "Explore"); the main session's KB
# calls are shown for context. A run that never spawned Explore is no-explore.
# First asserts that the project session loaded no ah-* or kb-factory-* skill or
# agent (a run that fails this is void, exit 2). Writes the raw streams to --out
# and the summary to <repo>/tests/harness/reports/<date>-kb-adoption-explore.md
# (no session ids), never into the project.
#
# Exit: 0 Explore used the KB in every run, 1 at least one run did not, 2 setup error.

set -euo pipefail

SERVER="ShopwareDevKnowledgeBase"
PREFIX="mcp__${SERVER}__"
AGENT_TYPE="Explore"

# shellcheck source=../lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/../lib/common.sh"
usage() { usage_from_header "$0"; }

project="$PWD"; runs=3; jobs=3; mode="plan"; model=""; out=""
prompts=()
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --project|--runs|--jobs|--mode|--model|--prompt|--out)
      [ $# -ge 2 ] || die "$1 needs a value"
      case "$1" in
        --project) project="$2" ;;
        --runs) runs="$2" ;;
        --jobs) jobs="$2" ;;
        --mode) mode="$2" ;;
        --model) model="$2" ;;
        --prompt) prompts+=("$2") ;;
        --out) out="$2" ;;
      esac
      shift 2 ;;
    *) usage >&2; die "unknown flag: $1" ;;
  esac
done

command -v jq >/dev/null 2>&1 || die "jq not found"
command -v claude >/dev/null 2>&1 || die "claude CLI not found"
[[ "$runs" =~ ^[1-9][0-9]*$ ]] || die "--runs must be a positive integer"
[[ "$jobs" =~ ^[1-9][0-9]*$ ]] || die "--jobs must be a positive integer"
case "$mode" in plan|default) ;; *) die "--mode must be plan or default" ;; esac
project="$(resolve_project "$project")"
[ -f "$project/.mcp.json" ] && jq -e --arg s "$SERVER" '.mcpServers[$s]' "$project/.mcp.json" >/dev/null 2>&1 \
  || die "no $SERVER entry in $project/.mcp.json: the harness is not wired into this project yet"

# Preflight: every session starts in $project; the KB server must be up there before any prompt runs.
echo "project: $project"
kb_status="$(cd "$project" && claude mcp get "$SERVER" 2>&1 | grep -m1 'Status:' | sed 's/^ *Status: *//')" || true
echo "$SERVER: ${kb_status:-unknown}"
case "$kb_status" in
  *✔*Connected*) ;;
  *) die "$SERVER is not connected in $project (check: cd $project && claude mcp get $SERVER)" ;;
esac
assert_no_sdk_listing_claude "$project"

if [ ${#prompts[@]} -eq 0 ]; then
  prompts=(
    "where and how a customer custom field becomes visible and editable in the Storefront checkout and account pages, and which extension points are involved"
    "which Twig blocks on the product detail page can be overridden to add content under the buy box, and how a theme config field is read in Twig"
    "how Shopware registers and runs scheduled tasks, and how a new Store API route is registered and protected for logged-in customers"
  )
fi

if [ -z "$out" ]; then
  out="$(mktemp -d "${TMPDIR:-/tmp}/kb-adoption-explore.XXXXXX")"
else
  mkdir -p "$out"
fi
echo "raw streams: $out"

wrap() { printf 'Use the %s agent (thoroughness: medium) to find out: %s. Report what it found.' "$AGENT_TYPE" "$1"; }

# One headless session; its stream and stderr land in $out/<id>.jsonl / .err.
launch() {
  local id="$1" prompt="$2" t0=$SECONDS
  local args=(-p "$prompt" --permission-mode "$mode" --output-format stream-json --verbose)
  [ -n "$model" ] && args+=(--model "$model")
  echo "started $id" >&2
  (cd "$project" && claude "${args[@]}" </dev/null >"$out/$id.jsonl" 2>"$out/$id.err") || true
  echo "finished $id ($((SECONDS-t0))s)" >&2
}

# Launch phase: at most $jobs sessions at once; wait for the oldest when full.
pids=()
pi=0
for question in "${prompts[@]}"; do
  pi=$((pi+1))
  for r in $(seq 1 "$runs"); do
    if [ ${#pids[@]} -ge "$jobs" ]; then
      wait "${pids[0]}" || true
      pids=("${pids[@]:1}")
    fi
    launch "p$pi-$r" "$(wrap "$question")" &
    pids+=($!)
  done
done
wait

# Report phase: parse every saved stream in prompt/run order.
slug="$(printf '%s' "$project" | sed 's/[\/.]/-/g')"
tdir="$HOME/.claude/projects/$slug"

calls='select(.type=="assistant") | .message.content[]? | select(.type=="tool_use")'
kbq="$calls | .name | select(startswith(\"$PREFIX\"))"
per_tool() { sed "s/^$PREFIX//" | sort | uniq -c | awk '{printf "%s%sx%s",(n++?",":""),$2,$1}'; }

# Everything below goes to the console and, without session ids, into the report table.
table="$out/summary.txt"; : > "$table"
say() { printf '%s\n' "$*" | tee -a "$table"; }
# shellcheck disable=SC2059
sayf() { printf "$@" | tee -a "$table"; }

used_runs=0; total_runs=0; setup_err=0; void_runs=0
say ""
sayf '%-8s %-4s %-24s %-40s %-12s %-6s\n' PROMPT RUN RESULT "KB CALLS (explore/main)" "KB DENIED" "ALL EXPLORE CALLS"

pi=0
for question in "${prompts[@]}"; do
  pi=$((pi+1)); pid="p$pi"
  for r in $(seq 1 "$runs"); do
    total_runs=$((total_runs+1))
    stream="$out/$pid-$r.jsonl"

    status="$(jq -rs --arg s "$SERVER" '
      [.[] | select(.type=="system" and .subtype=="init") | .mcp_servers[]? | select(.name==$s or (.name|endswith($s)))] | .[0].status // "absent"' "$stream" 2>/dev/null || echo absent)"
    [ -n "$status" ] || status="absent"
    [ "$status" = "absent" ] && setup_err=1

    sid="$(jq -rs '[.[] | .session_id? // empty] | .[0] // ""' "$stream" 2>/dev/null || true)"
    main_f=""; expl_f=()
    if [ -n "$sid" ] && [ -f "$tdir/$sid.jsonl" ]; then
      main_f="$tdir/$sid.jsonl"
      if [ -d "$tdir/$sid/subagents" ]; then
        while IFS= read -r meta; do
          jq -e --arg t "$AGENT_TYPE" '.agentType==$t' "$meta" >/dev/null 2>&1 && expl_f+=("${meta%.meta.json}.jsonl")
        done < <(find "$tdir/$sid/subagents" -name '*.meta.json' | sort)
      fi
    fi

    main_kb=""; expl_kb=""; expl_n=0; expl_total=0; spawned=0
    if [ -n "$main_f" ]; then
      main_kb="$(jq -r "$kbq" "$main_f" 2>/dev/null | per_tool)"
      spawned="$(jq -r --arg t "$AGENT_TYPE" "$calls | select((.name==\"Agent\" or .name==\"Task\") and .input.subagent_type==\$t) | .name" "$main_f" 2>/dev/null | wc -l | tr -d ' ')"
    fi
    if [ ${#expl_f[@]} -gt 0 ]; then
      expl_kb="$(jq -r "$kbq" "${expl_f[@]}" 2>/dev/null | per_tool)"
      expl_n="$(jq -r "$kbq" "${expl_f[@]}" 2>/dev/null | wc -l | tr -d ' ')"
      expl_total="$(jq -r "$calls | .name" "${expl_f[@]}" 2>/dev/null | wc -l | tr -d ' ')"
    fi

    denied="$(jq -rs --arg p "$PREFIX" '[.[] | select(.type=="result") | .permission_denials[]? | .tool_name | select(startswith($p)) | sub($p;"")] | group_by(.) | map("\(.[0])x\(length)") | join(",")' "$stream" 2>/dev/null || true)"
    cost="$(jq -rs '[.[] | select(.type=="result")] | .[0] | "\(.total_cost_usd // "n/a") USD, \((.duration_ms // 0)/1000|floor)s"' "$stream" 2>/dev/null || echo n/a)"

    void="$(init_sdk_names "$stream")"
    if [ -n "$void" ]; then res="VOID(T-12)"; void_runs=$((void_runs+1))
    elif [ "$status" = "absent" ]; then res="NOT-CONFIGURED"
    elif [ "$status" != "connected" ]; then res="NOT-CONNECTED($status)"
    elif [ -z "$main_f" ]; then res="stream-fallback"
    elif [ ${#expl_f[@]} -eq 0 ]; then res="no-explore"
    elif [ "$expl_n" -gt 0 ]; then res="explore-used"
    else res="explore-unused"; fi
    [ "$res" = "explore-used" ] && used_runs=$((used_runs+1))

    sayf '%-8s %-4s %-24s %-40s %-12s %-6s\n' "$pid" "$r" "$res" \
      "${expl_n} (explore ${expl_kb:--} / main ${main_kb:--})" "${denied:--}" "$expl_total"
    [ -n "$denied" ] && say "         attempted but denied: $denied"
    [ -n "$void" ] && say "         void: the session loaded SDK root tooling: $void"
    say "         explore spawned: $spawned (transcripts: ${#expl_f[@]}); $cost"
    cwd="$(jq -rs '[.[] | select(.type=="system" and .subtype=="init") | .cwd] | .[0] // ""' "$stream" 2>/dev/null || true)"
    [ -n "$cwd" ] && [ "$cwd" != "$project" ] && say "         WARNING: session ran in a different folder than the project"
  done
done

say ""
say "$AGENT_TYPE used the KB in $used_runs/$total_runs runs"
[ "$void_runs" -eq 0 ] || { echo "void: $void_runs run(s) loaded SDK root tooling (T-12); no report written" >&2; exit 2; }
[ "$setup_err" -eq 1 ] && { echo "setup error: $SERVER missing from init in at least one run (see $out/*.err)" >&2; exit 2; }
report_finish kb-adoption-explore "KB adoption: Explore sub-agent" "$project" \
  "Claude Code $(claude --version 2>/dev/null | head -1), model ${model:-default}, permission mode $mode, $runs run(s) per prompt" \
  "$AGENT_TYPE used the KB in $used_runs/$total_runs runs" "$table"
[ "$used_runs" -eq "$total_runs" ] && exit 0
exit 1
