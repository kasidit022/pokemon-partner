"""Build src/data/pokedex.json for species #1-#386 from PokeAPI's CSV data.

Usage:
  git clone --depth 1 --filter=blob:none --sparse https://github.com/PokeAPI/pokeapi
  (cd pokeapi && git sparse-checkout set data/v2/csv)
  python scripts/build_dex.py pokeapi/data/v2/csv
"""
import csv, json, os, sys

CSV = sys.argv[1] if len(sys.argv) > 1 else "pokeapi/data/v2/csv"
MAX = 386
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "data", "pokedex.json")


def rows(name):
    with open(os.path.join(CSV, name + ".csv"), encoding="utf-8") as f:
        return list(csv.DictReader(f))


types = {r["id"]: r["identifier"] for r in rows("types")}
items = {r["id"]: r["identifier"] for r in rows("items")}
species = {int(r["id"]): r for r in rows("pokemon_species") if int(r["id"]) <= MAX}

names = {}
for r in rows("pokemon_species_names"):
    sid = int(r["pokemon_species_id"])
    if sid > MAX:
        continue
    d = names.setdefault(sid, {})
    if r["local_language_id"] == "9":
        d["en"], d["genus"] = r["name"], r["genus"]
    elif r["local_language_id"] == "1":
        d["ja"] = r["name"]

ptypes = {}
for r in rows("pokemon_types"):
    pid = int(r["pokemon_id"])
    if pid <= MAX:
        ptypes.setdefault(pid, []).append((int(r["slot"]), types[r["type_id"]]))

STAT = {"1": "hp", "2": "atk", "3": "def", "4": "spa", "5": "spd", "6": "spe"}
stats = {}
for r in rows("pokemon_stats"):
    pid = int(r["pokemon_id"])
    if pid <= MAX:
        stats.setdefault(pid, {})[STAT[r["stat_id"]]] = int(r["base_stat"])

# One evolution rule per (from -> to): earliest version group wins (Gen 1/2 rules).
evo_rows = {}
for r in rows("pokemon_evolution"):
    to = int(r["evolved_species_id"])
    if to > MAX:
        continue
    vg = int(r["version_group_id"] or 99)
    if to not in evo_rows or vg < evo_rows[to][0]:
        evo_rows[to] = (vg, r)


def rule(r):
    t = r["evolution_trigger_id"]
    out = {}
    if t == "3":
        out["kind"] = "item"
        out["item"] = items[r["trigger_item_id"]]
    elif t == "2":
        out["kind"] = "trade"
        if r["held_item_id"]:
            out["held"] = items[r["held_item_id"]]
    elif r["minimum_happiness"]:
        out["kind"] = "friend"
        if r["time_of_day"]:
            out["time"] = r["time_of_day"]
    elif t == "4":
        # Shedinja appears beside Ninjask
        out["kind"] = "level"
        out["level"] = 20
    elif r["minimum_level"]:
        out["kind"] = "level"
        out["level"] = int(r["minimum_level"])
        if r["relative_physical_stats"]:
            out["phys"] = int(r["relative_physical_stats"])
    else:
        # e.g. level-up while knowing a move (Lickitung/Tangela lines are >251, so rare here)
        out["kind"] = "level"
        out["level"] = 30
    return out


dex = []
for sid in range(1, MAX + 1):
    s = species[sid]
    evos = []
    for to, (_, r) in sorted(evo_rows.items()):
        if species.get(to) and species[to]["evolves_from_species_id"] == str(sid):
            evos.append({"to": to, **rule(r)})
    dex.append({
        "id": sid,
        "en": names[sid]["en"],
        "ja": names[sid].get("ja", ""),
        "genus": names[sid].get("genus", ""),
        "types": [t for _, t in sorted(ptypes[sid])],
        "stats": stats[sid],
        "capture": int(s["capture_rate"]),
        "from": int(s["evolves_from_species_id"]) if s["evolves_from_species_id"] else None,
        "chain": int(s["evolution_chain_id"]),
        "baby": s["is_baby"] == "1",
        "legend": s["is_legendary"] == "1" or s["is_mythical"] == "1",
        "evos": evos,
    })

with open(OUT, "w", encoding="utf-8") as f:
    json.dump(dex, f, ensure_ascii=False, separators=(",", ":"))
print("wrote", len(dex), "species ->", OUT)
