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


# The execution index and its cards must describe exactly the same work.
catalog = root / "v4"
index = (catalog / "README.md").read_text(encoding="utf-8")
cards = {}
titles = set()
graph = {}
for path in sorted(catalog.glob("*.md")):
    if path.name == "README.md":
        continue
    require(f"]({path.name})" in index, f"Unlinked module {path.name}")
    for block in path.read_text(encoding="utf-8").split("\n## ")[1:]:
        key, _, content = block.partition("\n")
        require(re.fullmatch(r"[A-Z]{2}\d{2,}", key) and key.startswith(path.stem)
                and key not in cards, f"Bad execution ID {key}")
        head = re.fullmatch(
            r"\*\*(.+?)\*\* · \[(M\d-\d\d)\]\(\.\./V4.md#([a-z0-9-]+)\) · "
            r"(P[012]) · (M1|Alfa|Beta|Rozwój|Cloud|Później)",
            content.strip().splitlines()[0])
        require(head, f"Invalid metadata for {key}")
        title, package, anchor, priority, stage = head.groups()
        require(package in parents and anchor == package.lower(), f"Bad package {key}")
        require(title not in titles, f"Duplicate title {title}")
        titles.add(title)
        fields = re.findall(r"^- \*\*(.+?)\*\* — (.+)$", content, re.M)
        require([name for name, value in fields] ==
                ["Wymaga", "Zakres", "Odbiór", "Próba negatywna", "Dowód"]
                and all(value.strip() for name, value in fields), f"Invalid fields {key}")
        deps = []
        if fields[0][1] != "warunków pakietu":
            for item in fields[0][1].split(", "):
                dep = item.split("]")[0][1:]
                require(item == f"[{dep}]({dep[:2]}.md#{dep.lower()})"
                        and dep not in deps, f"Bad dependency link {key}")
                deps.append(dep)
        graph[key] = deps
        cards[key] = (title, package, priority, stage, ", ".join(deps) or "—")

visited = set()


def visit(key, chain):
    require(key in cards, f"Unknown dependency {key} via {chain}")
    require(key not in chain, f"Cycle {chain} -> {key}")
    if key in visited:
        return
    for dep in graph[key]:
        visit(dep, chain + [key])
    visited.add(key)


for key in cards:
    visit(key, [])
listed = {}
for line in index.split("## Indeks kart\n")[-1].splitlines():
    if not line.startswith("| ["):
        continue
    link, *values = [col.strip() for col in line.strip("|").split("|")]
    key = link.split("]")[0][1:]
    require(link == f"[{key}]({key[:2]}.md#{key.lower()})" and key not in listed,
            f"Bad index link {link}")
    listed[key] = tuple(values)
require(cards and listed == cards, "Index differs from execution cards")
for prefix, count in re.findall(r"^\| \[([A-Z]{2}) · .*?\| (\d+) \|", index, re.M):
    require(sum(k.startswith(prefix) for k in cards) == int(count), f"Wrong count {prefix}")
for module, anchor in re.findall(r"\]\(([A-Z]{2})\.md#([a-z0-9]+)\)", index):
    require(anchor.upper() in cards and anchor.startswith(module.lower()), anchor)
require(f"{len(cards)} dodatkowych kart" in doc and
        f"{len(cards)+len(seen)} identyfikatorów" in doc, "Refresh V4 totals")
print(len(cards), "execution cards,", sum(map(len, graph.values())),
      "direct dependencies,", len(cards) + len(seen), "total identifiers")
