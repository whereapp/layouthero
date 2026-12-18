"""Validate V4 task definitions without maintaining a parallel progress board."""
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parent
tasks = {t["id"]: t for t in json.loads((root / "backlog.json").read_text())["tasks"]}
doc = (root / "V4.md").read_text()
seen, screens, parents = set(), set(), set()
section = None

def require(ok, message):
    if not ok:
        raise SystemExit(message)

for n, line in enumerate(doc.splitlines(), 1):
    if line == "## Rezerwa":
        section = "X"
    elif line.startswith("### "):
        section = line[4:]
        require(section in tasks and section not in parents, f"Bad section at {n}")
        parents.add(section)
        screens.update(tasks[section]["screenIds"])
        t = tasks[section]
        deps = ", ".join(t["depends"]) or "—"
        routes = ", ".join(map(str, t["screenIds"])) or "przekrojowe"
        require(f'**{t["title"]}** · Zależy od {deps} · Ekrany {routes} ·' in doc
                and t["acceptance"] in doc, f"Refresh {section} from backlog.json")
    elif section and line.startswith("| ") and not line.startswith("| ID "):
        fields = [x.strip() for x in line.strip("|").split("|")]
        require(len(fields) == 3 and all(fields), f"Incomplete task at {n}")
        key, action, test = fields
        require(re.fullmatch(re.escape(section) + r"\.\d{2,}", key)
                and key not in seen, f"Bad ID at {n}")
        if section == "X":
            require(action.split()[0] in tasks, f"Unknown prerequisite at {n}")
        seen.add(key)

require(all(any(k.startswith(p + ".") for k in seen) for p in parents), "Empty section")
require(set(range(1, 66)) <= screens, "Missing V3.1 screen references")
require({k for k in tasks if int(k[1]) >= 2 or k == "M1-12"} <= parents, "Missing package")
for link in re.findall(r"\]\(#([^)]+)\)", doc):
    require(link.upper() in parents or link == "rezerwa", f"Unknown anchor {link}")
print(len(seen), "tasks including", sum(k.startswith("X.") for k in seen),
      "options,", len(parents), "packages,", len(screens), "screen references")
