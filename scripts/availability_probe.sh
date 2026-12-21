#!/usr/bin/env bash
# PDC project addition: hit a URL every 0.2 s and log the HTTP status of each request.
#   scripts/availability_probe.sh <url> <logfile> [seconds]
# Prints a summary (total, failures, availability %) at the end or on Ctrl-C.
URL=${1:?url}; LOG=${2:?logfile}; DURATION=${3:-0}
: > "$LOG"; START=$(date +%s)
summary() {
  TOTAL=$(wc -l < "$LOG"); FAIL=$(awk '$2 != 200' "$LOG" | wc -l)
  echo "probe $URL: total=$TOTAL failed=$FAIL availability=$(awk -v t="$TOTAL" -v f="$FAIL" 'BEGIN{ if (t>0) printf "%.3f%%", 100*(t-f)/t; else print "n/a" }')" | tee -a "$LOG.summary"
  exit 0
}
trap summary INT TERM
while true; do
  CODE=$(curl -s -o /dev/null -m 2 -w '%{http_code}' "$URL" || true)   # curl already prints 000 on failure
  echo "$(date -u +%T.%3N) $CODE" >> "$LOG"
  [ "$DURATION" -gt 0 ] && [ $(( $(date +%s) - START )) -ge "$DURATION" ] && summary
  sleep 0.2
done
