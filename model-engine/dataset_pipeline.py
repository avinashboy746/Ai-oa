"""
OA AI V1 — Incremental JSONL Dataset Validator, Cleaner & Deduplicator
Built for 150,000 initial examples and 200,000+ monthly dataset additions.

Usage:
  python dataset_pipeline.py --inputs data/batch1.jsonl data/batch2.jsonl \
      --output data/oa_v1_clean.jsonl --report data/report.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any, Optional

DOMAIN_KEYWORDS: dict[str, list[str]] = {
    "hindi": [],  # Detected via Devanagari Unicode range + Hinglish markers
    "minecraft": ["minecraft", "spigot", "paper", "fabric", "redstone", "plugin", "bukkit", "tps", "command block"],
    "discord_js": ["discord.js", "discord bot", "slash command", "interactioncreate", "embedbuilder", "guild", "webhook"],
    "vps_linux": ["vps", "ubuntu", "debian", "nginx", "systemd", "ssh", "docker", "firewall", "ufw", "linux", "pm2"],
    "dns_domains": ["dns", "cname", "nameserver", "cloudflare", "domain", "a record", "txt record", "ssl", "tls"],
    "html_css_js": ["<html", "css", "flexbox", "javascript", "dom", "fetch(", "tailwind", "button", "responsive"],
    "python": ["python", "def ", "pip ", "fastapi", "flask", "django", "pandas", "pytest"],
    "nodejs": ["node.js", "nodejs", "express", "npm ", "package.json", "typescript", "async/await"],
    "troubleshooting": ["error", "exception", "crash", "fix", "debug", "traceback", "timeout", "502", "404", "403"],
    "funny": ["joke", "funny", "meme", "laugh", "roast", "comedy", "hasna", "mazaak"],
}

HINGLISH_MARKERS = re.compile(
    r"\b(kya|kaise|bhai|nahi|hai|mein|aap|karo|batao|samjhao|mera|tera|aur|kyun|yaar)\b",
    re.IGNORECASE,
)


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def classify_domain(text: str) -> str:
    if re.search(r"[\u0900-\u097F]", text) or HINGLISH_MARKERS.search(text):
        return "hindi"
    lower = text.lower()
    for domain, keywords in DOMAIN_KEYWORDS.items():
        if domain == "hindi":
            continue
        if any(kw in lower for kw in keywords):
            return domain
    return "general_english"


def to_chat_messages(raw: dict[str, Any]) -> Optional[list[dict[str, str]]]:
    if isinstance(raw.get("messages"), list) and len(raw["messages"]) >= 2:
        msgs: list[dict[str, str]] = []
        for item in raw["messages"]:
            if not isinstance(item, dict):
                return None
            role = str(item.get("role", "")).strip().lower()
            content = str(item.get("content", "")).strip()
            if role not in ("system", "user", "assistant") or not content:
                return None
            msgs.append({"role": role, "content": content})
        if not any(m["role"] == "user" for m in msgs) or not any(
            m["role"] == "assistant" for m in msgs
        ):
            return None
        return msgs

    instruction = str(raw.get("instruction") or raw.get("prompt") or "").strip()
    extra_input = str(raw.get("input") or "").strip()
    output = str(raw.get("output") or raw.get("completion") or raw.get("response") or "").strip()
    if instruction and output:
        user_content = f"{instruction}\n\n{extra_input}".strip() if extra_input else instruction
        return [
            {"role": "user", "content": user_content},
            {"role": "assistant", "content": output},
        ]
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Clean & deduplicate OA AI JSONL datasets.")
    parser.add_argument("--inputs", nargs="+", required=True, help="Input JSONL file paths")
    parser.add_argument("--output", required=True, help="Output merged ChatML JSONL path")
    parser.add_argument("--report", default="", help="Optional JSON report output path")
    parser.add_argument("--existing", default="", help="Optional existing master JSONL for incremental dedup")
    parser.add_argument("--min-chars", type=int, default=8, help="Minimum total assistant chars")
    args = parser.parse_args()

    seen_hashes: set[str] = set()
    total_rows = 0
    valid_rows = 0
    duplicate_rows = 0
    rejected_rows = 0
    domain_counts: Counter[str] = Counter()

    def hash_messages(msgs: list[dict[str, str]]) -> str:
        canonical = "||".join(f"{m['role']}:{normalize_text(m['content'])}" for m in msgs)
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    if args.existing and Path(args.existing).is_file():
        with Path(args.existing).open("r", encoding="utf-8") as ef:
            for line in ef:
                line = line.strip()
                if not line:
                    continue
                try:
                    msgs = to_chat_messages(json.loads(line))
                    if msgs:
                        seen_hashes.add(hash_messages(msgs))
                except json.JSONDecodeError:
                    continue

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    with out_path.open("w", encoding="utf-8") as out_f:
        for input_file in args.inputs:
            p = Path(input_file)
            if not p.is_file():
                print(f"[warn] Skipping missing file: {input_file}")
                continue
            with p.open("r", encoding="utf-8") as in_f:
                for line in in_f:
                    line = line.strip()
                    if not line:
                        continue
                    total_rows += 1
                    try:
                        raw = json.loads(line)
                    except json.JSONDecodeError:
                        rejected_rows += 1
                        continue
                    if not isinstance(raw, dict):
                        rejected_rows += 1
                        continue
                    msgs = to_chat_messages(raw)
                    if not msgs:
                        rejected_rows += 1
                        continue
                    assistant_len = sum(len(m["content"]) for m in msgs if m["role"] == "assistant")
                    if assistant_len < args.min_chars:
                        rejected_rows += 1
                        continue

                    digest = hash_messages(msgs)
                    if digest in seen_hashes:
                        duplicate_rows += 1
                        continue
                    seen_hashes.add(digest)

                    combined = " ".join(m["content"] for m in msgs)
                    domain = str(raw.get("domain") or "").strip() or classify_domain(combined)
                    domain_counts[domain] += 1
                    out_f.write(json.dumps({"messages": msgs, "domain": domain}, ensure_ascii=False) + "\n")
                    valid_rows += 1

    report = {
        "total_rows": total_rows,
        "valid_unique_rows": valid_rows,
        "duplicate_rows_removed": duplicate_rows,
        "rejected_rows": rejected_rows,
        "domain_counts": dict(domain_counts),
        "output_file": str(out_path),
    }

    print(json.dumps(report, indent=2, ensure_ascii=False))
    if args.report:
        Path(args.report).parent.mkdir(parents=True, exist_ok=True)
        Path(args.report).write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    main()
