#!/usr/bin/env bash
# The phone app's code on this computer, against an agent of its own.   tests/phone.sh AGENT JAVA_HOME JSON.jar
set -euo pipefail
root=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd); agent=$(readlink -f "$1"); java=$2/bin; json=$(readlink -f "$3"); d=$(mktemp -d)
trap 'kill $p 2>/dev/null; rm -rf "$d"' EXIT
HOME=$d XDG_DATA_HOME=$d KOROCHAT_LOCAL_PORT=47422 KOROCHAT_PHONE_PORT=47421 "$agent" & p=$!
"$java/javac" -cp "$json" -d "$d/c" "$root"/android/app/src/main/java/io/github/jose00735/korochat/Link.java "$root/tests/PhoneTest.java"
for _ in $(seq 50); do [ -s "$d/korochat/lock.json" ] && break; sleep .1; done
"$java/java" -cp "$json:$d/c" io.github.jose00735.korochat.PhoneTest "$d/korochat/lock.json" 47422
