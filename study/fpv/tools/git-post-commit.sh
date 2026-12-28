#!/bin/sh
# openlock git post-commit hook: the door loop's turn record.
#
# Install (once per clone):
#   cp study/fpv/tools/git-post-commit.sh .git/hooks/post-commit
#
# After every door commit this hook makes the one turn-record call by itself. The agent's own
# name comes from the commit author. turn_record.ps1 takes one desktop capture, the cursor point
# and the agent's name, writes the stream record and the reader page, and refuses loudly when the
# capture hash does not check. This hook passes that refusal to stderr and exits non-zero.
root=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
author=$(git log -1 --format=%an 2>/dev/null)
if [ -z "$author" ]; then
    echo "TURN RECORD REFUSED: no commit author to name the agent" >&2
    exit 1
fi
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$root/study/fpv/tools/turn_record.ps1" -Session "$author" >/dev/null
code=$?
if [ "$code" -ne 0 ]; then
    echo "TURN RECORD REFUSED: turn_record.ps1 exited $code for commit $(git rev-parse --short HEAD)" >&2
    exit 1
fi
exit 0
