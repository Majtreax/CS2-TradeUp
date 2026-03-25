"""
CS2 Trade-Up Explorer — Database Generator

Fetches skin, crate, and collection data from the ByMykel/CSGO-API,
filters out souvenir items, and produces a minified database.json
for the static front-end.
"""

import sys
import json
from typing import Any

import requests

# ── API Endpoints ─────────────────────────────────────────────
_API_BASE = "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en"
_SKINS_URL = f"{_API_BASE}/skins.json"
_CRATES_URL = f"{_API_BASE}/crates.json"
_COLLECTIONS_URL = f"{_API_BASE}/collections.json"

# ── Helpers ───────────────────────────────────────────────────
def _fetch_json(url: str) -> list[dict[str, Any]]:
    """Download and return parsed JSON from *url*."""
    try:
        resp = requests.get(url, timeout=15)
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException as exc:
        print(f"Network error fetching {url}: {exc}", file=sys.stderr)
        sys.exit(1)

def _is_souvenir(item: dict[str, Any]) -> bool:
    """Return True if *item* is tagged as Souvenir (by name or type)."""

    return (
        "Souvenir" in (item.get("name") or "")
        or "Souvenir" in (item.get("type") or "")
    )

def _extract_weapon_name(skin: dict[str, Any]) -> str:
    """Derive a weapon name from the skin's weapon field or full name."""
    weapon_data = skin.get("weapon")
    if weapon_data:
        name = weapon_data.get("name")
        if name:
            return name
    full_name = skin.get("name") or ""
    return full_name.split(" | ")[0] if " | " in full_name else "Unknown"

def _extract_item(skin: dict[str, Any], rarity_name: str) -> dict[str, Any]:
    """Build a slim item dict from a detailed *skin* record."""
    category = skin.get("category")
    pattern = skin.get("pattern")

    return {
        "id": skin["id"],
        "full_name": skin.get("name") or "",
        "weapon": _extract_weapon_name(skin),
        "weapon_type": category.get("name", "") if category else "",
        "pattern": pattern.get("name") if pattern else None,
        "min_float": skin.get("min_float"),
        "max_float": skin.get("max_float"),
        "image": skin.get("image"),
    }

# ── Core Pipeline ──────────────────────────────────────────────
def build_skin_database() -> dict[str, dict[str, list[dict[str, Any]]]]:
    """Fetch remote data and return a container → rarity → skins mapping."""
    print("Fetching skins…")
    skins = _fetch_json(_SKINS_URL)

    print("Fetching crates and collections…")
    crates = _fetch_json(_CRATES_URL)
    collections = _fetch_json(_COLLECTIONS_URL)

    skin_index: dict[str, dict[str, Any]] = {
        s["id"]: s for s in skins if not _is_souvenir(s)
    }

    database: dict[str, dict[str, list[dict[str, Any]]]] = {}

    # Track normal skin sets to deduplicate Cases and Collections
    seen_normal_sets: set[frozenset[str]] = set()

    # Process crates first to keep the version of the container that includes the Rare Special Items (Knives/Gloves)
    for container in crates + collections:
        if _is_souvenir(container):
            continue

        container_name = container.get("name")
        if not container_name:
            continue

        normal_items = container.get("contains", [])
        rare_items = container.get("contains_rare", [])
        
        # Create a signature of the normal items to detect duplicates
        normal_ids = frozenset(item.get("id") for item in normal_items if item.get("id"))
        
        # If this exact set of normal skins is already in the DB, skip it
        if normal_ids and normal_ids in seen_normal_sets:
            continue
            
        if normal_ids:
            seen_normal_sets.add(normal_ids)

        rare_ids = {item.get("id") for item in rare_items if item.get("id")}

        rarities: dict[str, list[dict[str, Any]]] = {}
        seen_ids: set[str] = set()

        for base_item in normal_items + rare_items:
            skin_id = base_item.get("id")
            if not skin_id or skin_id in seen_ids:
                continue

            skin = skin_index.get(skin_id)
            if skin is None:
                continue

            if skin_id in rare_ids:
                rarity_name = "Rare Special Item"
            else:
                rarity_data = skin.get("rarity")
                if not rarity_data:
                    continue
                rarity_name = rarity_data.get("name")
                if not rarity_name:
                    continue

            rarities.setdefault(rarity_name, []).append(
                _extract_item(skin, rarity_name)
            )
            seen_ids.add(skin_id)

        if rarities:
            database[container_name] = rarities

    return database

def save_database(db: dict[str, Any], filename: str = "database.json") -> None:
    """Persist *db* as compact JSON."""
    try:
        with open(filename, "w", encoding="utf-8") as fh:
            json.dump(db, fh, separators=(",", ":"))
        print(f"Saved as {filename}.")
    except OSError as exc:
        print(f"Write failed: {exc}", file=sys.stderr)

# ── Entry Point ──────────────────────────────────────────────
if __name__ == "__main__":
    save_database(build_skin_database())
    