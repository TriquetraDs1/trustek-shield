#!/usr/bin/env bash
# Last step of workflows whose jobs may fail without stopping each other (continue-on-error): lists how each
# one ended, and fails the run if any failed. JOBS is a JSON list of {name, outcome}.
set -euo pipefail
{
  echo "| Job | Result |"
  echo "| --- | --- |"
  jq -r '.[] | "| \(.name) | \(if .outcome == "failure" then "**failed**" elif .outcome == "success" then "done" else "not run" end) |"' <<<"$JOBS"
} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
failed=$(jq -r '[.[] | select(.outcome == "failure") | .name] | join(", ")' <<<"$JOBS")
if [ -n "$failed" ]; then
  echo "::error::Failed: $failed. Open the step above for the reason."
  exit 1
fi
