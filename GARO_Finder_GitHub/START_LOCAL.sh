#!/bin/sh
cd "$(dirname "$0")" || exit 1
PY=python3; command -v python3 >/dev/null 2>&1 || PY=python
PORT=8501
while (echo >/dev/tcp/127.0.0.1/$PORT) >/dev/null 2>&1 && [ $PORT -lt 8520 ]; do PORT=$((PORT+1)); done
URL="http://127.0.0.1:$PORT/paxcargo.html"
echo "GARO Finder - servidor local"
echo "  Pax/Carga: $URL"
echo "  Charter:   http://127.0.0.1:$PORT/index.html"
echo "(Ctrl+C para detener)"
( sleep 1; (xdg-open "$URL" || open "$URL") >/dev/null 2>&1 ) &
exec $PY -m http.server $PORT --bind 127.0.0.1
