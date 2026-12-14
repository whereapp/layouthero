# LayoutPilot

Open-source assistant that helps people create layouts in **Penpot** and **Figma**.

> Status: early idea / scaffolding. Nothing usable yet.

## Goal

- Generate layout proposals (grids, sections, components) from a short description.
- Work as a plugin inside Penpot (open source) and Figma.
- Shared core: one layout engine, thin plugin adapters per design tool.

## Planned structure

```
packages/
  core/            # layout engine (tool-agnostic layout model)
  plugin-penpot/   # Penpot plugin adapter
  plugin-figma/    # Figma plugin adapter
```

## License

MIT, see [LICENSE](LICENSE).
