#!/usr/bin/env python3
"""Data loader: Osservatorio fonti e contatori della homepage.

Solo fonti pubbliche via HTTP, nessun GCS. Logica in `_osservatorio.py`.
"""
import json
import sys
from datetime import datetime, timezone

sys.path.insert(0, "src/data")
from _osservatorio import build_observatory, fetch_public
from _registry import ACB_TOPIC_INDEX_URL, fetch_json

json.dump(
    build_observatory(fetch_json(ACB_TOPIC_INDEX_URL), fetch_public, datetime.now(timezone.utc).date()),
    sys.stdout,
    ensure_ascii=False,
)
