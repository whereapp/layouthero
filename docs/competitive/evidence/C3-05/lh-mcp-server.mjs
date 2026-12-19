import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
// \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __esmMin = (fn, res, err) => () => {
	if (err) throw err[0];
	try {
		return fn && (res = fn(fn = 0)), res;
	} catch (e) {
		throw err = [e], e;
	}
};
var __exportAll = (all, flags) => {
	let target = Object.setPrototypeOf({}, null);
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!(flags & 1)) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return flags & 2 ? target : Object.preventExtensions(target);
};
// packages/core/src/tokens.ts
function expectedKindForBindingProperty(property) {
	switch (property) {
		case "fill": return "color";
		case "typography": return "typography";
		case "gap":
		case "padding": return "spacing";
		case "radius": return "radius";
	}
}
function effectiveArtworkTheme(document) {
	return document.manifest.artwork_theme ?? "light";
}
function parseHexColor(raw) {
	const trimmed = raw.trim();
	if (!trimmed.startsWith("#")) return {
		ok: false,
		error: `color string '${trimmed}' must start with '#'`
	};
	const hex = trimmed.slice(1);
	if (!/^([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(hex)) return {
		ok: false,
		error: `hex color '${trimmed}' must have 6 or 8 hex digits`
	};
	return {
		ok: true,
		value: {
			r: Number.parseInt(hex.slice(0, 2), 16),
			g: Number.parseInt(hex.slice(2, 4), 16),
			b: Number.parseInt(hex.slice(4, 6), 16),
			a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) : 255
		}
	};
}
function isPlainObject$2(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function parseColorValue(value) {
	if (typeof value === "string") return parseHexColor(value);
	if (!isPlainObject$2(value)) return {
		ok: false,
		error: "color value must be an {r, g, b, a} object or #RRGGBB hex string"
	};
	for (const key of Object.keys(value)) if (key !== "r" && key !== "g" && key !== "b" && key !== "a") return {
		ok: false,
		error: `unexpected color channel '${key}'`
	};
	const out = {};
	for (const ch of [
		"r",
		"g",
		"b",
		"a"
	]) {
		const raw = value[ch];
		if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 255) return {
			ok: false,
			error: `color channel '${ch}' must be an integer 0..=255`
		};
		out[ch] = raw;
	}
	return {
		ok: true,
		value: out
	};
}
function parseTypographyValue(value) {
	if (!isPlainObject$2(value)) return {
		ok: false,
		error: "typography value must be an object"
	};
	for (const key of Object.keys(value)) if (key !== "font_family" && key !== "font_size" && key !== "line_height" && key !== "font_weight" && key !== "letter_spacing") return {
		ok: false,
		error: `unexpected typography field '${key}'`
	};
	if (typeof value.font_family !== "string" || value.font_family.trim().length === 0) return {
		ok: false,
		error: "typography.font_family must be a non-empty string"
	};
	if (typeof value.font_size !== "number" || !Number.isFinite(value.font_size) || value.font_size <= 0 || value.font_size > 1e9) return {
		ok: false,
		error: "typography.font_size must be finite and greater than zero"
	};
	if (typeof value.line_height !== "number" || !Number.isFinite(value.line_height) || value.line_height <= 0 || value.line_height > 1e9) return {
		ok: false,
		error: "typography.line_height must be finite and greater than zero"
	};
	if (typeof value.font_weight !== "number" || !Number.isInteger(value.font_weight) || value.font_weight < 1 || value.font_weight > 1e3) return {
		ok: false,
		error: "typography.font_weight must be an integer in 1..=1000"
	};
	let letterSpacing;
	if (value.letter_spacing !== void 0 && value.letter_spacing !== null) {
		if (typeof value.letter_spacing !== "number" || !Number.isFinite(value.letter_spacing) || Math.abs(value.letter_spacing) > 1e9) return {
			ok: false,
			error: "typography.letter_spacing must be finite"
		};
		letterSpacing = value.letter_spacing;
	}
	return {
		ok: true,
		value: {
			font_family: value.font_family,
			font_size: value.font_size,
			line_height: value.line_height,
			font_weight: value.font_weight,
			...letterSpacing !== void 0 ? { letter_spacing: letterSpacing } : {}
		}
	};
}
function parseNonNegativeScalar(value, label) {
	if (typeof value !== "number" || !Number.isFinite(value)) return {
		ok: false,
		error: `${label} must be a finite number`
	};
	if (value < 0) return {
		ok: false,
		error: `${label} cannot be negative`
	};
	if (value > 1e9) return {
		ok: false,
		error: `${label} exceeds coordinate bound`
	};
	return {
		ok: true,
		value
	};
}
function parseTypedTokenValue(kind, value) {
	switch (kind) {
		case "color": {
			const parsed = parseColorValue(value);
			return parsed.ok ? {
				ok: true,
				value: {
					kind: "color",
					value: parsed.value
				}
			} : parsed;
		}
		case "typography": {
			const parsed = parseTypographyValue(value);
			return parsed.ok ? {
				ok: true,
				value: {
					kind: "typography",
					value: parsed.value
				}
			} : parsed;
		}
		case "spacing": {
			const parsed = parseNonNegativeScalar(value, "spacing");
			return parsed.ok ? {
				ok: true,
				value: {
					kind: "spacing",
					value: parsed.value
				}
			} : parsed;
		}
		case "radius": {
			const parsed = parseNonNegativeScalar(value, "radius");
			return parsed.ok ? {
				ok: true,
				value: {
					kind: "radius",
					value: parsed.value
				}
			} : parsed;
		}
	}
}
function parseModeAlias(value) {
	if (!isPlainObject$2(value) || !Object.prototype.hasOwnProperty.call(value, "alias")) return null;
	if (Object.keys(value).length > 1) return {
		ok: false,
		error: "mode alias object may only contain 'alias'"
	};
	if (typeof value.alias !== "string" || !isValidId(value.alias)) return {
		ok: false,
		error: "mode alias must be a valid token id string"
	};
	return {
		ok: true,
		id: { value: value.alias }
	};
}
function isEmptyJsonObjectOrNull(value) {
	if (value === null || value === void 0) return true;
	return isPlainObject$2(value) && Object.keys(value).length === 0;
}
function effectiveModeAlias(token, theme) {
	const modeEntry = token.modes?.[theme];
	if (modeEntry !== void 0 && modeEntry !== null) {
		const parsed = parseModeAlias(modeEntry);
		return parsed && parsed.ok ? parsed.id : null;
	}
	return token.alias;
}
function validateTokensAndBindings(tokens, pages, components) {
	const tokenMap = /* @__PURE__ */ new Map();
	for (const token of tokens) tokenMap.set(token.id.value, token);
	for (const token of tokens) {
		if (token.name.trim().length === 0) return new ValidationError("INVALID_FORMAT", `Token ${token.id.value} name must be non-empty`, { id: token.id.value });
		if (token.alias) {
			if (!isEmptyJsonObjectOrNull(token.value)) {
				const valRes = parseTypedTokenValue(token.kind.kind, token.value);
				if (!valRes.ok) return new ValidationError("INVALID_FORMAT", `Token ${token.id.value}: ${valRes.error}`, { id: token.id.value });
			}
		} else {
			const valRes = parseTypedTokenValue(token.kind.kind, token.value);
			if (!valRes.ok) return new ValidationError("INVALID_FORMAT", `Token ${token.id.value}: ${valRes.error}`, { id: token.id.value });
		}
		if (token.modes) for (const themeName of ["light", "dark"]) {
			const entry = token.modes[themeName];
			if (entry === void 0 || entry === null) continue;
			const aliasParsed = parseModeAlias(entry);
			if (aliasParsed) {
				if (!aliasParsed.ok) return new ValidationError("INVALID_FORMAT", `Token ${token.id.value} modes.${themeName}: ${aliasParsed.error}`, { id: token.id.value });
				const target = tokenMap.get(aliasParsed.id.value);
				if (!target) return new ValidationError("UNKNOWN_ALIAS", `Unknown token alias ${aliasParsed.id.value}`, { id: aliasParsed.id.value });
				if (target.kind.kind !== token.kind.kind) return new ValidationError("ALIAS_TYPE_MISMATCH", `Token alias ${token.id.value} (${token.kind.kind}) mismatches ${target.id.value} (${target.kind.kind})`, {
					id: token.id.value,
					targetId: target.id.value
				});
			} else {
				const valRes = parseTypedTokenValue(token.kind.kind, entry);
				if (!valRes.ok) return new ValidationError("INVALID_FORMAT", `Token ${token.id.value} modes.${themeName}: ${valRes.error}`, { id: token.id.value });
			}
		}
	}
	for (const token of tokens) {
		const path = /* @__PURE__ */ new Set();
		let current = token;
		while (current?.alias) {
			if (!path.add(current.id.value)) return new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${current.id.value}`, { id: current.id.value });
			const next = tokenMap.get(current.alias.value);
			if (!next) return new ValidationError("UNKNOWN_ALIAS", `Unknown token alias ${current.alias.value}`, { id: current.alias.value });
			if (next.kind.kind !== current.kind.kind) return new ValidationError("ALIAS_TYPE_MISMATCH", `Token alias ${current.id.value} (${current.kind.kind}) mismatches ${next.id.value} (${next.kind.kind})`, {
				id: current.id.value,
				targetId: next.id.value
			});
			if (path.has(next.id.value)) return new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${next.id.value}`, { id: next.id.value });
			current = next;
		}
		for (const theme of ["light", "dark"]) {
			const themePath = /* @__PURE__ */ new Set();
			let cur = token;
			while (cur) {
				const nextAlias = effectiveModeAlias(cur, theme);
				if (!nextAlias) break;
				if (!themePath.add(cur.id.value)) return new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${cur.id.value}`, { id: cur.id.value });
				const next = tokenMap.get(nextAlias.value);
				if (!next) return new ValidationError("UNKNOWN_ALIAS", `Unknown token alias ${nextAlias.value}`, { id: nextAlias.value });
				if (next.kind.kind !== cur.kind.kind) return new ValidationError("ALIAS_TYPE_MISMATCH", `Token alias ${cur.id.value} (${cur.kind.kind}) mismatches ${next.id.value} (${next.kind.kind})`, {
					id: cur.id.value,
					targetId: next.id.value
				});
				if (themePath.has(next.id.value)) return new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${next.id.value}`, { id: next.id.value });
				cur = next;
			}
		}
	}
	const checkBindings = (nodes) => {
		for (const node of nodes) {
			const bindings = node.token_bindings;
			if (!bindings) continue;
			for (const prop of [
				"fill",
				"typography",
				"gap",
				"padding",
				"radius"
			]) {
				const tid = bindings[prop];
				if (!tid) continue;
				if (!isValidId(tid.value)) return new ValidationError("INVALID_ID", `Invalid token binding id ${tid.value}`, { id: tid.value });
				const tok = tokenMap.get(tid.value);
				if (!tok) return new ValidationError("DANGLING_REFERENCE", `Dangling token binding ${tid.value}`, {
					id: tid.value,
					nodeId: node.id.value
				});
				const expected = expectedKindForBindingProperty(prop);
				if (tok.kind.kind !== expected) return new ValidationError("ALIAS_TYPE_MISMATCH", `Token binding ${prop} on ${node.id.value} requires ${expected} token, got ${tok.kind.kind}`, {
					id: tid.value,
					nodeId: node.id.value
				});
			}
		}
		return null;
	};
	for (const page of pages) {
		const err = checkBindings(page.nodes);
		if (err) return err;
	}
	for (const comp of components) {
		const err = checkBindings(comp.nodes);
		if (err) return err;
	}
	return null;
}
function resolveToken(tokens, tokenId, theme) {
	const map = /* @__PURE__ */ new Map();
	for (const token of tokens) map.set(token.id.value, token);
	const start = map.get(tokenId.value);
	if (!start) return {
		ok: false,
		error: new ValidationError("DANGLING_REFERENCE", `Unknown token ${tokenId.value}`, { id: tokenId.value })
	};
	const otherTheme = theme === "light" ? "dark" : "light";
	const visited = /* @__PURE__ */ new Set();
	const trail = [start.id];
	let current = start;
	let missingThemeValue = false;
	let usedFallback = false;
	while (true) {
		if (visited.has(current.id.value)) return {
			ok: false,
			error: new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${current.id.value}`, { id: current.id.value })
		};
		visited.add(current.id.value);
		const modes = current.modes;
		if (modes) {
			const entry = modes[theme];
			if (entry !== void 0 && entry !== null) {
				const aliasParsed = parseModeAlias(entry);
				if (aliasParsed) {
					if (!aliasParsed.ok) return {
						ok: false,
						error: new ValidationError("INVALID_FORMAT", aliasParsed.error)
					};
					const next = map.get(aliasParsed.id.value);
					if (!next) return {
						ok: false,
						error: new ValidationError("UNKNOWN_ALIAS", `Unknown token alias ${aliasParsed.id.value}`)
					};
					if (next.kind.kind !== current.kind.kind) return {
						ok: false,
						error: new ValidationError("ALIAS_TYPE_MISMATCH", `Token alias type mismatch involving ${current.id.value}`)
					};
					if (visited.has(next.id.value)) return {
						ok: false,
						error: new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${next.id.value}`)
					};
					trail.push(next.id);
					current = next;
					continue;
				}
				const parsed = parseTypedTokenValue(current.kind.kind, entry);
				if (!parsed.ok) return {
					ok: false,
					error: new ValidationError("INVALID_FORMAT", `Token ${current.id.value}: ${parsed.error}`)
				};
				return {
					ok: true,
					value: {
						id: start.id,
						kind: start.kind.kind,
						theme,
						typed: parsed.value,
						alias_trail: trail,
						missing_theme_value: missingThemeValue,
						used_fallback: usedFallback
					}
				};
			}
			if (modes[otherTheme] !== void 0 && modes[otherTheme] !== null) missingThemeValue = true;
		}
		if (current.alias) {
			const next = map.get(current.alias.value);
			if (!next) return {
				ok: false,
				error: new ValidationError("UNKNOWN_ALIAS", `Unknown token alias ${current.alias.value}`)
			};
			if (next.kind.kind !== current.kind.kind) return {
				ok: false,
				error: new ValidationError("ALIAS_TYPE_MISMATCH", `Token alias type mismatch involving ${current.id.value}`)
			};
			if (visited.has(next.id.value)) return {
				ok: false,
				error: new ValidationError("ALIAS_CYCLE", `Token alias cycle involving ${next.id.value}`)
			};
			trail.push(next.id);
			current = next;
			continue;
		}
		if (current.modes) usedFallback = true;
		const parsed = parseTypedTokenValue(current.kind.kind, current.value);
		if (!parsed.ok) return {
			ok: false,
			error: new ValidationError("INVALID_FORMAT", `Token ${current.id.value}: ${parsed.error}`)
		};
		return {
			ok: true,
			value: {
				id: start.id,
				kind: start.kind.kind,
				theme,
				typed: parsed.value,
				alias_trail: trail,
				missing_theme_value: missingThemeValue,
				used_fallback: usedFallback
			}
		};
	}
}
function linearizeChannel(c) {
	return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
}
function relativeLuminance(r, g, b) {
	return .2126 * linearizeChannel(r) + .7152 * linearizeChannel(g) + .0722 * linearizeChannel(b);
}
function contrastRatio(fg, bg) {
	const alpha = fg.a / 255;
	const r = fg.r * alpha + bg.r * (1 - alpha);
	const g = fg.g * alpha + bg.g * (1 - alpha);
	const b = fg.b * alpha + bg.b * (1 - alpha);
	const l1 = relativeLuminance(r / 255, g / 255, b / 255);
	const l2 = relativeLuminance(bg.r / 255, bg.g / 255, bg.b / 255);
	const lighter = Math.max(l1, l2);
	const darker = Math.min(l1, l2);
	return (lighter + .05) / (darker + .05);
}
function overrideTokenId(node, key) {
	const raw = node.overrides[key];
	if (!isPlainObject$2(raw) || typeof raw.token_id !== "string" || !isValidId(raw.token_id)) return null;
	return { value: raw.token_id };
}
function resolveNodePaint(document, node, theme) {
	const local = node.overrides.paint;
	if (isPlainObject$2(local) && local.kind === "solid") {
		const parsed = parseColorValue({
			r: local.r,
			g: local.g,
			b: local.b,
			a: local.a
		});
		if (parsed.ok) return {
			kind: "solid",
			...parsed.value
		};
	} else if (isPlainObject$2(local) && isPlainObject$2(local.solid)) {
		const parsed = parseColorValue(local.solid);
		if (parsed.ok) return {
			kind: "solid",
			...parsed.value
		};
	} else if (local === "none" || isPlainObject$2(local) && local.kind === "none") return { kind: "none" };
	const tid = overrideTokenId(node, "token_bindings.fill") ?? node.token_bindings?.fill ?? null;
	if (tid) {
		const res = resolveToken(document.tokens, tid, theme);
		if (res.ok && res.value.typed.kind === "color") return {
			kind: "solid",
			...res.value.typed.value
		};
	}
	return node.paint;
}
function resolveNodeTypography(document, node, theme) {
	const local = node.overrides.typography;
	if (local !== void 0) {
		const parsed = parseTypographyValue(local);
		if (parsed.ok) return parsed.value;
	}
	const tid = overrideTokenId(node, "token_bindings.typography") ?? node.token_bindings?.typography ?? null;
	if (tid) {
		const res = resolveToken(document.tokens, tid, theme);
		if (res.ok && res.value.typed.kind === "typography") return res.value.typed.value;
	}
	return null;
}
function resolveNodeLayout(document, node, theme) {
	if (node.layout.kind === "none") return node.layout;
	const gapTid = overrideTokenId(node, "token_bindings.gap") ?? node.token_bindings?.gap ?? null;
	const padTid = overrideTokenId(node, "token_bindings.padding") ?? node.token_bindings?.padding ?? null;
	let gap = node.layout.gap;
	if (gapTid) {
		const res = resolveToken(document.tokens, gapTid, theme);
		if (res.ok && res.value.typed.kind === "spacing") gap = res.value.typed.value;
	}
	let padding = { ...node.layout.padding };
	if (padTid) {
		const res = resolveToken(document.tokens, padTid, theme);
		if (res.ok && res.value.typed.kind === "spacing") {
			const p = res.value.typed.value;
			padding = {
				top: p,
				right: p,
				bottom: p,
				left: p
			};
		}
	}
	if (node.layout.kind === "wrap") return {
		kind: "wrap",
		gap,
		row_gap: node.layout.row_gap,
		padding,
		align: node.layout.align
	};
	if (node.layout.kind === "grid") return {
		kind: "grid",
		columns: node.layout.columns,
		gap,
		row_gap: node.layout.row_gap,
		padding,
		align: node.layout.align
	};
	return {
		kind: node.layout.kind,
		gap,
		padding,
		align: node.layout.align
	};
}
function resolveNodeRadius(document, node, theme) {
	const local = node.overrides.radius;
	if (local !== void 0) {
		const parsed = parseNonNegativeScalar(local, "radius");
		if (parsed.ok) return parsed.value;
	}
	const tid = overrideTokenId(node, "token_bindings.radius") ?? node.token_bindings?.radius ?? null;
	if (tid) {
		const res = resolveToken(document.tokens, tid, theme);
		if (res.ok && res.value.typed.kind === "radius") return res.value.typed.value;
	}
	return null;
}
var init_tokens = __esmMin((() => {
	init_src$7();
}));
// packages/core/src/components.ts
function isPlainObject$1(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function deepClone$1(value) {
	return JSON.parse(JSON.stringify(value));
}
function parsePropertyPath(component, rawKey) {
	const key = rawKey.trim();
	if (key.length === 0) return {
		ok: false,
		error: "property key must be non-empty"
	};
	if (ROOT_PROPERTY_NAMES.has(key)) return {
		ok: true,
		targetNodeId: { value: component.root_node_id.value },
		propName: key
	};
	const dotIdx = key.indexOf(".");
	if (dotIdx <= 0) return {
		ok: false,
		error: `unsupported property key '${key}'`
	};
	const prefix = key.slice(0, dotIdx);
	const rest = key.slice(dotIdx + 1);
	if (!ROOT_PROPERTY_NAMES.has(rest)) return {
		ok: false,
		error: `unsupported property suffix '${rest}' in '${key}'`
	};
	const target = component.nodes.find((n) => n.id.value === prefix);
	if (!target) return {
		ok: false,
		error: `property key '${key}' references unknown template node '${prefix}' in component ${component.id.value}`
	};
	return {
		ok: true,
		targetNodeId: { value: target.id.value },
		propName: rest
	};
}
function parsePaintValue(value) {
	if (value === "none") return {
		ok: true,
		value: { kind: "none" }
	};
	if (!isPlainObject$1(value)) return {
		ok: false,
		error: "paint must be \"none\", {solid: {r,g,b,a}}, or {kind: \"solid\"|\"none\"}"
	};
	if (value.kind === "none") return {
		ok: true,
		value: { kind: "none" }
	};
	if (value.kind === "solid") {
		const color = parseColorValue({
			r: value.r,
			g: value.g,
			b: value.b,
			a: value.a
		});
		if (!color.ok) return color;
		return {
			ok: true,
			value: {
				kind: "solid",
				r: color.value.r,
				g: color.value.g,
				b: color.value.b,
				a: color.value.a
			}
		};
	}
	if (isPlainObject$1(value.solid)) {
		const color = parseColorValue(value.solid);
		if (!color.ok) return color;
		return {
			ok: true,
			value: {
				kind: "solid",
				r: color.value.r,
				g: color.value.g,
				b: color.value.b,
				a: color.value.a
			}
		};
	}
	return {
		ok: false,
		error: "unsupported paint value"
	};
}
function parseAlignment(raw) {
	if (raw === "start" || raw === "center" || raw === "end" || raw === "justify") return raw;
	return null;
}
function parsePaddingValue(value) {
	if (!isPlainObject$1(value)) return {
		ok: false,
		error: "padding must be an object"
	};
	const top = parseNonNegativeScalar(value.top, "padding.top");
	if (!top.ok) return top;
	const right = parseNonNegativeScalar(value.right, "padding.right");
	if (!right.ok) return right;
	const bottom = parseNonNegativeScalar(value.bottom, "padding.bottom");
	if (!bottom.ok) return bottom;
	const left = parseNonNegativeScalar(value.left, "padding.left");
	if (!left.ok) return left;
	return {
		ok: true,
		value: {
			top: top.value,
			right: right.value,
			bottom: bottom.value,
			left: left.value
		}
	};
}
function parseColumnsValue(value) {
	if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value) || value < 0) return {
		ok: false,
		error: "layout.columns must be an integer"
	};
	if (value < 1 || value > 12) return {
		ok: false,
		error: `layout.columns must be 1..=12`
	};
	return {
		ok: true,
		value
	};
}
function layoutFromKind(kind, body) {
	if (kind === "none") return {
		ok: true,
		value: { kind: "none" }
	};
	if (kind === "row" || kind === "column" || kind === "wrap" || kind === "grid") {
		const gap = parseNonNegativeScalar(body.gap, "layout.gap");
		if (!gap.ok) return gap;
		const padding = parsePaddingValue(body.padding);
		if (!padding.ok) return padding;
		const align = parseAlignment(body.align);
		if (!align) return {
			ok: false,
			error: `invalid layout alignment '${String(body.align)}'`
		};
		if (kind === "wrap") {
			const rowGap = parseNonNegativeScalar(body.row_gap, "layout.row_gap");
			if (!rowGap.ok) return rowGap;
			return {
				ok: true,
				value: {
					kind: "wrap",
					gap: gap.value,
					row_gap: rowGap.value,
					padding: padding.value,
					align
				}
			};
		}
		if (kind === "grid") {
			const columns = parseColumnsValue(body.columns);
			if (!columns.ok) return columns;
			const rowGap = parseNonNegativeScalar(body.row_gap, "layout.row_gap");
			if (!rowGap.ok) return rowGap;
			return {
				ok: true,
				value: {
					kind: "grid",
					columns: columns.value,
					gap: gap.value,
					row_gap: rowGap.value,
					padding: padding.value,
					align
				}
			};
		}
		return {
			ok: true,
			value: {
				kind,
				gap: gap.value,
				padding: padding.value,
				align
			}
		};
	}
	return {
		ok: false,
		error: `unsupported layout kind '${kind}'`
	};
}
function parseLayoutValue(value) {
	if (value === "none") return {
		ok: true,
		value: { kind: "none" }
	};
	if (!isPlainObject$1(value)) return {
		ok: false,
		error: "layout must be \"none\" or an object"
	};
	if (typeof value.kind === "string") return layoutFromKind(value.kind, value);
	for (const kind of [
		"row",
		"column",
		"wrap",
		"grid"
	]) if (isPlainObject$1(value[kind])) return layoutFromKind(kind, value[kind]);
	return {
		ok: false,
		error: "unsupported layout representation"
	};
}
function parseGeometryValue(value) {
	if (!isPlainObject$1(value)) return {
		ok: false,
		error: "geometry must be an object"
	};
	for (const k of [
		"x",
		"y",
		"width",
		"height",
		"rotation"
	]) {
		const v = value[k];
		if (typeof v !== "number" || !Number.isFinite(v)) return {
			ok: false,
			error: `geometry.${k} must be a finite number`
		};
		if ((k === "width" || k === "height") && v < 0) return {
			ok: false,
			error: `geometry.${k} cannot be negative`
		};
		if (Math.abs(v) > 1e9) return {
			ok: false,
			error: `geometry.${k} exceeds coordinate bound`
		};
	}
	return {
		ok: true,
		value: {
			x: value.x,
			y: value.y,
			width: value.width,
			height: value.height,
			rotation: value.rotation
		}
	};
}
function parseTextBodyOverride(value) {
	if (!isPlainObject$1(value)) return {
		ok: false,
		error: "text override must be an object"
	};
	if (typeof value.characters !== "string") return {
		ok: false,
		error: "text.characters must be a string"
	};
	if (typeof value.font_size !== "number" || !Number.isFinite(value.font_size) || value.font_size <= 0 || value.font_size > 1e9) return {
		ok: false,
		error: "text.font_size must be finite and positive"
	};
	if (typeof value.font_id !== "string" || value.font_id.trim().length === 0) return {
		ok: false,
		error: "text.font_id must be a non-empty string"
	};
	return {
		ok: true,
		value: {
			characters: value.characters,
			font_size: value.font_size,
			font_id: value.font_id
		}
	};
}
function parseBindingSlot(prop) {
	switch (prop) {
		case "token_bindings.fill": return "fill";
		case "token_bindings.typography": return "typography";
		case "token_bindings.gap": return "gap";
		case "token_bindings.padding": return "padding";
		case "token_bindings.radius": return "radius";
		default: return null;
	}
}
function parseTokenBindingOverride(prop, value, tokens, checkTokens) {
	if (value === null) return {
		ok: true,
		tokenId: null
	};
	const slot = parseBindingSlot(prop);
	if (!slot) return {
		ok: false,
		error: `invalid binding slot '${prop}'`
	};
	if (!isPlainObject$1(value) || typeof value.token_id !== "string" || !isValidId(value.token_id)) return {
		ok: false,
		error: `${prop} override must be {"token_id": "<id>"} or null`
	};
	const tokenId = { value: value.token_id };
	if (checkTokens) {
		const token = tokens.find((t) => t.id.value === tokenId.value);
		if (!token) return {
			ok: false,
			error: `${prop} references unknown token '${tokenId.value}'`
		};
		const expectedKind = expectedKindForBindingProperty(slot);
		if (token.kind.kind !== expectedKind) return {
			ok: false,
			error: `${prop} requires ${expectedKind} token, got ${token.kind.kind}`
		};
	}
	return {
		ok: true,
		tokenId
	};
}
function validatePropertyValue(prop, value, tokens, checkTokens = true) {
	switch (prop) {
		case "paint": {
			const res = parsePaintValue(value);
			return res.ok ? { ok: true } : res;
		}
		case "visible": return typeof value === "boolean" ? { ok: true } : {
			ok: false,
			error: "visible must be a boolean"
		};
		case "name": return typeof value === "string" ? { ok: true } : {
			ok: false,
			error: "name must be a string"
		};
		case "layout": {
			const res = parseLayoutValue(value);
			return res.ok ? { ok: true } : res;
		}
		case "geometry": {
			const res = parseGeometryValue(value);
			return res.ok ? { ok: true } : res;
		}
		case "typography": {
			const res = parseTypographyValue(value);
			return res.ok ? { ok: true } : res;
		}
		case "radius": {
			const res = parseNonNegativeScalar(value, "radius");
			return res.ok ? { ok: true } : res;
		}
		case "text": {
			const res = parseTextBodyOverride(value);
			return res.ok ? { ok: true } : res;
		}
		case "text.characters": return typeof value === "string" ? { ok: true } : {
			ok: false,
			error: "text.characters must be a string"
		};
		case "text.font_size": return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 1e9 ? { ok: true } : {
			ok: false,
			error: "text.font_size must be finite and positive"
		};
		case "text.font_id": return typeof value === "string" && value.trim().length > 0 ? { ok: true } : {
			ok: false,
			error: "text.font_id must be a non-empty string"
		};
		default:
			if (prop.startsWith("token_bindings.")) {
				const res = parseTokenBindingOverride(prop, value, tokens, checkTokens);
				return res.ok ? { ok: true } : res;
			}
			return {
				ok: false,
				error: `unsupported property '${prop}'`
			};
	}
}
function applyPropertyToNode(node, prop, value) {
	switch (prop) {
		case "paint": {
			const res = parsePaintValue(value);
			if (!res.ok) return res;
			node.paint = res.value;
			node.overrides.paint = deepClone$1(value);
			return { ok: true };
		}
		case "visible":
			if (typeof value !== "boolean") return {
				ok: false,
				error: "visible must be a boolean"
			};
			node.visible = value;
			return { ok: true };
		case "name":
			if (typeof value !== "string") return {
				ok: false,
				error: "name must be a string"
			};
			node.name = value;
			return { ok: true };
		case "layout": {
			const res = parseLayoutValue(value);
			if (!res.ok) return res;
			node.layout = res.value;
			return { ok: true };
		}
		case "geometry": {
			const res = parseGeometryValue(value);
			if (!res.ok) return res;
			node.geometry = res.value;
			return { ok: true };
		}
		case "typography": {
			const res = parseTypographyValue(value);
			if (!res.ok) return res;
			node.overrides.typography = deepClone$1(value);
			return { ok: true };
		}
		case "radius": {
			const res = parseNonNegativeScalar(value, "radius");
			if (!res.ok) return res;
			node.overrides.radius = value;
			return { ok: true };
		}
		case "text": {
			const res = parseTextBodyOverride(value);
			if (!res.ok) return res;
			node.text = res.value;
			return { ok: true };
		}
		case "text.characters":
			if (typeof value !== "string") return {
				ok: false,
				error: "text.characters must be a string"
			};
			node.text = node.text ?? {
				characters: "",
				font_size: 16,
				font_id: "inter-regular-4.0"
			};
			node.text.characters = value;
			return { ok: true };
		case "text.font_size":
			if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1e9) return {
				ok: false,
				error: "text.font_size must be finite and positive"
			};
			node.text = node.text ?? {
				characters: "",
				font_size: value,
				font_id: "inter-regular-4.0"
			};
			node.text.font_size = value;
			return { ok: true };
		case "text.font_id":
			if (typeof value !== "string" || value.trim().length === 0) return {
				ok: false,
				error: "text.font_id must be a non-empty string"
			};
			node.text = node.text ?? {
				characters: "",
				font_size: 16,
				font_id: value
			};
			node.text.font_id = value;
			return { ok: true };
		default:
			if (prop.startsWith("token_bindings.")) {
				const slot = parseBindingSlot(prop);
				if (!slot) return {
					ok: false,
					error: `invalid binding slot '${prop}'`
				};
				const parsed = parseTokenBindingOverride(prop, value, [], false);
				if (!parsed.ok) return parsed;
				const bindings = { ...node.token_bindings ?? {} };
				if (parsed.tokenId === null) delete bindings[slot];
				else bindings[slot] = parsed.tokenId;
				if (!bindings.fill && !bindings.typography && !bindings.gap && !bindings.padding && !bindings.radius) delete node.token_bindings;
				else node.token_bindings = bindings;
				if (value === null) delete node.overrides[prop];
				else node.overrides[prop] = deepClone$1(value);
				return { ok: true };
			}
			return {
				ok: false,
				error: `unsupported property '${prop}'`
			};
	}
}
function canonicalCombinationKey(combo) {
	const keys = Object.keys(combo).sort();
	return JSON.stringify(keys.map((k) => [k, combo[k]]));
}
function validateComponentDefinition(component, tokens) {
	if (component.name.trim().length === 0) return {
		ok: false,
		message: `component ${component.id.value} name must be non-empty`
	};
	if (component.group !== void 0 && component.group !== null && component.group.trim().length === 0) return {
		ok: false,
		message: `component ${component.id.value} group cannot be blank when provided`
	};
	for (const key of component.overrides_whitelist) {
		const p = parsePropertyPath(component, key);
		if (!p.ok) return {
			ok: false,
			message: `whitelist: ${p.error}`
		};
	}
	const axisMap = /* @__PURE__ */ new Map();
	if (component.variant_axes) for (const axis of component.variant_axes) {
		if (axis.name.trim().length === 0) return {
			ok: false,
			message: `component ${component.id.value} has an empty variant axis name`
		};
		if (axisMap.has(axis.name)) return {
			ok: false,
			message: `component ${component.id.value} has duplicate variant axis '${axis.name}'`
		};
		axisMap.set(axis.name, axis);
		if (axis.values.length === 0) return {
			ok: false,
			message: `component ${component.id.value} axis '${axis.name}' must have at least one value`
		};
		const seenVals = /* @__PURE__ */ new Set();
		for (const val of axis.values) {
			if (val.trim().length === 0) return {
				ok: false,
				message: `component ${component.id.value} axis '${axis.name}' has blank value`
			};
			if (seenVals.has(val)) return {
				ok: false,
				message: `component ${component.id.value} axis '${axis.name}' has duplicate value '${val}'`
			};
			seenVals.add(val);
		}
		if (axis.default_value !== void 0 && axis.default_value !== null && !seenVals.has(axis.default_value)) return {
			ok: false,
			message: `component ${component.id.value} axis '${axis.name}' default_value '${axis.default_value}' is not in values`
		};
	}
	if (component.variants) {
		const seenCombos = /* @__PURE__ */ new Set();
		for (let vi = 0; vi < component.variants.length; vi += 1) {
			const variant = component.variants[vi];
			for (const [axisName, axisVal] of Object.entries(variant.combination)) {
				const axis = axisMap.get(axisName);
				if (!axis) return {
					ok: false,
					message: `component ${component.id.value} variants[${vi}] references unknown axis '${axisName}'`
				};
				if (!axis.values.includes(axisVal)) return {
					ok: false,
					message: `component ${component.id.value} variants[${vi}] has invalid value '${axisVal}' for axis '${axisName}'`
				};
			}
			const key = canonicalCombinationKey(variant.combination);
			if (seenCombos.has(key)) return {
				ok: false,
				message: `component ${component.id.value} has duplicate variant combination at index ${vi}`
			};
			seenCombos.add(key);
			for (const [propKey, propVal] of Object.entries(variant.properties)) {
				const parsed = parsePropertyPath(component, propKey);
				if (!parsed.ok) return {
					ok: false,
					message: `component ${component.id.value} variants[${vi}].properties: ${parsed.error}`
				};
				const validVal = validatePropertyValue(parsed.propName, propVal, tokens, true);
				if (!validVal.ok) return {
					ok: false,
					message: `component ${component.id.value} variants[${vi}].properties['${propKey}']: ${validVal.error}`
				};
			}
		}
	}
	return { ok: true };
}
function validateComponents(components, tokens) {
	for (const component of components) {
		const res = validateComponentDefinition(component, tokens);
		if (!res.ok) return res;
	}
	return { ok: true };
}
function validateOverrideEntry(component, key, value, tokens) {
	if (!component.overrides_whitelist.includes(key)) return {
		ok: false,
		error: `override key '${key}' is not in component ${component.name} (${component.id.value}) overrides_whitelist`
	};
	const parsed = parsePropertyPath(component, key);
	if (!parsed.ok) return parsed;
	return validatePropertyValue(parsed.propName, value, tokens, true);
}
function defaultVariantMap(component) {
	const out = {};
	for (const axis of component.variant_axes ?? []) if (axis.default_value !== void 0 && axis.default_value !== null) out[axis.name] = axis.default_value;
	else if (axis.values.length > 0) out[axis.name] = axis.values[0];
	return out;
}
function validateVariantSelection(component, selection) {
	const axes = component.variant_axes ?? [];
	const axisMap = new Map(axes.map((a) => [a.name, a]));
	for (const [axisName, val] of Object.entries(selection)) {
		const axis = axisMap.get(axisName);
		if (!axis) return {
			ok: false,
			error: `unknown variant axis '${axisName}' for component ${component.id.value}`
		};
		if (!axis.values.includes(val)) return {
			ok: false,
			error: `invalid value '${val}' for variant axis '${axisName}' on component ${component.id.value}`
		};
	}
	const effective = {
		...defaultVariantMap(component),
		...selection
	};
	const variants = component.variants ?? [];
	if (variants.length > 0) {
		const targetKey = canonicalCombinationKey(effective);
		if (!variants.some((v) => canonicalCombinationKey(v.combination) === targetKey)) return {
			ok: false,
			error: `variant combination ${JSON.stringify(effective)} is not defined on component ${component.id.value}`
		};
	}
	return {
		ok: true,
		value: effective
	};
}
function componentUsage(document, componentId) {
	const instance_ids = [];
	const count_by_page = {};
	for (const page of document.manifest.pages) {
		let pageCount = 0;
		for (const node of page.nodes) if (node.kind === "instance" && node.component_ref?.value === componentId.value) {
			instance_ids.push({ value: node.id.value });
			pageCount += 1;
		}
		if (pageCount > 0) count_by_page[page.id.value] = pageCount;
	}
	return {
		component_id: componentId.value,
		instance_ids,
		count_by_page
	};
}
function resolveInstance(document, instanceNode, theme = effectiveArtworkTheme(document)) {
	const diagnostics = [];
	if (!instanceNode.component_ref) {
		diagnostics.push({
			code: "missing_source",
			node_id: { value: instanceNode.id.value },
			message: `instance ${instanceNode.id.value} has no component_ref source`
		});
		return {
			instance_id: { value: instanceNode.id.value },
			component_id: null,
			variant: { ...instanceNode.variant ?? {} },
			resolved_nodes: [],
			diagnostics,
			overridden_keys: [],
			inherited_keys: [],
			token_dependencies: []
		};
	}
	const component = document.components.find((c) => c.id.value === instanceNode.component_ref.value);
	if (!component) {
		diagnostics.push({
			code: "missing_source",
			component_id: { value: instanceNode.component_ref.value },
			node_id: { value: instanceNode.id.value },
			message: `instance ${instanceNode.id.value} references missing component ${instanceNode.component_ref.value}`
		});
		return {
			instance_id: { value: instanceNode.id.value },
			component_id: { value: instanceNode.component_ref.value },
			variant: { ...instanceNode.variant ?? {} },
			resolved_nodes: [],
			diagnostics,
			overridden_keys: [],
			inherited_keys: [],
			token_dependencies: []
		};
	}
	const rawVariant = instanceNode.variant ?? {};
	const variantRes = validateVariantSelection(component, rawVariant);
	let effectiveVariant;
	if (variantRes.ok) effectiveVariant = variantRes.value;
	else {
		diagnostics.push({
			code: "invalid_variant",
			component_id: { value: component.id.value },
			node_id: { value: instanceNode.id.value },
			message: variantRes.error
		});
		effectiveVariant = {
			...defaultVariantMap(component),
			...rawVariant
		};
	}
	const clonedNodes = deepClone$1(component.nodes);
	for (const n of clonedNodes) n.overrides = {};
	const variantAppliedPerNode = /* @__PURE__ */ new Map();
	const matchedVariant = (component.variants ?? []).find((v) => canonicalCombinationKey(v.combination) === canonicalCombinationKey(effectiveVariant));
	if (matchedVariant) for (const [rawKey, rawVal] of Object.entries(matchedVariant.properties)) {
		const parsed = parsePropertyPath(component, rawKey);
		if (!parsed.ok) continue;
		const targetNode = clonedNodes.find((n) => n.id.value === parsed.targetNodeId.value);
		if (!targetNode) continue;
		if (applyPropertyToNode(targetNode, parsed.propName, rawVal).ok) {
			const list = variantAppliedPerNode.get(targetNode.id.value) ?? [];
			list.push(rawKey);
			variantAppliedPerNode.set(targetNode.id.value, list);
		}
	}
	const overriddenKeys = [];
	const overriddenPerNode = /* @__PURE__ */ new Map();
	for (const [rawKey, rawVal] of Object.entries(instanceNode.overrides)) {
		const valid = validateOverrideEntry(component, rawKey, rawVal, document.tokens);
		if (!valid.ok) {
			diagnostics.push({
				code: "invalid_override",
				component_id: { value: component.id.value },
				node_id: { value: instanceNode.id.value },
				key: rawKey,
				message: valid.error
			});
			continue;
		}
		const parsed = parsePropertyPath(component, rawKey);
		if (!parsed.ok) continue;
		const targetNode = clonedNodes.find((n) => n.id.value === parsed.targetNodeId.value);
		if (!targetNode) continue;
		const applied = applyPropertyToNode(targetNode, parsed.propName, rawVal);
		if (!applied.ok) {
			diagnostics.push({
				code: "invalid_override",
				component_id: { value: component.id.value },
				node_id: { value: instanceNode.id.value },
				key: rawKey,
				message: applied.error
			});
			continue;
		}
		overriddenKeys.push(rawKey);
		const list = overriddenPerNode.get(targetNode.id.value) ?? [];
		list.push(rawKey);
		overriddenPerNode.set(targetNode.id.value, list);
	}
	const inheritedKeys = component.overrides_whitelist.filter((k) => !overriddenKeys.includes(k));
	const tokenDepSet = /* @__PURE__ */ new Set();
	const resolvedNodes = [];
	for (const node of clonedNodes) {
		const templateId = node.id.value;
		if (templateId === component.root_node_id.value && instanceNode.token_bindings) {
			const merged = { ...node.token_bindings ?? {} };
			if (!merged.fill && instanceNode.token_bindings.fill) merged.fill = { value: instanceNode.token_bindings.fill.value };
			if (!merged.typography && instanceNode.token_bindings.typography) merged.typography = { value: instanceNode.token_bindings.typography.value };
			if (!merged.gap && instanceNode.token_bindings.gap) merged.gap = { value: instanceNode.token_bindings.gap.value };
			if (!merged.padding && instanceNode.token_bindings.padding) merged.padding = { value: instanceNode.token_bindings.padding.value };
			if (!merged.radius && instanceNode.token_bindings.radius) merged.radius = { value: instanceNode.token_bindings.radius.value };
			if (merged.fill || merged.typography || merged.gap || merged.padding || merged.radius) node.token_bindings = merged;
		}
		if (node.token_bindings) for (const tid of [
			node.token_bindings.fill,
			node.token_bindings.typography,
			node.token_bindings.gap,
			node.token_bindings.padding,
			node.token_bindings.radius
		]) {
			if (!tid) continue;
			tokenDepSet.add(tid.value);
			const resolvedTok = resolveToken(document.tokens, tid, theme);
			if (resolvedTok.ok) for (const trailId of resolvedTok.value.alias_trail) tokenDepSet.add(trailId.value);
		}
		resolvedNodes.push({
			template_node_id: { value: templateId },
			node,
			effective_paint: resolveNodePaint(document, node, theme),
			effective_layout: resolveNodeLayout(document, node, theme),
			effective_typography: resolveNodeTypography(document, node, theme),
			effective_radius: resolveNodeRadius(document, node, theme),
			overridden_keys: overriddenPerNode.get(templateId) ?? [],
			variant_applied_keys: variantAppliedPerNode.get(templateId) ?? []
		});
	}
	return {
		instance_id: { value: instanceNode.id.value },
		component_id: { value: component.id.value },
		variant: effectiveVariant,
		resolved_nodes: resolvedNodes,
		diagnostics,
		overridden_keys: overriddenKeys,
		inherited_keys: inheritedKeys,
		token_dependencies: [...tokenDepSet].sort().map((value) => ({ value }))
	};
}
function affectedInstanceIds(prev, next) {
	const prevTheme = effectiveArtworkTheme(prev);
	const nextTheme = effectiveArtworkTheme(next);
	const prevNodes = /* @__PURE__ */ new Map();
	for (const p of prev.manifest.pages) for (const n of p.nodes) prevNodes.set(n.id.value, n);
	const affected = [];
	for (const page of next.manifest.pages) for (const node of page.nodes) {
		if (node.kind !== "instance") continue;
		const prevNode = prevNodes.get(node.id.value);
		if (!prevNode || prevNode.kind !== "instance") {
			affected.push({ value: node.id.value });
			continue;
		}
		const prevRes = resolveInstance(prev, prevNode, prevTheme);
		const nextRes = resolveInstance(next, node, nextTheme);
		if (JSON.stringify(prevRes) !== JSON.stringify(nextRes) || JSON.stringify(prevNode) !== JSON.stringify(node)) affected.push({ value: node.id.value });
	}
	return affected;
}
function buildDetachedSubtree(document, instanceNode, existingIds) {
	const resolved = resolveInstance(document, instanceNode, effectiveArtworkTheme(document));
	if (!resolved.component_id) return {
		ok: false,
		error: `instance ${instanceNode.id.value} has missing source`
	};
	const component = document.components.find((c) => c.id.value === resolved.component_id.value);
	if (!component) return {
		ok: false,
		error: `component ${resolved.component_id.value} not found`
	};
	if (resolved.resolved_nodes.length === 0) return {
		ok: false,
		error: `component ${component.id.value} has no template nodes`
	};
	const usedIds = new Set(existingIds);
	const idMap = /* @__PURE__ */ new Map();
	idMap.set(component.root_node_id.value, { value: instanceNode.id.value });
	for (const item of resolved.resolved_nodes) {
		if (item.template_node_id.value === component.root_node_id.value) continue;
		const base = `${instanceNode.id.value}__detached__${item.template_node_id.value}`;
		let candidate = base.slice(0, 128);
		let suffix = 1;
		while (usedIds.has(candidate)) {
			const tag = `_${suffix}`;
			candidate = `${base.slice(0, 128 - tag.length)}${tag}`;
			suffix += 1;
		}
		usedIds.add(candidate);
		idMap.set(item.template_node_id.value, { value: candidate });
	}
	let detachedRoot = null;
	const detachedChildren = [];
	for (const item of resolved.resolved_nodes) {
		const concrete = deepClone$1(item.node);
		concrete.paint = item.effective_paint;
		concrete.layout = item.effective_layout;
		if (item.effective_typography && concrete.text) {
			concrete.text.font_size = item.effective_typography.font_size;
			const fam = item.effective_typography.font_family.trim().toLowerCase();
			concrete.text.font_id = fam === "inter" || item.effective_typography.font_family === "inter-regular-4.0" ? PINNED_FONT_ID : item.effective_typography.font_family;
		}
		concrete.overrides = {};
		concrete.component_ref = null;
		delete concrete.variant;
		concrete.children = concrete.children.map((cid) => idMap.get(cid.value)).filter((cid) => cid !== void 0);
		if (item.template_node_id.value === component.root_node_id.value) {
			concrete.id = { value: instanceNode.id.value };
			if (concrete.kind === "instance") concrete.kind = "frame";
			concrete.name = instanceNode.name;
			concrete.parent_id = instanceNode.parent_id ? { value: instanceNode.parent_id.value } : null;
			concrete.visible = instanceNode.visible;
			concrete.locked = instanceNode.locked;
			concrete.geometry = deepClone$1(instanceNode.geometry);
			detachedRoot = concrete;
		} else {
			const newId = idMap.get(item.template_node_id.value);
			if (!newId) return {
				ok: false,
				error: "missing detached child id"
			};
			concrete.id = newId;
			concrete.parent_id = concrete.parent_id ? idMap.get(concrete.parent_id.value) ?? null : null;
			detachedChildren.push(concrete);
		}
	}
	if (!detachedRoot) return {
		ok: false,
		error: "missing detached root node"
	};
	return {
		ok: true,
		root: detachedRoot,
		children: detachedChildren
	};
}
var ROOT_PROPERTY_NAMES;
var init_components = __esmMin((() => {
	init_src$7();
	init_tokens();
	ROOT_PROPERTY_NAMES = /* @__PURE__ */ new Set([
		"paint",
		"visible",
		"name",
		"layout",
		"geometry",
		"typography",
		"radius",
		"text",
		"text.characters",
		"text.font_size",
		"text.font_id",
		"token_bindings.fill",
		"token_bindings.typography",
		"token_bindings.gap",
		"token_bindings.padding",
		"token_bindings.radius"
	]);
}));
// packages/core/src/commands.ts
function createOwnerActor(id = "local-owner") {
	return {
		id,
		kind: "owner",
		scopes: [
			"preview",
			"write",
			"undo_redo"
		]
	};
}
function defaultPermissionPolicy(request) {
	const { actor, action } = request;
	if (action === "preview") {
		if (!actor.scopes.includes("preview")) return {
			ok: false,
			reason: `actor '${actor.id}' lacks preview scope`
		};
		return { ok: true };
	}
	if (action === "apply") {
		if (!actor.scopes.includes("write")) return {
			ok: false,
			reason: `actor '${actor.id}' lacks write scope`
		};
		if (actor.kind === "owner" || actor.kind === "editor") return { ok: true };
		if (actor.kind === "viewer") return {
			ok: false,
			reason: `viewer actor '${actor.id}' cannot apply mutations`
		};
		const approval = request.approval;
		if (!approval) return {
			ok: false,
			reason: `actor '${actor.id}' (${actor.kind}) requires explicit approval for apply`
		};
		if (approval.actor_id !== actor.id) return {
			ok: false,
			reason: "approval actor_id mismatch"
		};
		if (approval.expected_revision !== request.revision) return {
			ok: false,
			reason: "approval expected_revision mismatch"
		};
		if (approval.operations_digest !== request.operations_digest) return {
			ok: false,
			reason: "approval operations_digest mismatch"
		};
		return { ok: true };
	}
	if (!actor.scopes.includes("undo_redo")) return {
		ok: false,
		reason: `actor '${actor.id}' lacks undo_redo scope`
	};
	if (actor.kind === "owner" || actor.kind === "editor") return { ok: true };
	return {
		ok: false,
		reason: `actor '${actor.id}' (${actor.kind}) is not permitted to perform history operations`
	};
}
function commandError(code, message, details) {
	return new CommandError(code, message, details);
}
function operationsDigest(operations) {
	return canonicalJson(operations);
}
function isHistoryEntry(raw) {
	if (!raw || typeof raw !== "object") return false;
	const entry = raw;
	if (!Number.isSafeInteger(entry.target_revision) || (entry.target_revision ?? 0) < 1) return false;
	if (!Array.isArray(entry.changed_ids)) return false;
	if (!entry.changed_ids.every((id) => typeof id?.value === "string" && id.value.length > 0)) return false;
	if (entry.idempotency_key !== void 0 && typeof entry.idempotency_key !== "string") return false;
	if (!entry.document || typeof entry.document !== "object") return false;
	return entry.document.manifest?.revision === entry.target_revision;
}
function cloneHistoryEntries(raw, maxEntries) {
	if (!Array.isArray(raw) || maxEntries <= 0) return [];
	return raw.filter(isHistoryEntry).map((entry) => deepClone(entry)).slice(-maxEntries);
}
function isUnlockOnlyPatch(patch) {
	return patch.locked === false && patch.name === void 0 && patch.visible === void 0 && patch.geometry === void 0 && patch.layout === void 0 && patch.size_mode === void 0 && patch.min === void 0 && patch.max === void 0 && patch.paint === void 0 && patch.asset_ref === void 0 && patch.component_ref === void 0 && patch.semantic_role === void 0 && patch.text === void 0 && patch.overrides === void 0 && patch.token_bindings === void 0 && patch.variant === void 0;
}
function deepClone(value) {
	if (value === null || typeof value !== "object") return value;
	if (Array.isArray(value)) return value.map((item) => deepClone(item));
	const out = {};
	for (const key of Object.keys(value)) out[key] = deepClone(value[key]);
	return out;
}
function validatePageName(name) {
	if (typeof name !== "string") return "Page name must be a string";
	const trimmed = name.trim();
	if (trimmed.length === 0) return "Page name cannot be empty";
	if (trimmed.length > MAX_PAGE_NAME_LENGTH) return `Page name cannot exceed ${MAX_PAGE_NAME_LENGTH} characters`;
	return null;
}
function idExistsInDocument(doc, id) {
	if (doc.manifest.document_id.value === id.value || doc.manifest.project_id.value === id.value) return true;
	if (doc.manifest.pages.some((p) => p.id.value === id.value || p.nodes.some((n) => n.id.value === id.value))) return true;
	if (doc.tokens.some((t) => t.id.value === id.value)) return true;
	if (doc.components.some((c) => c.id.value === id.value || c.nodes.some((n) => n.id.value === id.value))) return true;
	return false;
}
function findNodeContainer(doc, id) {
	for (let i = 0; i < doc.manifest.pages.length; i++) if (doc.manifest.pages[i].nodes.some((n) => n.id.value === id.value)) return {
		kind: "page",
		index: i
	};
	for (let i = 0; i < doc.components.length; i++) if (doc.components[i].nodes.some((n) => n.id.value === id.value)) return {
		kind: "component",
		index: i
	};
}
function getContainerNodes(doc, loc) {
	return loc.kind === "page" ? doc.manifest.pages[loc.index].nodes : doc.components[loc.index].nodes;
}
function findNodeInContainer(doc, loc, id) {
	return getContainerNodes(doc, loc).find((n) => n.id.value === id.value);
}
function ensureAncestorsUnlocked(doc, loc, id) {
	const visited = /* @__PURE__ */ new Set();
	let currentParent = findNodeInContainer(doc, loc, id)?.parent_id ?? null;
	while (currentParent !== null) {
		if (visited.has(currentParent.value)) break;
		visited.add(currentParent.value);
		const parentNode = findNodeInContainer(doc, loc, currentParent);
		if (!parentNode) break;
		if (parentNode.locked) return commandError("LOCKED", `Node ${parentNode.id.value} is locked`, { id: parentNode.id.value });
		currentParent = parentNode.parent_id;
	}
	return null;
}
function ensureUnlocked(doc, loc, id) {
	const node = findNodeInContainer(doc, loc, id);
	if (node && node.locked) return commandError("LOCKED", `Node ${id.value} is locked`, { id: id.value });
	return ensureAncestorsUnlocked(doc, loc, id);
}
function isAncestorInContainer(doc, loc, candidateAncestor, nodeId) {
	const visited = /* @__PURE__ */ new Set();
	let current = nodeId;
	while (current !== null) {
		if (current.value === candidateAncestor.value) return true;
		if (visited.has(current.value)) break;
		visited.add(current.value);
		current = findNodeInContainer(doc, loc, current)?.parent_id ?? null;
	}
	return false;
}
function detachFromParentOrRoots(doc, loc, id, oldParentId) {
	if (oldParentId !== null) {
		const parent = findNodeInContainer(doc, loc, oldParentId);
		if (parent) parent.children = parent.children.filter((c) => c.value !== id.value);
	} else if (loc.kind === "page") {
		const page = doc.manifest.pages[loc.index];
		page.ordered_root_ids = page.ordered_root_ids.filter((r) => r.value !== id.value);
	}
}
function insertChildAt(doc, loc, parentId, childId, index) {
	const parent = findNodeInContainer(doc, loc, parentId);
	if (!parent) return;
	parent.children = parent.children.filter((c) => c.value !== childId.value);
	const pos = index === void 0 ? parent.children.length : Math.min(index, parent.children.length);
	parent.children.splice(pos, 0, childId);
}
function collectSubtreeIds(doc, loc, rootId) {
	const result = [];
	const visited = /* @__PURE__ */ new Set();
	const stack = [rootId];
	while (stack.length > 0) {
		const id = stack.pop();
		if (visited.has(id.value)) continue;
		visited.add(id.value);
		result.push(id);
		const node = findNodeInContainer(doc, loc, id);
		if (node) for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
	}
	return result;
}
function collectAllNodeIds(doc) {
	const ids = /* @__PURE__ */ new Set();
	for (const page of doc.manifest.pages) for (const node of page.nodes) ids.add(node.id.value);
	for (const comp of doc.components) for (const node of comp.nodes) ids.add(node.id.value);
	return ids;
}
function collectNodesMap$1(doc) {
	const map = /* @__PURE__ */ new Map();
	for (const page of doc.manifest.pages) for (const node of page.nodes) map.set(node.id.value, node);
	for (const comp of doc.components) for (const node of comp.nodes) map.set(node.id.value, node);
	return map;
}
function computePreviewDiff(prev, next) {
	const prevMap = collectNodesMap$1(prev);
	const nextMap = collectNodesMap$1(next);
	const added_ids = [];
	const removed_ids = [];
	const modified_ids = [];
	const prevPages = new Map(prev.manifest.pages.map((page) => [page.id.value, page]));
	const nextPages = new Map(next.manifest.pages.map((page) => [page.id.value, page]));
	for (const [idStr, nextPage] of nextPages.entries()) {
		const prevPage = prevPages.get(idStr);
		if (!prevPage) added_ids.push(nextPage.id);
		else if (prevPage.name !== nextPage.name) modified_ids.push(nextPage.id);
	}
	for (const [idStr, prevPage] of prevPages.entries()) if (!nextPages.has(idStr)) removed_ids.push(prevPage.id);
	for (const [idStr, nextNode] of nextMap.entries()) {
		const prevNode = prevMap.get(idStr);
		if (!prevNode) added_ids.push(nextNode.id);
		else if (canonicalJson(prevNode) !== canonicalJson(nextNode)) modified_ids.push(nextNode.id);
	}
	for (const [idStr, prevNode] of prevMap.entries()) if (!nextMap.has(idStr)) removed_ids.push(prevNode.id);
	const prevTokens = new Map(prev.tokens.map((t) => [t.id.value, t]));
	const nextTokens = new Map(next.tokens.map((t) => [t.id.value, t]));
	for (const [idStr, nextTok] of nextTokens.entries()) {
		const prevTok = prevTokens.get(idStr);
		if (!prevTok) added_ids.push(nextTok.id);
		else if (canonicalJson(prevTok) !== canonicalJson(nextTok)) modified_ids.push(nextTok.id);
	}
	for (const [idStr, prevTok] of prevTokens.entries()) if (!nextTokens.has(idStr)) removed_ids.push(prevTok.id);
	if ((prev.manifest.artwork_theme ?? "light") !== (next.manifest.artwork_theme ?? "light")) modified_ids.push(next.manifest.document_id);
	const prevComps = new Map(prev.components.map((c) => [c.id.value, c]));
	const nextComps = new Map(next.components.map((c) => [c.id.value, c]));
	for (const [idStr, nextComp] of nextComps.entries()) {
		const prevComp = prevComps.get(idStr);
		if (!prevComp) added_ids.push(nextComp.id);
		else if (canonicalJson(prevComp) !== canonicalJson(nextComp)) modified_ids.push(nextComp.id);
	}
	for (const [idStr, prevComp] of prevComps.entries()) if (!nextComps.has(idStr)) removed_ids.push(prevComp.id);
	const affected_instance_ids = affectedInstanceIds(prev, next);
	const dependency_counts = {};
	if (affected_instance_ids.length > 0 || canonicalJson(prev.components) !== canonicalJson(next.components)) for (const comp of next.components) {
		const usage = componentUsage(next, comp.id);
		if (usage.instance_ids.length > 0) dependency_counts[comp.id.value] = usage.instance_ids.length;
	}
	return {
		added_ids,
		removed_ids,
		modified_ids,
		...affected_instance_ids.length > 0 ? { affected_instance_ids } : {},
		...Object.keys(dependency_counts).length > 0 ? { dependency_counts } : {}
	};
}
function collectTargetIds(operations) {
	return operations.map((op) => {
		switch (op.kind) {
			case "CreatePage":
			case "RenamePage": return op.id;
			case "CreateNode": return op.node.id;
			case "CreateToken": return op.token.id;
			case "BindToken": return op.node_id;
			case "SetArtworkTheme": return { value: "artwork-theme" };
			case "CreateComponent": return op.component.id;
			case "CreateInstance": return op.id;
			case "SetOverride":
			case "ResetOverride":
			case "SetInstanceVariant":
			case "DetachInstance": return op.instance_id;
			default: return op.id;
		}
	});
}
function applyNodePatchFields(node, patch) {
	const cloned = deepClone(patch);
	if (cloned.name !== void 0) node.name = cloned.name;
	if (cloned.visible !== void 0) node.visible = cloned.visible;
	if (cloned.locked !== void 0) node.locked = cloned.locked;
	if (cloned.geometry !== void 0) node.geometry = cloned.geometry;
	if (cloned.layout !== void 0) node.layout = cloned.layout;
	if (cloned.size_mode !== void 0) node.size_mode = cloned.size_mode;
	if (cloned.min !== void 0) node.min = cloned.min;
	if (cloned.max !== void 0) node.max = cloned.max;
	if (cloned.paint !== void 0) node.paint = cloned.paint;
	if (cloned.asset_ref !== void 0) node.asset_ref = cloned.asset_ref;
	if (cloned.component_ref !== void 0) node.component_ref = cloned.component_ref;
	if (cloned.semantic_role !== void 0) node.semantic_role = cloned.semantic_role;
	if (cloned.text !== void 0) node.text = cloned.text;
	if (cloned.overrides !== void 0) node.overrides = cloned.overrides;
	if (cloned.token_bindings !== void 0) {
		if (cloned.token_bindings === null) delete node.token_bindings;
		else node.token_bindings = cloned.token_bindings;
	}
	if (cloned.variant !== void 0) {
		if (cloned.variant === null) delete node.variant;
		else node.variant = cloned.variant;
	}
}
function detachInstanceInDoc(doc, instanceId, changedIds, batchDeleted) {
	const loc = findNodeContainer(doc, instanceId);
	if (!loc) return commandError("NODE_NOT_FOUND", `Node ${instanceId.value} not found`, { id: instanceId.value });
	if (loc.kind !== "page") return commandError("VALIDATION", `Cannot detach instance ${instanceId.value} inside a component definition`, { id: instanceId.value });
	const lockErr = ensureUnlocked(doc, loc, instanceId);
	if (lockErr) return lockErr;
	const node = findNodeInContainer(doc, loc, instanceId);
	if (node.kind !== "instance") return commandError("VALIDATION", `Node ${instanceId.value} is not an instance`, { id: instanceId.value });
	if (!node.component_ref) return commandError("MISSING_SOURCE", `Instance ${instanceId.value} has no component_ref source`, { id: instanceId.value });
	const usedIds = collectAllNodeIds(doc);
	for (const id of batchDeleted) usedIds.add(id);
	const detached = buildDetachedSubtree(doc, node, usedIds);
	if (!detached.ok) return commandError("VALIDATION", detached.error, { id: instanceId.value });
	const page = doc.manifest.pages[loc.index];
	const idx = page.nodes.findIndex((n) => n.id.value === instanceId.value);
	if (idx >= 0) page.nodes[idx] = detached.root;
	changedIds.push(deepClone(instanceId));
	for (const child of detached.children) {
		changedIds.push(deepClone(child.id));
		page.nodes.push(child);
	}
	return null;
}
var CommandError, MAX_PAGE_NAME_LENGTH, DocumentStore;
var init_commands = __esmMin((() => {
	init_src$7();
	init_components();
	init_tokens();
	CommandError = class extends Error {
		code;
		details;
		constructor(code, message, details) {
			super(message);
			this.name = "CommandError";
			this.code = code;
			this.details = details;
		}
	};
	MAX_PAGE_NAME_LENGTH = 80;
	DocumentStore = class {
		currentDoc;
		revision;
		past;
		future;
		maxHistoryEntries;
		idempotent;
		deletedIds;
		consumedApprovals;
		defaultActor;
		permissionHook;
		constructor(options) {
			const initial = deepClone(options.document);
			const validation = validateStrict(initial);
			if (!validation.ok) throw commandError("VALIDATION", `Invalid initial document: ${validation.error.message}`, validation.error.details);
			const maxHistory = options.maxHistoryEntries ?? 50;
			if (!Number.isInteger(maxHistory) || maxHistory < 0) throw commandError("VALIDATION", `maxHistoryEntries must be a non-negative integer, got ${String(options.maxHistoryEntries)}`);
			this.currentDoc = initial;
			this.revision = initial.manifest.revision;
			this.maxHistoryEntries = maxHistory;
			this.past = cloneHistoryEntries(options.history?.past, maxHistory);
			this.future = cloneHistoryEntries(options.history?.future, maxHistory);
			this.idempotent = /* @__PURE__ */ new Map();
			this.deletedIds = /* @__PURE__ */ new Set();
			this.consumedApprovals = /* @__PURE__ */ new Set();
			this.defaultActor = options.defaultActor ? deepClone(options.defaultActor) : createOwnerActor("local-owner");
			this.permissionHook = options.permissionHook ?? defaultPermissionPolicy;
		}
		get current() {
			return this.getDocument();
		}
		getRevision() {
			return this.revision;
		}
		getDocument() {
			return deepClone(this.currentDoc);
		}
		setPermissionHook(hook) {
			this.permissionHook = hook;
		}
		setDefaultActor(actor) {
			this.defaultActor = deepClone(actor);
		}
		exportHistory() {
			return deepClone({
				past: this.past,
				future: this.future
			});
		}
		applyBatch(batch, actorOverride, approvalOverride) {
			const actor = deepClone(actorOverride ?? batch.actor ?? this.defaultActor);
			const approval = approvalOverride ? deepClone(approvalOverride) : batch.approval ? deepClone(batch.approval) : void 0;
			const operations = deepClone(batch.operations);
			const digest = operationsDigest(operations);
			let cacheKey;
			if (batch.idempotency_key !== void 0) {
				if (batch.idempotency_key.length === 0) return {
					ok: false,
					error: commandError("VALIDATION", "idempotency_key cannot be empty")
				};
				cacheKey = `${actor.id}\0${batch.idempotency_key}`;
				const cached = this.idempotent.get(cacheKey);
				if (cached) {
					if (cached.expected_revision === batch.expected_revision) {
						if (cached.operations_digest !== digest) return {
							ok: false,
							error: commandError("IDEMPOTENCY_MISMATCH", "Idempotency key mismatch: batch operations differ from cached apply", {
								key: batch.idempotency_key,
								expected: batch.expected_revision,
								current: this.revision
							})
						};
						if (cached.undone_revision !== void 0) return {
							ok: false,
							error: commandError("REVISION_CONFLICT", `Revision conflict: cached batch for idempotency_key '${batch.idempotency_key}' was undone at revision ${cached.undone_revision}`, {
								key: batch.idempotency_key,
								expected: batch.expected_revision,
								current: this.revision,
								undone_revision: cached.undone_revision
							})
						};
						return {
							ok: true,
							value: deepClone(cached.result)
						};
					}
					if (batch.expected_revision !== this.revision) return {
						ok: false,
						error: commandError("REVISION_CONFLICT", `Revision conflict: expected ${batch.expected_revision}, current ${this.revision}`, {
							expected: batch.expected_revision,
							current: this.revision
						})
					};
					return {
						ok: false,
						error: commandError("IDEMPOTENCY_MISMATCH", "Idempotency key mismatch: key already used at another revision", {
							key: batch.idempotency_key,
							expected: batch.expected_revision,
							current: this.revision
						})
					};
				}
			}
			if (batch.expected_revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision conflict: expected ${batch.expected_revision}, current ${this.revision}`, {
					expected: batch.expected_revision,
					current: this.revision
				})
			};
			if (this.currentDoc.manifest.revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`, {
					expected: this.revision,
					current: this.currentDoc.manifest.revision
				})
			};
			if (approval?.single_use && this.consumedApprovals.has(approval.id)) return {
				ok: false,
				error: commandError("FORBIDDEN", `Approval '${approval.id}' has already been consumed`, { approvalId: approval.id })
			};
			const authErr = this.authorize(actor, "apply", operations, approval, digest);
			if (authErr) return {
				ok: false,
				error: authErr
			};
			const staged = this.stageBatch(operations);
			if (!staged.ok) return staged;
			const { next, changedIds } = staged.value;
			if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) return {
				ok: false,
				error: commandError("VALIDATION", "Revision overflow")
			};
			const newRevision = this.revision + 1;
			const priorRevision = this.revision;
			next.manifest.revision = newRevision;
			next.manifest.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			this.updateDeletedIds(this.currentDoc, next);
			if (approval?.single_use) this.consumedApprovals.add(approval.id);
			this.past.push({
				document: deepClone(this.currentDoc),
				target_revision: priorRevision,
				changed_ids: deepClone(changedIds),
				idempotency_key: cacheKey
			});
			this.trimPast();
			this.future = [];
			this.currentDoc = next;
			this.revision = newRevision;
			const result = {
				revision: newRevision,
				changed_ids: deepClone(changedIds),
				undo_ref: priorRevision
			};
			if (cacheKey !== void 0) this.idempotent.set(cacheKey, {
				expected_revision: batch.expected_revision,
				operations_digest: digest,
				result: deepClone(result),
				undone_revision: void 0
			});
			return {
				ok: true,
				value: deepClone(result)
			};
		}
		previewBatch(batch, actorOverride) {
			const actor = deepClone(actorOverride ?? batch.actor ?? this.defaultActor);
			const operations = deepClone(batch.operations);
			const digest = operationsDigest(operations);
			const authErr = this.authorize(actor, "preview", operations, void 0, digest);
			if (authErr) return {
				ok: false,
				error: authErr
			};
			if (batch.expected_revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision conflict: expected ${batch.expected_revision}, current ${this.revision}`, {
					expected: batch.expected_revision,
					current: this.revision
				})
			};
			if (this.currentDoc.manifest.revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`, {
					expected: this.revision,
					current: this.currentDoc.manifest.revision
				})
			};
			const staged = this.stageBatch(operations);
			if (!staged.ok) return staged;
			const { next, changedIds } = staged.value;
			const diff = computePreviewDiff(this.currentDoc, next);
			return {
				ok: true,
				value: deepClone({
					base_revision: this.revision,
					revision: this.revision + 1,
					changed_ids: changedIds,
					valid: true,
					diff
				})
			};
		}
		undo(options) {
			const actor = deepClone(options?.actor ?? this.defaultActor);
			const authErr = this.authorize(actor, "undo", [], void 0, "");
			if (authErr) return {
				ok: false,
				error: authErr
			};
			if (options?.expected_revision !== void 0 && options.expected_revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision conflict: expected ${options.expected_revision}, current ${this.revision}`, {
					expected: options.expected_revision,
					current: this.revision
				})
			};
			if (this.currentDoc.manifest.revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`, {
					expected: this.revision,
					current: this.currentDoc.manifest.revision
				})
			};
			const top = this.past[this.past.length - 1];
			if (!top) return {
				ok: false,
				error: commandError("NOTHING_TO_UNDO", "Nothing to undo")
			};
			if (options?.undo_ref !== void 0 && top.target_revision !== options.undo_ref) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Undo conflict: undo_ref ${options.undo_ref} superseded by newer edits at revision ${this.revision}`, {
					undo_ref: options.undo_ref,
					current: this.revision
				})
			};
			if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) return {
				ok: false,
				error: commandError("VALIDATION", "Revision overflow")
			};
			const entry = this.past.pop();
			if (entry.document.manifest.revision !== entry.target_revision) {
				this.past.push(entry);
				return {
					ok: false,
					error: commandError("REVISION_CONFLICT", `History revision mismatch: expected ${entry.target_revision}, found ${entry.document.manifest.revision}`, {
						expected: entry.target_revision,
						current: entry.document.manifest.revision
					})
				};
			}
			const newRevision = this.revision + 1;
			const next = deepClone(entry.document);
			next.manifest.revision = newRevision;
			next.manifest.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			const validation = validateStrict(next);
			if (!validation.ok) {
				this.past.push(entry);
				return {
					ok: false,
					error: commandError("VALIDATION", validation.error.message, validation.error.details)
				};
			}
			const priorRevision = this.revision;
			this.updateDeletedIds(this.currentDoc, next);
			if (entry.idempotency_key !== void 0) {
				const cached = this.idempotent.get(entry.idempotency_key);
				if (cached) cached.undone_revision = newRevision;
			}
			this.future.push({
				document: deepClone(this.currentDoc),
				target_revision: priorRevision,
				changed_ids: deepClone(entry.changed_ids),
				idempotency_key: entry.idempotency_key
			});
			this.trimFuture();
			this.currentDoc = next;
			this.revision = newRevision;
			return {
				ok: true,
				value: {
					revision: newRevision,
					changed_ids: deepClone(entry.changed_ids),
					undo_ref: entry.target_revision
				}
			};
		}
		redo(options) {
			const actor = deepClone(options?.actor ?? this.defaultActor);
			const authErr = this.authorize(actor, "redo", [], void 0, "");
			if (authErr) return {
				ok: false,
				error: authErr
			};
			if (options?.expected_revision !== void 0 && options.expected_revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision conflict: expected ${options.expected_revision}, current ${this.revision}`, {
					expected: options.expected_revision,
					current: this.revision
				})
			};
			if (this.currentDoc.manifest.revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`, {
					expected: this.revision,
					current: this.currentDoc.manifest.revision
				})
			};
			if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) return {
				ok: false,
				error: commandError("VALIDATION", "Revision overflow")
			};
			const entry = this.future.pop();
			if (!entry) return {
				ok: false,
				error: commandError("NOTHING_TO_REDO", "Nothing to redo")
			};
			if (entry.document.manifest.revision !== entry.target_revision) {
				this.future.push(entry);
				return {
					ok: false,
					error: commandError("REVISION_CONFLICT", `History revision mismatch: expected ${entry.target_revision}, found ${entry.document.manifest.revision}`, {
						expected: entry.target_revision,
						current: entry.document.manifest.revision
					})
				};
			}
			const newRevision = this.revision + 1;
			const next = deepClone(entry.document);
			next.manifest.revision = newRevision;
			next.manifest.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			const validation = validateStrict(next);
			if (!validation.ok) {
				this.future.push(entry);
				return {
					ok: false,
					error: commandError("VALIDATION", validation.error.message, validation.error.details)
				};
			}
			const priorRevision = this.revision;
			this.updateDeletedIds(this.currentDoc, next);
			if (entry.idempotency_key !== void 0) {
				const cached = this.idempotent.get(entry.idempotency_key);
				if (cached) cached.undone_revision = void 0;
			}
			this.past.push({
				document: deepClone(this.currentDoc),
				target_revision: priorRevision,
				changed_ids: deepClone(entry.changed_ids),
				idempotency_key: entry.idempotency_key
			});
			this.trimPast();
			this.currentDoc = next;
			this.revision = newRevision;
			return {
				ok: true,
				value: {
					revision: newRevision,
					changed_ids: deepClone(entry.changed_ids),
					undo_ref: entry.target_revision
				}
			};
		}
		restore(options) {
			const actor = deepClone(options.actor ?? this.defaultActor);
			const authErr = this.authorize(actor, "undo", [], void 0, "");
			if (authErr) return {
				ok: false,
				error: authErr
			};
			if (options.expected_revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision conflict: expected ${options.expected_revision}, current ${this.revision}`, {
					expected: options.expected_revision,
					current: this.revision
				})
			};
			if (this.currentDoc.manifest.revision !== this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision mismatch: document revision ${this.currentDoc.manifest.revision} does not match store revision ${this.revision}`, {
					expected: this.revision,
					current: this.currentDoc.manifest.revision
				})
			};
			if (options.target_revision === this.revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `Revision conflict: restore target ${options.target_revision} is the current revision`, {
					expected: options.target_revision,
					current: this.revision
				})
			};
			if (!Number.isSafeInteger(this.revision) || this.revision >= Number.MAX_SAFE_INTEGER) return {
				ok: false,
				error: commandError("VALIDATION", "Revision overflow")
			};
			const source = this.findHistorySnapshot(options.target_revision);
			if (!source) return {
				ok: false,
				error: commandError("NOTHING_TO_UNDO", `Nothing to restore for revision ${options.target_revision}`)
			};
			if (source.document.manifest.revision !== source.target_revision) return {
				ok: false,
				error: commandError("REVISION_CONFLICT", `History revision mismatch: expected ${source.target_revision}, found ${source.document.manifest.revision}`, {
					expected: source.target_revision,
					current: source.document.manifest.revision
				})
			};
			const newRevision = this.revision + 1;
			const next = deepClone(source.document);
			next.manifest.revision = newRevision;
			next.manifest.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			const validation = validateStrict(next);
			if (!validation.ok) return {
				ok: false,
				error: commandError("VALIDATION", validation.error.message, validation.error.details)
			};
			const priorRevision = this.revision;
			const diff = computePreviewDiff(this.currentDoc, next);
			const changedIds = [
				...diff.added_ids,
				...diff.removed_ids,
				...diff.modified_ids
			];
			this.updateDeletedIds(this.currentDoc, next);
			this.past.push({
				document: deepClone(this.currentDoc),
				target_revision: priorRevision,
				changed_ids: deepClone(changedIds)
			});
			this.trimPast();
			this.future = [];
			this.currentDoc = next;
			this.revision = newRevision;
			return {
				ok: true,
				value: {
					revision: newRevision,
					changed_ids: deepClone(changedIds),
					undo_ref: source.target_revision
				}
			};
		}
		trimPast() {
			this.past = this.maxHistoryEntries === 0 ? [] : this.past.slice(-this.maxHistoryEntries);
		}
		trimFuture() {
			this.future = this.maxHistoryEntries === 0 ? [] : this.future.slice(-this.maxHistoryEntries);
		}
		findHistorySnapshot(target) {
			for (let i = this.past.length - 1; i >= 0; i -= 1) {
				const entry = this.past[i];
				if (entry?.target_revision === target) return entry;
			}
			for (let i = this.future.length - 1; i >= 0; i -= 1) {
				const entry = this.future[i];
				if (entry?.target_revision === target) return entry;
			}
			return null;
		}
		authorize(actor, action, operations, approval, digest) {
			const decision = this.permissionHook({
				actor: deepClone(actor),
				action,
				document_id: deepClone(this.currentDoc.manifest.document_id),
				revision: this.revision,
				operations: deepClone(operations),
				target_ids: deepClone(collectTargetIds(operations)),
				approval: approval ? deepClone(approval) : void 0,
				operations_digest: digest
			});
			if (!decision.ok) return commandError("FORBIDDEN", decision.reason, {
				actorId: actor.id,
				action
			});
			return null;
		}
		stageBatch(operations) {
			const next = deepClone(this.currentDoc);
			const changedIds = [];
			const batchDeleted = new Set(this.deletedIds);
			for (const op of operations) {
				const opErr = this.applyOperation(next, op, changedIds, batchDeleted);
				if (opErr) return {
					ok: false,
					error: opErr
				};
			}
			const validation = validateStrict(next);
			if (!validation.ok) return {
				ok: false,
				error: commandError("VALIDATION", validation.error.message, validation.error.details)
			};
			return {
				ok: true,
				value: {
					next,
					changedIds
				}
			};
		}
		updateDeletedIds(prev, next) {
			const prevIds = collectAllNodeIds(prev);
			const nextIds = collectAllNodeIds(next);
			for (const id of prevIds) if (!nextIds.has(id)) this.deletedIds.add(id);
			for (const id of nextIds) this.deletedIds.delete(id);
		}
		applyOperation(doc, op, changedIds, batchDeleted) {
			switch (op.kind) {
				case "CreatePage": {
					const nameError = validatePageName(op.name);
					if (nameError) return commandError("VALIDATION", nameError, { id: op.id.value });
					if (idExistsInDocument(doc, op.id) || batchDeleted.has(op.id.value)) return commandError("VALIDATION", `Duplicate or deleted page id ${op.id.value}`, { id: op.id.value });
					doc.manifest.pages.push({
						id: deepClone(op.id),
						name: op.name.trim(),
						nodes: [],
						ordered_root_ids: []
					});
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "RenamePage": {
					const nameError = validatePageName(op.name);
					if (nameError) return commandError("VALIDATION", nameError, { id: op.id.value });
					const page = doc.manifest.pages.find((item) => item.id.value === op.id.value);
					if (!page) return commandError("NODE_NOT_FOUND", `Page ${op.id.value} not found`, { id: op.id.value });
					page.name = op.name.trim();
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "CreateNode": {
					if (idExistsInDocument(doc, op.node.id) || batchDeleted.has(op.node.id.value)) return commandError("VALIDATION", `Duplicate or deleted node id ${op.node.id.value}`, { id: op.node.id.value });
					const newNode = deepClone(op.node);
					if (newNode.parent_id !== null) {
						const loc = findNodeContainer(doc, newNode.parent_id);
						if (!loc) return commandError("NODE_NOT_FOUND", `Parent node ${newNode.parent_id.value} not found`, { id: newNode.parent_id.value });
						const lockErr = ensureUnlocked(doc, loc, newNode.parent_id);
						if (lockErr) return lockErr;
						getContainerNodes(doc, loc).push(newNode);
						const parent = findNodeInContainer(doc, loc, newNode.parent_id);
						if (parent && !parent.children.some((c) => c.value === newNode.id.value)) parent.children.push(deepClone(newNode.id));
					} else {
						if (doc.manifest.pages.length === 0) return commandError("VALIDATION", "Document has no pages");
						const pageIdx = op.page_id ? doc.manifest.pages.findIndex((p) => p.id.value === op.page_id.value) : 0;
						if (pageIdx < 0) return commandError("NODE_NOT_FOUND", `Page ${op.page_id.value} not found`, { id: op.page_id.value });
						const page = doc.manifest.pages[pageIdx];
						page.nodes.push(newNode);
						if (!page.ordered_root_ids.some((r) => r.value === newNode.id.value)) page.ordered_root_ids.push(deepClone(newNode.id));
					}
					changedIds.push(deepClone(newNode.id));
					return null;
				}
				case "UpdateNode": {
					const loc = findNodeContainer(doc, op.id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
					const lockErr = isUnlockOnlyPatch(op.patch) ? ensureAncestorsUnlocked(doc, loc, op.id) : ensureUnlocked(doc, loc, op.id);
					if (lockErr) return lockErr;
					applyNodePatchFields(findNodeInContainer(doc, loc, op.id), op.patch);
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "MoveNode": {
					if (op.index !== void 0 && (!Number.isInteger(op.index) || op.index < 0)) return commandError("VALIDATION", `Invalid move index ${op.index}`, { index: op.index });
					const srcLoc = findNodeContainer(doc, op.id);
					if (!srcLoc) return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
					const lockErr = ensureUnlocked(doc, srcLoc, op.id);
					if (lockErr) return lockErr;
					if (srcLoc.kind === "component" && doc.components[srcLoc.index].root_node_id.value === op.id.value) return commandError("VALIDATION", `Cannot move component root node ${op.id.value}`, { id: op.id.value });
					const oldParentId = findNodeInContainer(doc, srcLoc, op.id)?.parent_id ?? null;
					if (op.parent_id !== null) {
						if (op.parent_id.value === op.id.value) return commandError("VALIDATION", `Cannot move node ${op.id.value} into itself`, { id: op.id.value });
						const dstLoc = findNodeContainer(doc, op.parent_id);
						if (!dstLoc) return commandError("NODE_NOT_FOUND", `Target parent ${op.parent_id.value} not found`, { id: op.parent_id.value });
						const dstLockErr = ensureUnlocked(doc, dstLoc, op.parent_id);
						if (dstLockErr) return dstLockErr;
						if (srcLoc.kind === "page" && dstLoc.kind === "page" && srcLoc.index !== dstLoc.index) {
							if (isAncestorInContainer(doc, srcLoc, op.id, op.parent_id)) return commandError("VALIDATION", `Move would create hierarchy cycle`, { id: op.id.value });
							detachFromParentOrRoots(doc, srcLoc, op.id, oldParentId);
							const subtreeIds = collectSubtreeIds(doc, srcLoc, op.id);
							const subtreeSet = new Set(subtreeIds.map((s) => s.value));
							const srcPage = doc.manifest.pages[srcLoc.index];
							const dstPage = doc.manifest.pages[dstLoc.index];
							const movedNodes = [];
							const remaining = [];
							for (const n of srcPage.nodes) if (subtreeSet.has(n.id.value)) movedNodes.push(n);
							else remaining.push(n);
							srcPage.nodes = remaining;
							dstPage.nodes.push(...movedNodes);
							const movedNode = findNodeInContainer(doc, dstLoc, op.id);
							if (movedNode) movedNode.parent_id = deepClone(op.parent_id);
							insertChildAt(doc, dstLoc, op.parent_id, deepClone(op.id), op.index);
						} else if (srcLoc.kind === dstLoc.kind && srcLoc.index === dstLoc.index) {
							if (isAncestorInContainer(doc, dstLoc, op.id, op.parent_id)) return commandError("VALIDATION", `Move would create hierarchy cycle`, { id: op.id.value });
							detachFromParentOrRoots(doc, srcLoc, op.id, oldParentId);
							const node = findNodeInContainer(doc, srcLoc, op.id);
							if (node) node.parent_id = deepClone(op.parent_id);
							insertChildAt(doc, dstLoc, op.parent_id, deepClone(op.id), op.index);
						} else return commandError("VALIDATION", `Cannot move node ${op.id.value} across page/component boundary`, { id: op.id.value });
					} else {
						if (srcLoc.kind === "component") return commandError("VALIDATION", `Cannot move component node ${op.id.value} to page roots`, { id: op.id.value });
						detachFromParentOrRoots(doc, srcLoc, op.id, oldParentId);
						const node = findNodeInContainer(doc, srcLoc, op.id);
						if (node) node.parent_id = null;
						const page = doc.manifest.pages[srcLoc.index];
						const pos = op.index === void 0 ? page.ordered_root_ids.length : Math.min(op.index, page.ordered_root_ids.length);
						page.ordered_root_ids.splice(pos, 0, deepClone(op.id));
					}
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "DeleteNode": {
					const loc = findNodeContainer(doc, op.id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
					if (loc.kind === "component" && doc.components[loc.index].root_node_id.value === op.id.value) return commandError("VALIDATION", `Cannot delete component root node ${op.id.value}`, { id: op.id.value });
					const lockErr = ensureUnlocked(doc, loc, op.id);
					if (lockErr) return lockErr;
					const subtreeIds = collectSubtreeIds(doc, loc, op.id);
					for (const subId of subtreeIds) if (findNodeInContainer(doc, loc, subId)?.locked) return commandError("LOCKED", `Subtree node ${subId.value} is locked`, { id: subId.value });
					const parentId = findNodeInContainer(doc, loc, op.id)?.parent_id ?? null;
					detachFromParentOrRoots(doc, loc, op.id, parentId);
					const subtreeSet = new Set(subtreeIds.map((s) => s.value));
					if (loc.kind === "page") doc.manifest.pages[loc.index].nodes = doc.manifest.pages[loc.index].nodes.filter((n) => !subtreeSet.has(n.id.value));
					else doc.components[loc.index].nodes = doc.components[loc.index].nodes.filter((n) => !subtreeSet.has(n.id.value));
					for (const deletedId of subtreeIds) {
						batchDeleted.add(deletedId.value);
						changedIds.push(deepClone(deletedId));
					}
					return null;
				}
				case "SetLayout": {
					const loc = findNodeContainer(doc, op.id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
					const lockErr = ensureUnlocked(doc, loc, op.id);
					if (lockErr) return lockErr;
					const node = findNodeInContainer(doc, loc, op.id);
					node.layout = deepClone(op.layout);
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "SetStyle": {
					const loc = findNodeContainer(doc, op.id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.id.value} not found`, { id: op.id.value });
					const lockErr = ensureUnlocked(doc, loc, op.id);
					if (lockErr) return lockErr;
					const node = findNodeInContainer(doc, loc, op.id);
					node.paint = deepClone(op.paint);
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "CreateToken": {
					if (idExistsInDocument(doc, op.token.id)) return commandError("VALIDATION", `Duplicate token id ${op.token.id.value}`, { id: op.token.id.value });
					const nextToken = deepClone(op.token);
					doc.tokens.push(nextToken);
					changedIds.push(deepClone(nextToken.id));
					return null;
				}
				case "UpdateToken": {
					const token = doc.tokens.find((t) => t.id.value === op.id.value);
					if (!token) return commandError("TOKEN_NOT_FOUND", `Token ${op.id.value} not found`, { id: op.id.value });
					const patch = deepClone(op.patch);
					if (patch.name !== void 0) token.name = patch.name;
					if (patch.value !== void 0) token.value = patch.value;
					if (patch.alias !== void 0) token.alias = patch.alias;
					if (patch.modes !== void 0) {
						if (patch.modes === null || patch.modes.light === void 0 && patch.modes.dark === void 0) delete token.modes;
						else token.modes = patch.modes;
					}
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "DeleteToken": {
					const index = doc.tokens.findIndex((t) => t.id.value === op.id.value);
					if (index < 0) return commandError("TOKEN_NOT_FOUND", `Token ${op.id.value} not found`, { id: op.id.value });
					doc.tokens.splice(index, 1);
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "SetArtworkTheme":
					doc.manifest.artwork_theme = op.theme;
					changedIds.push(deepClone(doc.manifest.document_id));
					return null;
				case "BindToken": {
					const loc = findNodeContainer(doc, op.node_id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.node_id.value} not found`, { id: op.node_id.value });
					const lockErr = ensureUnlocked(doc, loc, op.node_id);
					if (lockErr) return lockErr;
					const node = findNodeInContainer(doc, loc, op.node_id);
					if (op.token_id !== null) {
						const targetToken = doc.tokens.find((t) => t.id.value === op.token_id.value);
						if (!targetToken) return commandError("TOKEN_NOT_FOUND", `Token ${op.token_id.value} not found`, { id: op.token_id.value });
						const expectedKind = expectedKindForBindingProperty(op.property);
						if (targetToken.kind.kind !== expectedKind) return commandError("VALIDATION", `Property '${op.property}' requires ${expectedKind} token, got ${targetToken.kind.kind}`, {
							tokenId: op.token_id.value,
							property: op.property
						});
					}
					if (op.override_key && op.override_key.trim().length > 0) {
						const key = op.override_key.trim();
						if (node.kind === "instance" && op.token_id !== null) {
							if (!node.component_ref) return commandError("MISSING_SOURCE", `Instance ${op.node_id.value} has no component_ref source`, { id: op.node_id.value });
							const comp = doc.components.find((c) => c.id.value === node.component_ref.value);
							if (!comp) return commandError("MISSING_SOURCE", `Component ${node.component_ref.value} not found`, { id: node.component_ref.value });
							const check = validateOverrideEntry(comp, key, { token_id: op.token_id.value }, doc.tokens);
							if (!check.ok) return commandError("INVALID_OVERRIDE", check.error, {
								instanceId: op.node_id.value,
								key
							});
						}
						if (op.token_id === null) delete node.overrides[key];
						else node.overrides[key] = { token_id: op.token_id.value };
					} else {
						const bindings = { ...node.token_bindings ?? {} };
						if (op.token_id === null) delete bindings[op.property];
						else bindings[op.property] = deepClone(op.token_id);
						if (!bindings.fill && !bindings.typography && !bindings.gap && !bindings.padding && !bindings.radius) delete node.token_bindings;
						else node.token_bindings = bindings;
					}
					changedIds.push(deepClone(op.node_id));
					return null;
				}
				case "CreateComponent":
					if (idExistsInDocument(doc, op.component.id) || batchDeleted.has(op.component.id.value)) return commandError("VALIDATION", `Duplicate component id ${op.component.id.value}`, { id: op.component.id.value });
					for (const n of op.component.nodes) if (idExistsInDocument(doc, n.id) || batchDeleted.has(n.id.value)) return commandError("VALIDATION", `Duplicate node id ${n.id.value}`, { id: n.id.value });
					doc.components.push(deepClone(op.component));
					changedIds.push(deepClone(op.component.id));
					return null;
				case "UpdateComponent": {
					const comp = doc.components.find((c) => c.id.value === op.id.value);
					if (!comp) return commandError("COMPONENT_NOT_FOUND", `Component ${op.id.value} not found`, { id: op.id.value });
					const patch = deepClone(op.patch);
					if (patch.name !== void 0) comp.name = patch.name;
					if (patch.group !== void 0) {
						if (patch.group === null) delete comp.group;
						else comp.group = patch.group;
					}
					if (patch.overrides_whitelist !== void 0) comp.overrides_whitelist = patch.overrides_whitelist;
					if (patch.variant_axes !== void 0) {
						if (patch.variant_axes === null) delete comp.variant_axes;
						else comp.variant_axes = patch.variant_axes;
					}
					if (patch.variants !== void 0) {
						if (patch.variants === null) delete comp.variants;
						else comp.variants = patch.variants;
					}
					if (patch.node_patches !== void 0) for (const np of patch.node_patches) {
						const targetNode = comp.nodes.find((n) => n.id.value === np.id.value);
						if (!targetNode) return commandError("NODE_NOT_FOUND", `Component node ${np.id.value} not found`, { id: np.id.value });
						applyNodePatchFields(targetNode, np.patch);
						changedIds.push(deepClone(np.id));
					}
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "DeleteComponent": {
					const compIdx = doc.components.findIndex((c) => c.id.value === op.id.value);
					if (compIdx < 0) return commandError("COMPONENT_NOT_FOUND", `Component ${op.id.value} not found`, { id: op.id.value });
					if (op.detach_instances) {
						const instanceIds = [];
						for (const page of doc.manifest.pages) for (const n of page.nodes) if (n.kind === "instance" && n.component_ref?.value === op.id.value) instanceIds.push(deepClone(n.id));
						for (const instId of instanceIds) {
							const detErr = detachInstanceInDoc(doc, instId, changedIds, batchDeleted);
							if (detErr) return detErr;
						}
					}
					const [removed] = doc.components.splice(compIdx, 1);
					for (const n of removed.nodes) batchDeleted.add(n.id.value);
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "CreateInstance": {
					if (idExistsInDocument(doc, op.id) || batchDeleted.has(op.id.value)) return commandError("VALIDATION", `Duplicate or deleted node id ${op.id.value}`, { id: op.id.value });
					const component = doc.components.find((c) => c.id.value === op.component_id.value);
					if (!component) return commandError("COMPONENT_NOT_FOUND", `Component ${op.component_id.value} not found`, { id: op.component_id.value });
					const rootTpl = component.nodes.find((n) => n.id.value === component.root_node_id.value);
					if (!rootTpl) return commandError("VALIDATION", `Component ${component.id.value} missing root template node ${component.root_node_id.value}`);
					const variantRes = validateVariantSelection(component, op.variant ?? {});
					if (!variantRes.ok) return commandError("INVALID_VARIANT", variantRes.error, {
						componentId: component.id.value,
						instanceId: op.id.value
					});
					const effectiveOverrides = deepClone(op.overrides ?? {});
					for (const [k, v] of Object.entries(effectiveOverrides)) {
						const ovCheck = validateOverrideEntry(component, k, v, doc.tokens);
						if (!ovCheck.ok) return commandError("INVALID_OVERRIDE", ovCheck.error, {
							componentId: component.id.value,
							instanceId: op.id.value,
							key: k
						});
					}
					const instNode = {
						id: deepClone(op.id),
						kind: "instance",
						name: op.name ?? `${component.name} Instance`,
						parent_id: op.parent_id ? deepClone(op.parent_id) : null,
						children: [],
						visible: true,
						locked: false,
						geometry: deepClone(op.geometry ?? rootTpl.geometry),
						layout: { kind: "none" },
						size_mode: [...rootTpl.size_mode],
						min: [...rootTpl.min],
						max: [...rootTpl.max],
						paint: { kind: "none" },
						asset_ref: null,
						component_ref: deepClone(op.component_id),
						overrides: effectiveOverrides,
						semantic_role: rootTpl.semantic_role,
						...Object.keys(variantRes.value).length > 0 ? { variant: variantRes.value } : {}
					};
					if (op.parent_id !== void 0 && op.parent_id !== null) {
						const loc = findNodeContainer(doc, op.parent_id);
						if (!loc) return commandError("NODE_NOT_FOUND", `Parent node ${op.parent_id.value} not found`, { id: op.parent_id.value });
						const lockErr = ensureUnlocked(doc, loc, op.parent_id);
						if (lockErr) return lockErr;
						getContainerNodes(doc, loc).push(instNode);
						const parent = findNodeInContainer(doc, loc, op.parent_id);
						if (parent && !parent.children.some((c) => c.value === op.id.value)) parent.children.push(deepClone(op.id));
					} else {
						if (doc.manifest.pages.length === 0) return commandError("VALIDATION", "Document has no pages");
						const pageIdx = op.page_id ? doc.manifest.pages.findIndex((p) => p.id.value === op.page_id.value) : 0;
						if (pageIdx < 0) return commandError("NODE_NOT_FOUND", `Page ${op.page_id.value} not found`, { id: op.page_id.value });
						const page = doc.manifest.pages[pageIdx];
						page.nodes.push(instNode);
						if (!page.ordered_root_ids.some((r) => r.value === op.id.value)) page.ordered_root_ids.push(deepClone(op.id));
					}
					changedIds.push(deepClone(op.id));
					return null;
				}
				case "SetOverride": {
					const loc = findNodeContainer(doc, op.instance_id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, { id: op.instance_id.value });
					const lockErr = ensureUnlocked(doc, loc, op.instance_id);
					if (lockErr) return lockErr;
					const node = findNodeInContainer(doc, loc, op.instance_id);
					if (node.kind !== "instance") return commandError("INVALID_OVERRIDE", `Node ${op.instance_id.value} is not a component instance`);
					if (!node.component_ref) return commandError("MISSING_SOURCE", `Instance ${op.instance_id.value} has no component_ref source`, { id: op.instance_id.value });
					const comp = doc.components.find((c) => c.id.value === node.component_ref.value);
					if (!comp) return commandError("MISSING_SOURCE", `Component ${node.component_ref.value} not found`, { id: node.component_ref.value });
					const check = validateOverrideEntry(comp, op.key, op.value, doc.tokens);
					if (!check.ok) return commandError("INVALID_OVERRIDE", check.error, {
						instanceId: op.instance_id.value,
						key: op.key
					});
					node.overrides[op.key] = deepClone(op.value);
					changedIds.push(deepClone(op.instance_id));
					return null;
				}
				case "ResetOverride": {
					const loc = findNodeContainer(doc, op.instance_id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, { id: op.instance_id.value });
					const lockErr = ensureUnlocked(doc, loc, op.instance_id);
					if (lockErr) return lockErr;
					const node = findNodeInContainer(doc, loc, op.instance_id);
					if (node.kind !== "instance") return commandError("INVALID_OVERRIDE", `Node ${op.instance_id.value} is not a component instance`);
					if (op.key !== void 0 && op.key !== null) delete node.overrides[op.key];
					else node.overrides = {};
					changedIds.push(deepClone(op.instance_id));
					return null;
				}
				case "SetInstanceVariant": {
					const loc = findNodeContainer(doc, op.instance_id);
					if (!loc) return commandError("NODE_NOT_FOUND", `Node ${op.instance_id.value} not found`, { id: op.instance_id.value });
					const lockErr = ensureUnlocked(doc, loc, op.instance_id);
					if (lockErr) return lockErr;
					const node = findNodeInContainer(doc, loc, op.instance_id);
					if (node.kind !== "instance") return commandError("INVALID_VARIANT", `Node ${op.instance_id.value} is not a component instance`);
					if (!node.component_ref) return commandError("MISSING_SOURCE", `Instance ${op.instance_id.value} has no component_ref source`, { id: op.instance_id.value });
					const comp = doc.components.find((c) => c.id.value === node.component_ref.value);
					if (!comp) return commandError("MISSING_SOURCE", `Component ${node.component_ref.value} not found`, { id: node.component_ref.value });
					const validated = validateVariantSelection(comp, {
						...node.variant ?? {},
						...op.variant
					});
					if (!validated.ok) return commandError("INVALID_VARIANT", validated.error, {
						instanceId: op.instance_id.value,
						componentId: comp.id.value
					});
					if (Object.keys(validated.value).length === 0) delete node.variant;
					else node.variant = validated.value;
					changedIds.push(deepClone(op.instance_id));
					return null;
				}
				case "DetachInstance": return detachInstanceInDoc(doc, op.instance_id, changedIds, batchDeleted);
			}
		}
	};
}));
// packages/core/src/dtcg.ts
var init_dtcg = __esmMin((() => {
	init_src$7();
	init_tokens();
}));
// packages/core/src/layout.ts
function checkNonNegativeScalar(label, value) {
	if (!Number.isFinite(value)) return `${label} must be a finite number.`;
	if (value < 0) return `${label} cannot be negative.`;
	if (value > 1e9) return `${label} exceeds the coordinate limit (${MAX_COORDINATE}).`;
	return null;
}
/** Validate a Layout value before constructing a SetLayout or UpdateNode command. */
function validateLayoutInput(layout) {
	if (layout.kind === "none") return null;
	if (layout.kind !== "row" && layout.kind !== "column" && layout.kind !== "wrap" && layout.kind !== "grid") return `Unsupported layout kind "${String(layout.kind)}".`;
	const gapErr = checkNonNegativeScalar("layout.gap", layout.gap);
	if (gapErr) return gapErr;
	if (layout.kind === "wrap" || layout.kind === "grid") {
		const rowGapErr = checkNonNegativeScalar("layout.row_gap", layout.row_gap);
		if (rowGapErr) return rowGapErr;
	}
	if (layout.kind === "grid") {
		if (!Number.isFinite(layout.columns) || !Number.isInteger(layout.columns) || layout.columns < 1 || layout.columns > 12) return `layout.columns must be an integer between 1 and 12.`;
	}
	if (!VALID_ALIGNMENTS$1.has(layout.align)) return `Invalid layout alignment "${String(layout.align)}".`;
	const padding = layout.padding;
	for (const side of [
		"top",
		"right",
		"bottom",
		"left"
	]) {
		const padErr = checkNonNegativeScalar(`layout.padding.${side}`, padding[side]);
		if (padErr) return padErr;
	}
	return null;
}
/** Validate size_mode, min, and max bounds (checking min <= max against current node state). */
function validateSizingInput(input, current) {
	if (input.size_mode !== void 0) {
		if (!Array.isArray(input.size_mode) || input.size_mode.length !== 2 || !VALID_SIZE_MODES$1.has(input.size_mode[0]) || !VALID_SIZE_MODES$1.has(input.size_mode[1])) return "size_mode must be a [fixed|fill|hug, fixed|fill|hug] tuple.";
	}
	if (input.min !== void 0) {
		if (!Array.isArray(input.min) || input.min.length !== 2) return "min must be a [width, height] tuple.";
		const errW = checkNonNegativeScalar("min[0]", input.min[0]);
		if (errW) return errW;
		const errH = checkNonNegativeScalar("min[1]", input.min[1]);
		if (errH) return errH;
	}
	if (input.max !== void 0) {
		if (!Array.isArray(input.max) || input.max.length !== 2) return "max must be a [width, height] tuple.";
		const errW = checkNonNegativeScalar("max[0]", input.max[0]);
		if (errW) return errW;
		const errH = checkNonNegativeScalar("max[1]", input.max[1]);
		if (errH) return errH;
	}
	const effectiveMin = input.min ?? current?.min ?? [0, 0];
	const effectiveMax = input.max ?? current?.max ?? [1e9, 1e9];
	if (effectiveMin[0] > effectiveMax[0]) return `Impossible width constraint: min (${effectiveMin[0]}) exceeds max (${effectiveMax[0]}).`;
	if (effectiveMin[1] > effectiveMax[1]) return `Impossible height constraint: min (${effectiveMin[1]}) exceeds max (${effectiveMax[1]}).`;
	return null;
}
/**
* Analyze a node for impossible auto-layout constraints and overflow diagnostics.
* Uses projected scene boxes when available, falling back to authored geometry.
*/
function analyzeNodeLayoutDiagnostics(document, pageId, nodeId, projectedBoxes) {
	const page = document.manifest.pages.find((p) => p.id.value === pageId);
	if (!page) return [];
	const byId = new Map(page.nodes.map((n) => [n.id.value, n]));
	const node = byId.get(nodeId);
	if (!node) return [];
	const boxMap = /* @__PURE__ */ new Map();
	if (projectedBoxes) for (const box of projectedBoxes) boxMap.set(box.id, box);
	const boxOf = (target) => {
		const projected = boxMap.get(target.id.value);
		if (projected) return projected;
		return {
			id: target.id.value,
			x: target.geometry.x,
			y: target.geometry.y,
			width: target.geometry.width,
			height: target.geometry.height
		};
	};
	const diagnostics = [];
	if (node.min[0] > node.max[0] || node.min[1] > node.max[1]) diagnostics.push({
		code: "INVALID_CONSTRAINT",
		nodeId,
		message: `min (${node.min[0]}×${node.min[1]}) przekracza max (${node.max[0]}×${node.max[1]}).`
	});
	if (node.parent_id) {
		const parent = byId.get(node.parent_id.value);
		if (parent && parent.layout.kind !== "none") {
			if (node.size_mode[0] === "fill" && parent.size_mode[0] === "hug" && node.min[0] === 0) diagnostics.push({
				code: "FILL_IN_HUG_PARENT",
				nodeId,
				message: "Tryb Fill (szerokość) wewnątrz rodzica Hug może skurczyć warstwę do 0 px bez Min W."
			});
			if (node.size_mode[1] === "fill" && parent.size_mode[1] === "hug" && node.min[1] === 0) diagnostics.push({
				code: "FILL_IN_HUG_PARENT",
				nodeId,
				message: "Tryb Fill (wysokość) wewnątrz rodzica Hug może skurczyć warstwę do 0 px bez Min H."
			});
			if (node.size_mode[0] === "fill" && node.min[0] === 0 && hasHugAncestorWithFillChain(byId, node.parent_id.value, 0)) diagnostics.push({
				code: "FILL_IN_HUG_PARENT",
				nodeId,
				message: "Tryb Fill (szerokość) w łańcuchu Fill wewnątrz przodka Hug może skurczyć warstwę do 0 px bez Min W."
			});
			if (node.size_mode[1] === "fill" && node.min[1] === 0 && hasHugAncestorWithFillChain(byId, node.parent_id.value, 1)) diagnostics.push({
				code: "FILL_IN_HUG_PARENT",
				nodeId,
				message: "Tryb Fill (wysokość) w łańcuchu Fill wewnątrz przodka Hug może skurczyć warstwę do 0 px bez Min H."
			});
		}
	}
	const layout = resolveNodeLayout(document, node, effectiveArtworkTheme(document));
	const nodeBox = boxOf(node);
	if (layout.kind === "none") {
		let overflowX = false;
		let overflowY = false;
		for (const childId of node.children) {
			const child = byId.get(childId.value);
			if (!child) continue;
			const cBox = boxOf(child);
			const relX = boxMap.has(child.id.value) && boxMap.has(node.id.value) ? cBox.x - nodeBox.x : child.geometry.x;
			const relY = boxMap.has(child.id.value) && boxMap.has(node.id.value) ? cBox.y - nodeBox.y : child.geometry.y;
			if (relX < -.01 || relX + cBox.width > nodeBox.width + .01) overflowX = true;
			if (relY < -.01 || relY + cBox.height > nodeBox.height + .01) overflowY = true;
		}
		pushOverflowDiagnostic(diagnostics, nodeId, overflowX, overflowY);
		return diagnostics;
	}
	const padH = layout.padding.left + layout.padding.right;
	const padV = layout.padding.top + layout.padding.bottom;
	if (padH > nodeBox.width + .01 || padV > nodeBox.height + .01) diagnostics.push({
		code: "PADDING_EXCEEDS_SIZE",
		nodeId,
		message: `Padding (${padH}×${padV} px) przekracza rozmiar kontenera (${Math.round(nodeBox.width)}×${Math.round(nodeBox.height)} px).`
	});
	const children = node.children.map((cid) => byId.get(cid.value)).filter((child) => child !== void 0);
	const gapTotal = layout.gap * Math.max(0, children.length - 1);
	if (layout.kind === "row") {
		const minMain = children.reduce((acc, c) => acc + (c.size_mode[0] === "fixed" ? c.geometry.width : c.min[0]), 0) + gapTotal;
		if (minMain + padH > node.max[0] + .01) diagnostics.push({
			code: "CHILD_MIN_EXCEEDS_CONTAINER",
			nodeId,
			message: `Suma minimalnych szerokości dzieci i odstępów (${Math.round(minMain + padH)} px) przekracza Max W (${node.max[0]} px).`
		});
		const contentW = children.reduce((acc, c) => acc + boxOf(c).width, 0) + gapTotal;
		const maxChildH = children.reduce((acc, c) => Math.max(acc, boxOf(c).height), 0);
		const innerW = nodeBox.width - padH;
		const innerH = nodeBox.height - padV;
		pushOverflowDiagnostic(diagnostics, nodeId, contentW > innerW + .01, maxChildH > innerH + .01);
	} else if (layout.kind === "column") {
		const minMain = children.reduce((acc, c) => acc + (c.size_mode[1] === "fixed" ? c.geometry.height : c.min[1]), 0) + gapTotal;
		if (minMain + padV > node.max[1] + .01) diagnostics.push({
			code: "CHILD_MIN_EXCEEDS_CONTAINER",
			nodeId,
			message: `Suma minimalnych wysokości dzieci i odstępów (${Math.round(minMain + padV)} px) przekracza Max H (${node.max[1]} px).`
		});
		const maxChildW = children.reduce((acc, c) => Math.max(acc, boxOf(c).width), 0);
		const contentH = children.reduce((acc, c) => acc + boxOf(c).height, 0) + gapTotal;
		const innerW = nodeBox.width - padH;
		const innerH = nodeBox.height - padV;
		pushOverflowDiagnostic(diagnostics, nodeId, maxChildW > innerW + .01, contentH > innerH + .01);
	} else {
		const maxChildMinW = children.reduce((acc, c) => Math.max(acc, c.size_mode[0] === "fixed" ? c.geometry.width : c.min[0]), 0);
		if (layout.kind === "wrap") {
			if (maxChildMinW + padH > node.max[0] + .01) diagnostics.push({
				code: "CHILD_MIN_EXCEEDS_CONTAINER",
				nodeId,
				message: `Minimalna szerokość dziecka (${Math.round(maxChildMinW + padH)} px) przekracza Max W (${node.max[0]} px).`
			});
		} else {
			const gridMinColsGap = layout.gap * Math.max(0, layout.columns - 1);
			if (children.length > 0 && padH + gridMinColsGap > node.max[0] + .01) diagnostics.push({
				code: "CHILD_MIN_EXCEEDS_CONTAINER",
				nodeId,
				message: `Suma odstępów kolumn i paddingu (${Math.round(padH + gridMinColsGap)} px) przekracza Max W (${node.max[0]} px).`
			});
			else if (maxChildMinW + padH > node.max[0] + .01) diagnostics.push({
				code: "CHILD_MIN_EXCEEDS_CONTAINER",
				nodeId,
				message: `Minimalna szerokość dziecka (${Math.round(maxChildMinW + padH)} px) przekracza Max W (${node.max[0]} px).`
			});
		}
		const innerL = layout.padding.left;
		const innerT = layout.padding.top;
		const innerR = nodeBox.width - layout.padding.right;
		const innerB = nodeBox.height - layout.padding.bottom;
		if (boxMap.has(node.id.value) && children.every((c) => boxMap.has(c.id.value))) {
			let overflowX = false;
			let overflowY = false;
			for (const child of children) {
				const cBox = boxOf(child);
				const relX = cBox.x - nodeBox.x;
				const relY = cBox.y - nodeBox.y;
				if (relX < innerL - .01 || relX + cBox.width > innerR + .01) overflowX = true;
				if (relY < innerT - .01 || relY + cBox.height > innerB + .01) overflowY = true;
			}
			pushOverflowDiagnostic(diagnostics, nodeId, overflowX, overflowY);
		} else {
			const innerW = Math.max(0, nodeBox.width - padH);
			const innerH = Math.max(0, nodeBox.height - padV);
			if (layout.kind === "wrap") {
				let usedW = 0;
				let lineH = 0;
				let totalH = 0;
				let lineItems = 0;
				let maxChildW = 0;
				for (const child of children) {
					const cb = boxOf(child);
					maxChildW = Math.max(maxChildW, cb.width);
					const gapBefore = lineItems === 0 ? 0 : layout.gap;
					if (lineItems > 0 && usedW + gapBefore + cb.width > innerW + .01) {
						totalH += (totalH > 0 ? layout.row_gap : 0) + lineH;
						usedW = cb.width;
						lineH = cb.height;
						lineItems = 1;
					} else {
						usedW += gapBefore + cb.width;
						lineH = Math.max(lineH, cb.height);
						lineItems += 1;
					}
				}
				if (lineItems > 0) totalH += (totalH > 0 ? layout.row_gap : 0) + lineH;
				pushOverflowDiagnostic(diagnostics, nodeId, maxChildW > innerW + .01, totalH > innerH + .01);
			} else {
				const cols = Math.max(1, layout.columns);
				const track = Math.max(0, (innerW - layout.gap * Math.max(0, cols - 1)) / cols);
				let overflowX = false;
				let totalH = 0;
				const rows = Math.ceil(children.length / cols);
				for (let r = 0; r < rows; r++) {
					let rowH = 0;
					for (let c = 0; c < cols; c++) {
						const idx = r * cols + c;
						if (idx >= children.length) break;
						const cb = boxOf(children[idx]);
						if (c * (track + layout.gap) + (layout.align === "justify" ? track : cb.width) > innerW + .01) overflowX = true;
						rowH = Math.max(rowH, cb.height);
					}
					totalH += (r > 0 ? layout.row_gap : 0) + rowH;
				}
				pushOverflowDiagnostic(diagnostics, nodeId, overflowX, totalH > innerH + .01);
			}
		}
	}
	return diagnostics;
}
function pushOverflowDiagnostic(diagnostics, nodeId, horizontal, vertical) {
	if (horizontal && vertical) diagnostics.push({
		code: "OVERFLOW_BOTH",
		nodeId,
		message: "Przepełnienie (overflow) poziome i pionowe: zawartość przekracza granice kontenera."
	});
	else if (horizontal) diagnostics.push({
		code: "OVERFLOW_HORIZONTAL",
		nodeId,
		message: "Przepełnienie (overflow) poziome: zawartość przekracza dostępną szerokość."
	});
	else if (vertical) diagnostics.push({
		code: "OVERFLOW_VERTICAL",
		nodeId,
		message: "Przepełnienie (overflow) pionowe: zawartość przekracza dostępną wysokość."
	});
}
/** Walk up the ancestor chain: return true if any ancestor is hug-sized on `axis`
* and all intermediate nodes between the starting parent and that ancestor are
* fill-sized on `axis`. */
function hasHugAncestorWithFillChain(byId, startParentId, axis) {
	let current = byId.get(startParentId);
	while (current) {
		if (current.size_mode[axis] === "hug") return true;
		if (current.size_mode[axis] !== "fill") return false;
		if (!current.parent_id) return false;
		current = byId.get(current.parent_id.value);
	}
	return false;
}
var VALID_SIZE_MODES$1, VALID_ALIGNMENTS$1;
var init_layout = __esmMin((() => {
	init_src$7();
	init_tokens();
	VALID_SIZE_MODES$1 = /* @__PURE__ */ new Set([
		"fixed",
		"fill",
		"hug"
	]);
	VALID_ALIGNMENTS$1 = /* @__PURE__ */ new Set([
		"start",
		"center",
		"end",
		"justify"
	]);
}));
var init_image = __esmMin((() => {
	new Uint8Array([
		137,
		80,
		78,
		71,
		13,
		10,
		26,
		10
	]);
	new Uint8Array([
		255,
		216,
		255
	]);
}));
// packages/core/src/index.ts
function isValidId(value) {
	return value.length > 0 && value.length <= 128;
}
function fail(code, message, details) {
	return new ValidationError(code, message, details);
}
function isPlainObject(v) {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isFiniteNumber(v) {
	return typeof v === "number" && Number.isFinite(v);
}
function utf8ByteLength(text) {
	let bytes = 0;
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);
		if (code <= 127) bytes += 1;
		else if (code <= 2047) bytes += 2;
		else if (code >= 55296 && code <= 56319) {
			if (i + 1 < text.length) {
				const next = text.charCodeAt(i + 1);
				if (next >= 56320 && next <= 57343) {
					bytes += 4;
					i++;
					continue;
				}
			}
			bytes += 3;
		} else bytes += 3;
	}
	return bytes;
}
function checkIdShape(v, context) {
	if (!isPlainObject(v) || typeof v.value !== "string") return fail("INVALID_TYPE", `Expected Id object at ${context}`, { context });
	if (!isValidId(v.value)) return fail("INVALID_ID", `Invalid id "${v.value}" at ${context}`, {
		context,
		id: v.value
	});
	return null;
}
function validateNodeStructure(raw, context) {
	if (!isPlainObject(raw)) return fail("INVALID_TYPE", `Node at ${context} must be an object`, { context });
	const idErr = checkIdShape(raw.id, `${context}.id`);
	if (idErr) return idErr;
	if (typeof raw.kind !== "string" || !VALID_NODE_KINDS.has(raw.kind)) return fail("INVALID_TYPE", `Invalid node kind at ${context}.kind`, { context });
	if (typeof raw.name !== "string") return fail("INVALID_TYPE", `Expected string at ${context}.name`, { context });
	if (raw.parent_id !== null) {
		const pErr = checkIdShape(raw.parent_id, `${context}.parent_id`);
		if (pErr) return pErr;
	}
	if (!Array.isArray(raw.children)) return fail("INVALID_TYPE", `Expected array at ${context}.children`, { context });
	for (let i = 0; i < raw.children.length; i++) {
		const cErr = checkIdShape(raw.children[i], `${context}.children[${i}]`);
		if (cErr) return cErr;
	}
	if (typeof raw.visible !== "boolean" || typeof raw.locked !== "boolean") return fail("INVALID_TYPE", `Expected boolean visible/locked at ${context}`, { context });
	if (!isPlainObject(raw.geometry)) return fail("INVALID_TYPE", `Expected object at ${context}.geometry`, { context });
	for (const field of [
		"x",
		"y",
		"width",
		"height",
		"rotation"
	]) if (typeof raw.geometry[field] !== "number") return fail("INVALID_TYPE", `Expected number at ${context}.geometry.${field}`, { context });
	if (!isPlainObject(raw.layout) || typeof raw.layout.kind !== "string") return fail("INVALID_TYPE", `Expected layout object at ${context}.layout`, { context });
	if (raw.layout.kind === "row" || raw.layout.kind === "column" || raw.layout.kind === "wrap" || raw.layout.kind === "grid") {
		if (typeof raw.layout.gap !== "number") return fail("INVALID_TYPE", `Expected number at ${context}.layout.gap`, { context });
		if ((raw.layout.kind === "wrap" || raw.layout.kind === "grid") && typeof raw.layout.row_gap !== "number") return fail("INVALID_TYPE", `Expected number at ${context}.layout.row_gap`, { context });
		if (raw.layout.kind === "grid" && typeof raw.layout.columns !== "number") return fail("INVALID_TYPE", `Expected number at ${context}.layout.columns`, { context });
		if (typeof raw.layout.align !== "string" || !VALID_ALIGNMENTS.has(raw.layout.align)) return fail("INVALID_TYPE", `Invalid alignment at ${context}.layout.align`, { context });
		if (!isPlainObject(raw.layout.padding)) return fail("INVALID_TYPE", `Expected padding object at ${context}.layout.padding`, { context });
		for (const side of [
			"top",
			"right",
			"bottom",
			"left"
		]) if (typeof raw.layout.padding[side] !== "number") return fail("INVALID_TYPE", `Expected number at ${context}.layout.padding.${side}`, { context });
	} else if (raw.layout.kind !== "none") return fail("INVALID_TYPE", `Invalid layout kind at ${context}.layout.kind`, { context });
	if (!Array.isArray(raw.size_mode) || raw.size_mode.length !== 2 || typeof raw.size_mode[0] !== "string" || typeof raw.size_mode[1] !== "string" || !VALID_SIZE_MODES.has(raw.size_mode[0]) || !VALID_SIZE_MODES.has(raw.size_mode[1])) return fail("INVALID_TYPE", `Invalid size_mode at ${context}.size_mode`, { context });
	for (const boundField of ["min", "max"]) {
		const arr = raw[boundField];
		if (!Array.isArray(arr) || arr.length !== 2 || typeof arr[0] !== "number" || typeof arr[1] !== "number") return fail("INVALID_TYPE", `Invalid ${boundField} tuple at ${context}.${boundField}`, { context });
	}
	if (!isPlainObject(raw.paint) || typeof raw.paint.kind !== "string") return fail("INVALID_TYPE", `Expected paint object at ${context}.paint`, { context });
	if (raw.paint.kind === "solid") {
		for (const ch of [
			"r",
			"g",
			"b",
			"a"
		]) if (typeof raw.paint[ch] !== "number") return fail("INVALID_TYPE", `Expected number at ${context}.paint.${ch}`, { context });
	} else if (raw.paint.kind !== "none") return fail("INVALID_TYPE", `Invalid paint kind at ${context}.paint.kind`, { context });
	if (raw.asset_ref !== null && typeof raw.asset_ref !== "string") return fail("INVALID_TYPE", `Invalid asset_ref at ${context}.asset_ref`, { context });
	if (raw.component_ref !== null) {
		const compRefErr = checkIdShape(raw.component_ref, `${context}.component_ref`);
		if (compRefErr) return compRefErr;
	}
	if (!isPlainObject(raw.overrides)) return fail("INVALID_TYPE", `Expected object at ${context}.overrides`, { context });
	if (raw.semantic_role !== null && typeof raw.semantic_role !== "string") return fail("INVALID_TYPE", `Invalid semantic_role at ${context}.semantic_role`, { context });
	if (raw.text != null) {
		const textErr = validateTextBody(raw.text, context);
		if (textErr) return textErr;
	}
	if (raw.token_bindings != null) {
		if (!isPlainObject(raw.token_bindings)) return fail("INVALID_TYPE", `Expected object at ${context}.token_bindings`, { context });
		for (const key of Object.keys(raw.token_bindings)) {
			if (key !== "fill" && key !== "typography" && key !== "gap" && key !== "padding" && key !== "radius") return fail("INVALID_TYPE", `Unexpected key '${key}' at ${context}.token_bindings`, { context });
			const val = raw.token_bindings[key];
			if (val != null) {
				const idErr = checkIdShape(val, `${context}.token_bindings.${key}`);
				if (idErr) return idErr;
			}
		}
	}
	if (raw.variant != null) {
		if (!isPlainObject(raw.variant)) return fail("INVALID_TYPE", `Expected object at ${context}.variant`, { context });
		for (const [k, v] of Object.entries(raw.variant)) if (typeof v !== "string") return fail("INVALID_TYPE", `Expected string at ${context}.variant.${k}`, { context });
	}
	return null;
}
function validateTextBody(raw, context = "node") {
	if (!isPlainObject(raw)) return fail("INVALID_TYPE", `Expected object at ${context}.text`, { context });
	if (typeof raw.characters !== "string") return fail("INVALID_TYPE", `Expected string at ${context}.text.characters`, { context });
	if (typeof raw.font_size !== "number" || !Number.isFinite(raw.font_size) || raw.font_size <= 0) return fail("INVALID_TYPE", `Expected positive number at ${context}.text.font_size`, { context });
	if (typeof raw.font_id !== "string" || raw.font_id.length === 0) return fail("INVALID_TYPE", `Expected non-empty string at ${context}.text.font_id`, { context });
	return null;
}
function validateDocumentStructure(raw) {
	if (!isPlainObject(raw)) return fail("INVALID_TYPE", "Document must be an object");
	if (!isPlainObject(raw.manifest)) return fail("INVALID_TYPE", "Document.manifest must be an object");
	const m = raw.manifest;
	if (typeof m.format_version !== "number" || !Number.isInteger(m.format_version)) return fail("INVALID_TYPE", "manifest.format_version must be an integer");
	if (m.format_version !== 1) return fail("UNSUPPORTED_VERSION", `Unsupported format version: ${m.format_version}`, { version: m.format_version });
	const docIdErr = checkIdShape(m.document_id, "manifest.document_id");
	if (docIdErr) return docIdErr;
	const projIdErr = checkIdShape(m.project_id, "manifest.project_id");
	if (projIdErr) return projIdErr;
	if (typeof m.title !== "string" || typeof m.created_at !== "string" || typeof m.updated_at !== "string") return fail("INVALID_TYPE", "manifest title/timestamps must be strings");
	if (m.active_branch !== null && typeof m.active_branch !== "string") return fail("INVALID_TYPE", "manifest.active_branch must be string or null");
	if (m.artwork_theme !== void 0 && m.artwork_theme !== null && m.artwork_theme !== "light" && m.artwork_theme !== "dark") return fail("INVALID_TYPE", "manifest.artwork_theme must be 'light', 'dark', or null");
	if (typeof m.revision !== "number" || !Number.isSafeInteger(m.revision) || m.revision < 0) return fail("INVALID_TYPE", "manifest.revision must be a non-negative safe integer");
	if (!Array.isArray(m.pages)) return fail("INVALID_TYPE", "manifest.pages must be an array");
	for (let pi = 0; pi < m.pages.length; pi++) {
		const p = m.pages[pi];
		if (!isPlainObject(p)) return fail("INVALID_TYPE", `manifest.pages[${pi}] must be an object`);
		const pageIdErr = checkIdShape(p.id, `manifest.pages[${pi}].id`);
		if (pageIdErr) return pageIdErr;
		if (typeof p.name !== "string") return fail("INVALID_TYPE", `manifest.pages[${pi}].name must be a string`);
		if (!Array.isArray(p.nodes)) return fail("INVALID_TYPE", `manifest.pages[${pi}].nodes must be an array`);
		for (let ni = 0; ni < p.nodes.length; ni++) {
			const nodeErr = validateNodeStructure(p.nodes[ni], `manifest.pages[${pi}].nodes[${ni}]`);
			if (nodeErr) return nodeErr;
		}
		if (!Array.isArray(p.ordered_root_ids)) return fail("INVALID_TYPE", `manifest.pages[${pi}].ordered_root_ids must be an array`);
		for (let ri = 0; ri < p.ordered_root_ids.length; ri++) {
			const rErr = checkIdShape(p.ordered_root_ids[ri], `manifest.pages[${pi}].ordered_root_ids[${ri}]`);
			if (rErr) return rErr;
		}
	}
	if (!Array.isArray(raw.tokens)) return fail("INVALID_TYPE", "document.tokens must be an array");
	for (let ti = 0; ti < raw.tokens.length; ti++) {
		const t = raw.tokens[ti];
		if (!isPlainObject(t)) return fail("INVALID_TYPE", `tokens[${ti}] must be an object`);
		const tidErr = checkIdShape(t.id, `tokens[${ti}].id`);
		if (tidErr) return tidErr;
		if (typeof t.name !== "string") return fail("INVALID_TYPE", `tokens[${ti}].name must be a string`);
		if (!isPlainObject(t.kind) || typeof t.kind.kind !== "string" || !VALID_TOKEN_KINDS.has(t.kind.kind)) return fail("INVALID_TYPE", `tokens[${ti}].kind is invalid`);
		if (t.alias !== null) {
			const aliasErr = checkIdShape(t.alias, `tokens[${ti}].alias`);
			if (aliasErr) return aliasErr;
		}
		if (t.modes !== void 0 && t.modes !== null) {
			if (!isPlainObject(t.modes)) return fail("INVALID_TYPE", `tokens[${ti}].modes must be an object`);
			for (const k of Object.keys(t.modes)) if (k !== "light" && k !== "dark") return fail("INVALID_TYPE", `tokens[${ti}].modes has invalid key '${k}'`);
		}
	}
	if (!Array.isArray(raw.components)) return fail("INVALID_TYPE", "document.components must be an array");
	for (let ci = 0; ci < raw.components.length; ci++) {
		const c = raw.components[ci];
		if (!isPlainObject(c)) return fail("INVALID_TYPE", `components[${ci}] must be an object`);
		const cidErr = checkIdShape(c.id, `components[${ci}].id`);
		if (cidErr) return cidErr;
		if (typeof c.name !== "string") return fail("INVALID_TYPE", `components[${ci}].name must be a string`);
		const rootErr = checkIdShape(c.root_node_id, `components[${ci}].root_node_id`);
		if (rootErr) return rootErr;
		if (!Array.isArray(c.nodes)) return fail("INVALID_TYPE", `components[${ci}].nodes must be an array`);
		for (let ni = 0; ni < c.nodes.length; ni++) {
			const nodeErr = validateNodeStructure(c.nodes[ni], `components[${ci}].nodes[${ni}]`);
			if (nodeErr) return nodeErr;
		}
		if (!Array.isArray(c.overrides_whitelist) || !c.overrides_whitelist.every((item) => typeof item === "string")) return fail("INVALID_TYPE", `components[${ci}].overrides_whitelist must be string[]`);
		if (c.group != null && typeof c.group !== "string") return fail("INVALID_TYPE", `components[${ci}].group must be string or null`);
		if (c.variant_axes != null) {
			if (!Array.isArray(c.variant_axes)) return fail("INVALID_TYPE", `components[${ci}].variant_axes must be an array`);
			for (let ai = 0; ai < c.variant_axes.length; ai++) {
				const axis = c.variant_axes[ai];
				if (!isPlainObject(axis) || typeof axis.name !== "string" || !Array.isArray(axis.values)) return fail("INVALID_TYPE", `components[${ci}].variant_axes[${ai}] is malformed`);
				if (!axis.values.every((v) => typeof v === "string")) return fail("INVALID_TYPE", `components[${ci}].variant_axes[${ai}].values must be string[]`);
				if (axis.default_value != null && typeof axis.default_value !== "string") return fail("INVALID_TYPE", `components[${ci}].variant_axes[${ai}].default_value must be string`);
			}
		}
		if (c.variants != null) {
			if (!Array.isArray(c.variants)) return fail("INVALID_TYPE", `components[${ci}].variants must be an array`);
			for (let vi = 0; vi < c.variants.length; vi++) {
				const variant = c.variants[vi];
				if (!isPlainObject(variant) || !isPlainObject(variant.combination)) return fail("INVALID_TYPE", `components[${ci}].variants[${vi}] is malformed`);
				for (const [k, v] of Object.entries(variant.combination)) if (typeof v !== "string") return fail("INVALID_TYPE", `components[${ci}].variants[${vi}].combination.${k} must be string`);
				if (variant.properties !== void 0 && !isPlainObject(variant.properties)) return fail("INVALID_TYPE", `components[${ci}].variants[${vi}].properties must be an object`);
			}
		}
	}
	return null;
}
function checkScalarBound(nodeId, label, v, nonNegative) {
	if (!isFiniteNumber(v)) return fail("NONFINITE_GEOMETRY", `Non-finite ${label} for node ${nodeId}`, {
		nodeId,
		field: label
	});
	if (nonNegative && v < 0) return fail("INVALID_DIMENSION", `Negative ${label} for node ${nodeId}`, {
		nodeId,
		field: label
	});
	if (Math.abs(v) > 1e9) return fail("INVALID_DIMENSION", `${label} exceeds MAX_COORDINATE for node ${nodeId}`, {
		nodeId,
		field: label,
		value: v
	});
	return null;
}
function validateGeometry(node) {
	const g = node.geometry;
	const geomFields = [
		[
			"x",
			g.x,
			false
		],
		[
			"y",
			g.y,
			false
		],
		[
			"width",
			g.width,
			true
		],
		[
			"height",
			g.height,
			true
		],
		[
			"rotation",
			g.rotation,
			false
		],
		[
			"min_x",
			node.min[0],
			true
		],
		[
			"min_y",
			node.min[1],
			true
		],
		[
			"max_x",
			node.max[0],
			true
		],
		[
			"max_y",
			node.max[1],
			true
		]
	];
	for (const [label, v, nonNegative] of geomFields) {
		const err = checkScalarBound(node.id.value, label, v, nonNegative);
		if (err) return err;
	}
	if (node.min[0] > node.max[0] || node.min[1] > node.max[1]) return fail("INVALID_DIMENSION", `min exceeds max for node ${node.id.value}`, {
		nodeId: node.id.value,
		field: "min/max"
	});
	if (node.layout.kind !== "none") {
		const layoutFields = [
			["layout.gap", node.layout.gap],
			...node.layout.kind === "wrap" || node.layout.kind === "grid" ? [["layout.row_gap", node.layout.row_gap]] : [],
			["layout.padding.top", node.layout.padding.top],
			["layout.padding.right", node.layout.padding.right],
			["layout.padding.bottom", node.layout.padding.bottom],
			["layout.padding.left", node.layout.padding.left]
		];
		for (const [label, v] of layoutFields) {
			const err = checkScalarBound(node.id.value, label, v, true);
			if (err) return err;
		}
		if (node.layout.kind === "grid") {
			const cols = node.layout.columns;
			if (!isFiniteNumber(cols)) return fail("NONFINITE_GEOMETRY", `Non-finite layout.columns for node ${node.id.value}`, {
				nodeId: node.id.value,
				field: "layout.columns"
			});
			if (!Number.isInteger(cols) || cols < 1 || cols > 12) return fail("INVALID_DIMENSION", `layout.columns must be 1..=12 for node ${node.id.value}`, {
				nodeId: node.id.value,
				field: "layout.columns",
				value: cols
			});
		}
	}
	if (node.paint.kind === "solid") for (const [ch, v] of [
		["paint.r", node.paint.r],
		["paint.g", node.paint.g],
		["paint.b", node.paint.b],
		["paint.a", node.paint.a]
	]) {
		if (!isFiniteNumber(v)) return fail("NONFINITE_GEOMETRY", `Non-finite ${ch} for node ${node.id.value}`, {
			nodeId: node.id.value,
			field: ch
		});
		if (!Number.isInteger(v) || v < 0 || v > 255) return fail("INVALID_DIMENSION", `Invalid channel ${ch} for node ${node.id.value}`, {
			nodeId: node.id.value,
			field: ch,
			value: v
		});
	}
	return null;
}
function validateNodeGraph(nodes, roots, componentIds, scopeLabel) {
	const nodesById = /* @__PURE__ */ new Map();
	for (const node of nodes) nodesById.set(node.id.value, node);
	for (const node of nodes) {
		const geomErr = validateGeometry(node);
		if (geomErr) return geomErr;
		if (node.parent_id) {
			if (node.parent_id.value === node.id.value) return fail("HIERARCHY_CYCLE", `Node ${node.id.value} cannot be its own parent`, { id: node.id.value });
			if (!nodesById.has(node.parent_id.value)) return fail("DANGLING_REFERENCE", `Dangling parent_id ${node.parent_id.value} on node ${node.id.value} in ${scopeLabel}`, {
				id: node.parent_id.value,
				nodeId: node.id.value
			});
		}
		const seenChildren = /* @__PURE__ */ new Set();
		for (const childId of node.children) {
			if (childId.value === node.id.value) return fail("HIERARCHY_CYCLE", `Node ${node.id.value} cannot be its own child`, { id: node.id.value });
			if (!nodesById.has(childId.value)) return fail("DANGLING_REFERENCE", `Dangling child reference ${childId.value} in node ${node.id.value}`, {
				id: childId.value,
				nodeId: node.id.value
			});
			if (seenChildren.has(childId.value)) return fail("AMBIGUOUS_PARENT_CHILD", `Duplicate child ${childId.value} in node ${node.id.value}`, {
				id: childId.value,
				nodeId: node.id.value
			});
			seenChildren.add(childId.value);
		}
		if (node.component_ref && !componentIds.has(node.component_ref.value)) return fail("DANGLING_REFERENCE", `Dangling component_ref ${node.component_ref.value} on node ${node.id.value}`, {
			id: node.component_ref.value,
			nodeId: node.id.value
		});
	}
	const seenRoots = /* @__PURE__ */ new Set();
	for (const rootId of roots) {
		if (seenRoots.has(rootId.value)) return fail("AMBIGUOUS_PARENT_CHILD", `Duplicate root ${rootId.value} in ${scopeLabel}`, { id: rootId.value });
		seenRoots.add(rootId.value);
		if (!nodesById.has(rootId.value)) return fail("DANGLING_REFERENCE", `Dangling root reference ${rootId.value} in ${scopeLabel}`, { id: rootId.value });
	}
	const reachable = /* @__PURE__ */ new Set();
	const visiting = /* @__PURE__ */ new Set();
	const walkReachable = (id, depth) => {
		if (depth > 64) return fail("DEPTH_EXCEEDED", `Node depth exceeds maximum (64)`, {
			depth,
			id: id.value
		});
		if (visiting.has(id.value)) return fail("HIERARCHY_CYCLE", `Cycle detected in node hierarchy at ${id.value}`, { id: id.value });
		const node = nodesById.get(id.value);
		if (!node) return fail("DANGLING_REFERENCE", `Dangling reference ${id.value} in ${scopeLabel}`, { id: id.value });
		if (reachable.has(id.value)) return fail("AMBIGUOUS_PARENT_CHILD", `Node ${id.value} is reachable from multiple parents or roots`, { id: id.value });
		visiting.add(id.value);
		reachable.add(id.value);
		for (const childId of node.children) {
			const childErr = walkReachable(childId, depth + 1);
			if (childErr) return childErr;
		}
		visiting.delete(id.value);
		return null;
	};
	for (const rootId of roots) {
		const err = walkReachable(rootId, 0);
		if (err) return err;
	}
	for (const rootId of roots) {
		const rootNode = nodesById.get(rootId.value);
		if (rootNode && rootNode.parent_id !== null) return fail("AMBIGUOUS_PARENT_CHILD", `Root node ${rootId.value} cannot have parent_id ${rootNode.parent_id.value}`, {
			id: rootId.value,
			parentId: rootNode.parent_id.value
		});
	}
	const childrenState = /* @__PURE__ */ new Map();
	for (const id of reachable) childrenState.set(id, "visited");
	const checkChildrenCycles = (id, depth) => {
		if (depth > 64) return fail("DEPTH_EXCEEDED", `Node depth exceeds maximum (64)`, {
			depth,
			id
		});
		const st = childrenState.get(id);
		if (st === "visiting") return fail("HIERARCHY_CYCLE", `Disconnected cycle detected at ${id}`, { id });
		if (st === "visited") return null;
		childrenState.set(id, "visiting");
		const node = nodesById.get(id);
		if (node) for (const childId of node.children) {
			const err = checkChildrenCycles(childId.value, depth + 1);
			if (err) return err;
		}
		childrenState.set(id, "visited");
		return null;
	};
	for (const node of nodes) if (!childrenState.has(node.id.value)) {
		const err = checkChildrenCycles(node.id.value, 0);
		if (err) return err;
	}
	const parentState = /* @__PURE__ */ new Map();
	for (const node of nodes) {
		if (parentState.has(node.id.value)) continue;
		let current = node.id.value;
		const chain = [];
		while (current !== null) {
			const st = parentState.get(current);
			if (st === "visiting") return fail("HIERARCHY_CYCLE", `Cycle detected in parent_id chain at ${current}`, { id: current });
			if (st === "visited") break;
			parentState.set(current, "visiting");
			chain.push(current);
			current = nodesById.get(current)?.parent_id?.value ?? null;
		}
		for (const id of chain) parentState.set(id, "visited");
	}
	return null;
}
function validateStrictNodeGraph(nodes, roots) {
	const nodesById = /* @__PURE__ */ new Map();
	for (const node of nodes) nodesById.set(node.id.value, node);
	const childToParent = /* @__PURE__ */ new Map();
	for (const node of nodes) for (const child of node.children) {
		if (childToParent.has(child.value)) return fail("AMBIGUOUS_PARENT_CHILD", `Node ${child.value} appears under multiple parents`, { id: child.value });
		childToParent.set(child.value, node.id.value);
		const childNode = nodesById.get(child.value);
		if (!childNode || childNode.parent_id?.value !== node.id.value) return fail("AMBIGUOUS_PARENT_CHILD", `Asymmetric parent_id for child ${child.value} under ${node.id.value}`, {
			id: child.value,
			expectedParent: node.id.value
		});
	}
	const rootSet = new Set(roots.map((r) => r.value));
	for (const rootId of roots) {
		const rootNode = nodesById.get(rootId.value);
		if (rootNode && rootNode.parent_id !== null) return fail("AMBIGUOUS_PARENT_CHILD", `Root node ${rootId.value} cannot have parent_id ${rootNode.parent_id.value}`, {
			id: rootId.value,
			parentId: rootNode.parent_id.value
		});
	}
	for (const node of nodes) if (node.parent_id) {
		if (childToParent.get(node.id.value) !== node.parent_id.value) return fail("AMBIGUOUS_PARENT_CHILD", `Parent ${node.parent_id.value} does not list child ${node.id.value}`, {
			id: node.id.value,
			parentId: node.parent_id.value
		});
	} else if (!rootSet.has(node.id.value)) return fail("AMBIGUOUS_PARENT_CHILD", `Orphan node ${node.id.value} is not in roots`, { id: node.id.value });
	return null;
}
function validate(document) {
	const structErr = validateDocumentStructure(document);
	if (structErr) return {
		ok: false,
		error: structErr
	};
	const byteLen = utf8ByteLength(toJson(document));
	if (byteLen > 52428800) return {
		ok: false,
		error: fail("OVERSIZED", `Document exceeds maximum size (${byteLen} bytes)`, { bytes: byteLen })
	};
	const seenIds = /* @__PURE__ */ new Set();
	function addId(id) {
		if (!isValidId(id.value)) return fail("INVALID_ID", `Invalid id "${id.value}"`, { id: id.value });
		if (seenIds.has(id.value)) return fail("DUPLICATE_ID", `Duplicate id ${id.value}`, { id: id.value });
		seenIds.add(id.value);
		return null;
	}
	const manifest = document.manifest;
	const manifestErr = addId(manifest.document_id);
	if (manifestErr) return {
		ok: false,
		error: manifestErr
	};
	const manifestErr2 = addId(manifest.project_id);
	if (manifestErr2) return {
		ok: false,
		error: manifestErr2
	};
	for (const page of manifest.pages) {
		const pageErr = addId(page.id);
		if (pageErr) return {
			ok: false,
			error: pageErr
		};
		for (const node of page.nodes) {
			const nodeErr = addId(node.id);
			if (nodeErr) return {
				ok: false,
				error: nodeErr
			};
		}
	}
	for (const token of document.tokens) {
		const tokenErr = addId(token.id);
		if (tokenErr) return {
			ok: false,
			error: tokenErr
		};
	}
	const componentIds = /* @__PURE__ */ new Set();
	for (const component of document.components) {
		const compErr = addId(component.id);
		if (compErr) return {
			ok: false,
			error: compErr
		};
		componentIds.add(component.id.value);
		for (const node of component.nodes) {
			const nodeErr = addId(node.id);
			if (nodeErr) return {
				ok: false,
				error: nodeErr
			};
		}
	}
	for (const page of manifest.pages) {
		const graphErr = validateNodeGraph(page.nodes, page.ordered_root_ids, componentIds, `page ${page.id.value}`);
		if (graphErr) return {
			ok: false,
			error: graphErr
		};
	}
	for (const component of document.components) {
		const compGraphErr = validateNodeGraph(component.nodes, [component.root_node_id], componentIds, `component ${component.id.value}`);
		if (compGraphErr) return {
			ok: false,
			error: compGraphErr
		};
	}
	const tokErr = validateTokensAndBindings(document.tokens, manifest.pages, document.components);
	if (tokErr) return {
		ok: false,
		error: tokErr
	};
	const compErr = validateComponents(document.components, document.tokens);
	if (!compErr.ok) return {
		ok: false,
		error: fail("INVALID_FORMAT", compErr.message)
	};
	return {
		ok: true,
		value: document
	};
}
function validateStrict(document) {
	const base = validate(document);
	if (!base.ok) return base;
	for (const page of document.manifest.pages) {
		const err = validateStrictNodeGraph(page.nodes, page.ordered_root_ids);
		if (err) return {
			ok: false,
			error: err
		};
	}
	for (const component of document.components) {
		const err = validateStrictNodeGraph(component.nodes, [component.root_node_id]);
		if (err) return {
			ok: false,
			error: err
		};
	}
	return {
		ok: true,
		value: document
	};
}
function documentToRustWire(document) {
	const wireNode = (node) => {
		const wire = {
			id: node.id.value,
			kind: node.kind,
			name: node.name,
			parent_id: node.parent_id ? node.parent_id.value : null,
			children: node.children.map((id) => id.value),
			visible: node.visible,
			locked: node.locked,
			geometry: node.geometry,
			layout: layoutToRustWire(node.layout),
			size_mode: node.size_mode,
			min: node.min,
			max: node.max,
			paint: paintToRustWire(node.paint),
			asset_ref: node.asset_ref,
			component_ref: node.component_ref ? node.component_ref.value : null,
			overrides: node.overrides,
			semantic_role: node.semantic_role
		};
		if (node.text != null) wire.text = node.text;
		if (node.token_bindings != null) {
			const tb = {};
			for (const prop of [
				"fill",
				"typography",
				"gap",
				"padding",
				"radius"
			]) {
				const ref = node.token_bindings[prop];
				if (ref != null) tb[prop] = ref.value;
			}
			if (Object.keys(tb).length > 0) wire.token_bindings = tb;
		}
		if (node.variant != null) wire.variant = node.variant;
		return wire;
	};
	const manifestWire = {
		format_version: document.manifest.format_version,
		document_id: document.manifest.document_id.value,
		project_id: document.manifest.project_id.value,
		title: document.manifest.title,
		created_at: document.manifest.created_at,
		updated_at: document.manifest.updated_at,
		pages: document.manifest.pages.map((page) => ({
			id: page.id.value,
			name: page.name,
			nodes: page.nodes.map(wireNode),
			ordered_root_ids: page.ordered_root_ids.map((id) => id.value)
		})),
		active_branch: document.manifest.active_branch,
		revision: document.manifest.revision
	};
	if (document.manifest.artwork_theme != null) manifestWire.artwork_theme = document.manifest.artwork_theme;
	return {
		manifest: manifestWire,
		tokens: document.tokens.map((token) => {
			const tw = {
				id: token.id.value,
				name: token.name,
				kind: token.kind.kind,
				value: token.value,
				alias: token.alias ? token.alias.value : null
			};
			if (token.modes != null) {
				const mw = {};
				if (token.modes.light !== void 0 && token.modes.light !== null) mw.light = token.modes.light;
				if (token.modes.dark !== void 0 && token.modes.dark !== null) mw.dark = token.modes.dark;
				if (Object.keys(mw).length > 0) tw.modes = mw;
			}
			return tw;
		}),
		components: document.components.map((component) => {
			const cw = {
				id: component.id.value,
				name: component.name,
				root_node_id: component.root_node_id.value,
				nodes: component.nodes.map(wireNode),
				overrides_whitelist: component.overrides_whitelist
			};
			if (component.group != null) cw.group = component.group;
			if (component.variant_axes != null) cw.variant_axes = component.variant_axes.map((axis) => {
				const aw = {
					name: axis.name,
					values: axis.values
				};
				if (axis.default_value != null) aw.default_value = axis.default_value;
				return aw;
			});
			if (component.variants != null) cw.variants = component.variants.map((variant) => ({
				combination: variant.combination,
				properties: variant.properties
			}));
			return cw;
		})
	};
}
function layoutToRustWire(layout) {
	if (layout.kind === "none") return "none";
	if (layout.kind === "wrap") return { wrap: {
		gap: layout.gap,
		row_gap: layout.row_gap,
		padding: layout.padding,
		align: layout.align
	} };
	if (layout.kind === "grid") return { grid: {
		columns: layout.columns,
		gap: layout.gap,
		row_gap: layout.row_gap,
		padding: layout.padding,
		align: layout.align
	} };
	return { [layout.kind]: {
		gap: layout.gap,
		padding: layout.padding,
		align: layout.align
	} };
}
function paintToRustWire(paint) {
	if (paint.kind === "none") return "none";
	return { solid: {
		r: paint.r,
		g: paint.g,
		b: paint.b,
		a: paint.a
	} };
}
function canonicalizeValue(value) {
	if (Array.isArray(value)) return value.map(canonicalizeValue);
	if (isPlainObject(value)) {
		const sorted = {};
		for (const key of Object.keys(value).sort()) {
			const child = value[key];
			if (child !== void 0) sorted[key] = canonicalizeValue(child);
		}
		return sorted;
	}
	return value;
}
function canonicalJson(value) {
	return JSON.stringify(canonicalizeValue(value));
}
function toJson(document) {
	return JSON.stringify(canonicalizeValue(documentToRustWire(document)));
}
var MAX_COORDINATE, PINNED_FONT_ID, ValidationError, VALID_NODE_KINDS, VALID_SIZE_MODES, VALID_ALIGNMENTS, VALID_TOKEN_KINDS;
var init_src$7 = __esmMin((() => {
	init_components();
	init_tokens();
	init_commands();
	init_components();
	init_tokens();
	init_dtcg();
	init_layout();
	init_image();
	MAX_COORDINATE = 1e9;
	PINNED_FONT_ID = "inter-regular-4.0";
	ValidationError = class extends Error {
		code;
		details;
		constructor(code, message, details) {
			super(message);
			this.name = "ValidationError";
			this.code = code;
			this.details = details;
		}
	};
	VALID_NODE_KINDS = /* @__PURE__ */ new Set([
		"frame",
		"group",
		"rect",
		"ellipse",
		"text",
		"image",
		"instance"
	]);
	VALID_SIZE_MODES = /* @__PURE__ */ new Set([
		"fixed",
		"fill",
		"hug"
	]);
	VALID_ALIGNMENTS = /* @__PURE__ */ new Set([
		"start",
		"center",
		"end",
		"justify"
	]);
	VALID_TOKEN_KINDS = /* @__PURE__ */ new Set([
		"color",
		"spacing",
		"typography",
		"radius"
	]);
}));
// packages/handoff/src/types.ts
var DEFAULT_HANDOFF_OPTIONS;
var init_types$3 = __esmMin((() => {
	DEFAULT_HANDOFF_OPTIONS = {
		includeQuality: true,
		includeExport: true,
		includeUnresolved: true,
		failOnErrors: true
	};
}));
// packages/quality/src/types.ts
function defaultOptions() {
	return {
		contrastMinRatio: 4.5,
		maxContrastFailures: 0,
		includeContrast: true,
		includeTokens: true,
		includeLayout: true,
		includeDimensions: true
	};
}
function makeEvidence(input) {
	const hash = simpleHash(canonicalJson(input.document));
	return {
		revision: input.revision,
		snapshotHash: `sha1:${hash}`
	};
}
function simpleHash(input) {
	let h = 0;
	for (let i = 0; i < input.length; i++) h = (h << 5) - h + input.charCodeAt(i) | 0;
	return Math.abs(h).toString(16).padStart(8, "0");
}
function contrastFailSeverity(ratio, min) {
	if (ratio < 3) return "error";
	if (ratio < min) return "warning";
	return "info";
}
var QUALITY_RULE_VERSION;
var init_types$2 = __esmMin((() => {
	init_src$7();
	QUALITY_RULE_VERSION = "1.0.0";
}));
// packages/quality/src/rules.ts
function layoutCodeToRule(code) {
	switch (code) {
		case "OVERFLOW_HORIZONTAL": return "OVERFLOW_HORIZONTAL";
		case "OVERFLOW_VERTICAL": return "OVERFLOW_VERTICAL";
		case "OVERFLOW_BOTH": return "OVERFLOW_BOTH";
		case "FILL_IN_HUG_PARENT": return "FILL_IN_HUG_PARENT";
		case "INVALID_CONSTRAINT": return "INVALID_CONSTRAINT";
		case "CHILD_MIN_EXCEEDS_CONTAINER": return "CHILD_MIN_EXCEEDS_CONTAINER";
		case "PADDING_EXCEEDS_SIZE": return "PADDING_EXCEEDS_SIZE";
		default: return null;
	}
}
function layoutSeverity(code) {
	if (code === "OVERFLOW_BOTH" || code === "INVALID_CONSTRAINT") return "error";
	if (code === "OVERFLOW_HORIZONTAL" || code === "OVERFLOW_VERTICAL") return "warning";
	return "warning";
}
function checkLayoutOverflow(document, evidence) {
	const issues = [];
	for (const page of document.manifest.pages) for (const node of page.nodes) {
		const parentId = node.parent_id;
		if (!parentId) continue;
		const parent = page.nodes.find((n) => n.id.value === parentId.value);
		if (!parent || parent.layout.kind === "none") continue;
		const diags = analyzeNodeLayoutDiagnostics(document, page.id.value, node.id.value);
		for (const d of diags) {
			const ruleId = layoutCodeToRule(d.code);
			if (!ruleId) continue;
			issues.push({
				ruleId,
				severity: layoutSeverity(d.code),
				nodeId: node.id,
				message: d.message,
				evidence
			});
		}
	}
	return issues;
}
function checkContrast(document, options, evidence) {
	const issues = [];
	const min = options.contrastMinRatio;
	for (const page of document.manifest.pages) for (const node of page.nodes) {
		const paint = node.paint;
		if (paint.kind !== "solid") continue;
		const ratio = contrastRatio(paint, WHITE);
		if (ratio < min) {
			const severity = contrastFailSeverity(ratio, min);
			issues.push({
				ruleId: "CONTRAST_LOW",
				severity,
				nodeId: node.id,
				message: `Contrast ratio ${ratio.toFixed(2)} is below minimum ${min} (WCAG AA).`,
				evidence
			});
		}
		for (const child of node.children) {
			const cNode = page.nodes.find((n) => n.id.value === child.value);
			if (!cNode || cNode.paint.kind !== "solid") continue;
			const cr = contrastRatio(cNode.paint, paint);
			if (cr < min) issues.push({
				ruleId: "CONTRAST_LOW",
				severity: contrastFailSeverity(cr, min),
				nodeId: cNode.id,
				message: `Child contrast ratio ${cr.toFixed(2)} vs parent is below minimum ${min}.`,
				evidence
			});
		}
	}
	return issues;
}
function findAliasCycle(tokens, startId) {
	const visited = /* @__PURE__ */ new Set();
	let current = startId;
	while (current !== null) {
		const id = current;
		if (visited.has(id.value)) return true;
		visited.add(id.value);
		const t = tokens.find((tk) => tk.id.value === id.value);
		current = t ? t.alias : null;
	}
	return false;
}
function checkTokenValidity(document, evidence) {
	const issues = [];
	const byId = new Map(document.tokens.map((t) => [t.id.value, t]));
	for (const token of document.tokens) if (token.alias) {
		if (findAliasCycle(document.tokens, token.id)) issues.push({
			ruleId: "TOKEN_ALIAS_CYCLE",
			severity: "error",
			tokenId: token.id,
			message: `Token alias cycle detected starting at ${token.id.value}.`,
			evidence
		});
		if (!byId.has(token.alias.value)) issues.push({
			ruleId: "TOKEN_UNKNOWN_ALIAS",
			severity: "error",
			tokenId: token.id,
			message: `Token references unknown alias ${token.alias.value}.`,
			evidence
		});
	}
	return issues;
}
function checkDimensions(document, evidence) {
	const issues = [];
	for (const page of document.manifest.pages) for (const node of page.nodes) {
		const g = node.geometry;
		const checks = [
			["x", g.x],
			["y", g.y],
			["width", g.width],
			["height", g.height],
			["rotation", g.rotation]
		];
		for (const [field, value] of checks) if (!Number.isFinite(value) || Math.abs(value) > 1e9) issues.push({
			ruleId: "COORDINATE_OUT_OF_BOUNDS",
			severity: "error",
			nodeId: node.id,
			message: `${field} ${value} is out of bounds for node ${node.id.value}.`,
			evidence
		});
		if (node.min[0] > node.max[0] || node.min[1] > node.max[1]) issues.push({
			ruleId: "WIDTH_INVALID",
			severity: "error",
			nodeId: node.id,
			message: `min exceeds max for node ${node.id.value}.`,
			evidence
		});
		const gErr = validateLayoutInput(node.layout);
		if (gErr) issues.push({
			ruleId: "WIDTH_INVALID",
			severity: "warning",
			nodeId: node.id,
			message: gErr,
			evidence
		});
		const sErr = validateSizingInput({
			size_mode: node.size_mode,
			min: node.min,
			max: node.max
		}, node);
		if (sErr) issues.push({
			ruleId: "WIDTH_INVALID",
			severity: "warning",
			nodeId: node.id,
			message: sErr,
			evidence
		});
	}
	return issues;
}
function auditDocument(document, options = {}) {
	const opts = {
		...defaultOptions(),
		...options
	};
	const evidence = makeEvidence({
		revision: document.manifest.revision,
		document
	});
	const issues = [];
	if (opts.includeLayout) issues.push(...checkLayoutOverflow(document, evidence));
	if (opts.includeContrast) issues.push(...checkContrast(document, opts, evidence));
	if (opts.includeTokens) issues.push(...checkTokenValidity(document, evidence));
	if (opts.includeDimensions) issues.push(...checkDimensions(document, evidence));
	const errors = issues.filter((i) => i.severity === "error");
	return {
		documentId: document.manifest.document_id,
		revision: document.manifest.revision,
		ruleVersion: QUALITY_RULE_VERSION,
		generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		issues,
		passed: errors.length === 0
	};
}
var WHITE;
var init_rules = __esmMin((() => {
	init_src$7();
	init_types$2();
	WHITE = {
		r: 255,
		g: 255,
		b: 255,
		a: 255
	};
}));
// packages/quality/src/index.ts
var init_src$6 = __esmMin((() => {
	init_types$2();
	init_rules();
}));
// packages/export/src/types.ts
function isSupportedKind(kind) {
	return SUPPORTED_NODE_KINDS.has(kind);
}
function isSupportedLayout(kind) {
	return SUPPORTED_LAYOUT_KINDS.has(kind);
}
var SUPPORTED_NODE_KINDS, SUPPORTED_LAYOUT_KINDS;
var init_types$1 = __esmMin((() => {
	SUPPORTED_NODE_KINDS = /* @__PURE__ */ new Set([
		"frame",
		"group",
		"rect",
		"ellipse",
		"text",
		"image",
		"instance"
	]);
	SUPPORTED_LAYOUT_KINDS = /* @__PURE__ */ new Set([
		"none",
		"row",
		"column"
	]);
}));
// packages/export/src/html.ts
function escapeCssIdent(value) {
	return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}
function paintToCss(paint) {
	if (paint.kind !== "solid") return null;
	const { r, g, b, a } = paint;
	if (a < 1) return `rgba(${r},${g},${b},${a / 255})`;
	return `rgb(${r},${g},${b})`;
}
function layoutToCss(node) {
	const { layout } = node;
	const pad = (v) => `${v}${CSS_UNIT}`;
	const out = { display: "block" };
	if (layout.kind === "row" || layout.kind === "column" || layout.kind === "wrap" || layout.kind === "grid") out.padding = `${pad(layout.padding.top)} ${pad(layout.padding.right)} ${pad(layout.padding.bottom)} ${pad(layout.padding.left)}`;
	if (layout.kind === "row") {
		out.display = "flex";
		out.flexDirection = "row";
		out.gap = pad(layout.gap);
		out.alignItems = layout.align === "start" ? "flex-start" : layout.align === "center" ? "center" : layout.align === "end" ? "flex-end" : "stretch";
		out.justifyContent = "flex-start";
	} else if (layout.kind === "column") {
		out.display = "flex";
		out.flexDirection = "column";
		out.gap = pad(layout.gap);
		out.alignItems = layout.align === "start" ? "flex-start" : layout.align === "center" ? "center" : layout.align === "end" ? "flex-end" : "stretch";
		out.justifyContent = "flex-start";
	} else out.display = "block";
	return out;
}
function geometryToCss(node) {
	const { geometry, size_mode, min, max } = node;
	const out = {};
	const px = (v) => `${v}${CSS_UNIT}`;
	if (size_mode[0] === "fixed") {
		out.width = px(geometry.width);
		out.minWidth = px(min[0]);
		out.maxWidth = px(max[0]);
	} else if (size_mode[0] === "fill") {
		out.width = "100%";
		out.minWidth = px(min[0]);
		out.maxWidth = px(max[0]);
	} else {
		out.minWidth = px(min[0]);
		out.maxWidth = px(max[0]);
	}
	if (size_mode[1] === "fixed") {
		out.height = px(geometry.height);
		out.minHeight = px(min[1]);
		out.maxHeight = px(max[1]);
	} else if (size_mode[1] === "fill") {
		out.height = "100%";
		out.minHeight = px(min[1]);
		out.maxHeight = px(max[1]);
	} else {
		out.minHeight = px(min[1]);
		out.maxHeight = px(max[1]);
	}
	return out;
}
function tokenVariableName(tokenId) {
	return `--lh-token-${escapeCssIdent(tokenId.value)}`;
}
function collectTokens(document, context) {
	for (const token of document.tokens) {
		if (token.alias) continue;
		context.tokenMap.set(token.id, tokenVariableName(token.id));
	}
}
function resolveTokenValue(document, tokenId) {
	const token = document.tokens.find((t) => t.id.value === tokenId.value);
	if (!token) return null;
	if (token.kind.kind === "color" && typeof token.value === "object" && token.value !== null && "r" in token.value) {
		const v = token.value;
		return `rgb(${v.r},${v.g},${v.b})`;
	}
	if (typeof token.value === "number") return `${token.value}${CSS_UNIT}`;
	if (typeof token.value === "string") return token.value;
	return null;
}
function nodeToHtmlClass(node) {
	const parts = [
		"lh-node",
		`lh-kind-${escapeCssIdent(node.kind)}`,
		`lh-id-${escapeCssIdent(node.id.value)}`
	];
	if (node.locked) parts.push("lh-locked");
	if (!node.visible) parts.push("lh-hidden");
	return parts.join(" ");
}
function exportNode(node, document, context, depth = 0) {
	const diags = [];
	const cssRules = [];
	if (!isSupportedKind(node.kind)) diags.push({
		ruleId: "UNSUPPORTED_NODE_KIND",
		severity: "warning",
		nodeId: node.id,
		message: `Node kind "${node.kind}" is not supported for export. Rendered as generic div.`,
		suggestion: "Use frame, group, rect, ellipse, text, image, or instance."
	});
	if (!isSupportedLayout(node.layout.kind)) diags.push({
		ruleId: "UNSUPPORTED_LAYOUT_KIND",
		severity: "warning",
		nodeId: node.id,
		message: `Layout kind "${node.layout.kind}" is not supported for export. Rendered as block.`,
		suggestion: "Use none, row, or column layout."
	});
	const className = `lh-${escapeCssIdent(node.id.value)}`;
	const cssProps = [];
	const geom = geometryToCss(node);
	for (const [k, v] of Object.entries(geom)) cssProps.push(`  ${k}: ${v};`);
	const flexCss = layoutToCss(node);
	for (const [k, v] of Object.entries(flexCss)) {
		if (k === "display") continue;
		cssProps.push(`  ${k}: ${v};`);
	}
	if (node.paint.kind === "solid") {
		const color = paintToCss(node.paint);
		if (color) cssProps.push(`  background-color: ${color};`);
	}
	if (node.token_bindings) {
		const { fill, gap, padding: padBinding } = node.token_bindings;
		if (fill) {
			if (resolveTokenValue(document, fill)) cssProps.push(`  background-color: var(--lh-token-${escapeCssIdent(fill.value)});`);
			else diags.push({
				ruleId: "UNRESOLVED_TOKEN",
				severity: "warning",
				nodeId: node.id,
				message: `Token binding fill references unresolved token ${fill.value}.`
			});
		}
		if (gap) {
			context.tokenMap.set(gap, tokenVariableName(gap));
			cssProps.push(`  gap: var(--lh-token-${escapeCssIdent(gap.value)});`);
		}
		if (padBinding) {
			context.tokenMap.set(padBinding, tokenVariableName(padBinding));
			cssProps.push(`  padding: var(--lh-token-${escapeCssIdent(padBinding.value)});`);
		}
	}
	cssProps.push(`  position: absolute;`);
	cssProps.push(`  left: ${node.geometry.x}${CSS_UNIT};`);
	cssProps.push(`  top: ${node.geometry.y}${CSS_UNIT};`);
	cssProps.push(`  transform: rotate(${node.geometry.rotation}rad);`);
	cssRules.push(`.${className} {`);
	cssRules.push(...cssProps);
	cssRules.push("}");
	let childrenHtml = "";
	for (const childId of node.children) {
		const child = document.manifest.pages.flatMap((p) => p.nodes).find((n) => n.id.value === childId.value);
		if (child) {
			const result = exportNode(child, document, context, depth + 1);
			childrenHtml += result.html;
			for (const line of result.css.split("\n")) if (line.trim()) cssRules.push(line);
			diags.push(...result.diagnostics);
		}
	}
	let innerHtml = childrenHtml;
	if (node.text && "characters" in node.text) innerHtml = `${node.text.characters}${childrenHtml}`;
	else if (node.kind === "text" && !childrenHtml) innerHtml = node.name;
	return {
		html: `<div class="${nodeToHtmlClass(node)} ${className}">${innerHtml}</div>`,
		css: cssRules.join("\n"),
		diagnostics: diags
	};
}
function collectAllRootNodes(document) {
	const nodes = [];
	for (const page of document.manifest.pages) for (const rootId of page.ordered_root_ids) {
		const root = page.nodes.find((n) => n.id.value === rootId.value);
		if (root) nodes.push(root);
	}
	return nodes;
}
function exportHtml(document, options) {
	const context = {
		document,
		options,
		tokenMap: /* @__PURE__ */ new Map(),
		componentMap: /* @__PURE__ */ new Map(),
		diagnostics: []
	};
	collectTokens(document, context);
	let css = "";
	let htmlParts = [];
	for (const root of collectAllRootNodes(document)) {
		const result = exportNode(root, document, context);
		htmlParts.push(result.html);
		css += result.css + "\n";
		context.diagnostics.push(...result.diagnostics);
	}
	let tokenCss = ":root {\n";
	for (const [tid] of context.tokenMap) if (document.tokens.find((t) => t.id.value === tid.value)) {
		const val = resolveTokenValue(document, tid);
		if (val) tokenCss += `  ${tokenVariableName(tid)}: ${val};\n`;
	}
	tokenCss += "}\n";
	const fullCss = tokenCss + css;
	const fullHtml = [
		"<!DOCTYPE html>",
		`<html lang="en">`,
		"<head>",
		"<meta charset=\"UTF-8\">",
		`<meta name="viewport" content="width=${options.width ?? 1440}, initial-scale=1.0">`,
		`<title>${document.manifest.title}</title>`,
		"<style>",
		fullCss,
		"</style>",
		"</head>",
		"<body>",
		`<div class="lh-document" id="${document.manifest.document_id.value}">`,
		...htmlParts,
		"</div>",
		"</body>",
		"</html>"
	].join("\n");
	const hasErrors = context.diagnostics.some((d) => d.severity === "error");
	return {
		format: "html",
		revision: document.manifest.revision,
		documentId: document.manifest.document_id,
		files: [{
			path: `document-${document.manifest.document_id.value}.html`,
			content: fullHtml
		}, {
			path: `document-${document.manifest.document_id.value}.css`,
			content: fullCss
		}],
		diagnostics: context.diagnostics,
		supported: !hasErrors,
		generatedAt: (/* @__PURE__ */ new Date()).toISOString()
	};
}
function exportReactNode(node, document, context) {
	const diags = [];
	const className = `LH${escapeCssIdent(node.id.value)}`;
	const styleProps = [];
	const geom = geometryToCss(node);
	for (const [k, v] of Object.entries(geom)) {
		const camelKey = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
		styleProps.push(`${camelKey}: "${v}"`);
	}
	const flexCss = layoutToCss(node);
	for (const [k, v] of Object.entries(flexCss)) {
		if (k === "display") continue;
		const camelKey = k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
		styleProps.push(`${camelKey}: "${v}"`);
	}
	if (node.paint.kind === "solid") {
		const color = paintToCss(node.paint);
		if (color) styleProps.push(`backgroundColor: "${color}"`);
	}
	styleProps.push(`left: "${node.geometry.x}${CSS_UNIT}"`);
	styleProps.push(`top: "${node.geometry.y}${CSS_UNIT}"`);
	styleProps.push(`transform: "rotate(${node.geometry.rotation}rad)"`);
	const styleObj = `{${styleProps.join(",")}}`;
	let childrenJsx = "";
	for (const childId of node.children) {
		const child = document.manifest.pages.flatMap((p) => p.nodes).find((n) => n.id.value === childId.value);
		if (child) {
			const result = exportReactNode(child, document, context);
			const childClassName = `LH${escapeCssIdent(child.id.value)}`;
			childrenJsx += `<${childClassName} />\n`;
			diags.push(...result.diagnostics);
		}
	}
	return {
		component: `export const ${className} = () => React.createElement("div", { className: "lh-node lh-kind-${escapeCssIdent(node.kind)} lh-id-${escapeCssIdent(node.id.value)}", style: ${styleObj} }, ${childrenJsx ? childrenJsx.trim() : "null"});`,
		diagnostics: diags
	};
}
function exportReact(document, options) {
	const context = {
		document,
		options,
		tokenMap: /* @__PURE__ */ new Map(),
		componentMap: /* @__PURE__ */ new Map(),
		diagnostics: []
	};
	collectTokens(document, context);
	let componentCode = "";
	let diagnostics = [];
	for (const root of collectAllRootNodes(document)) {
		const result = exportReactNode(root, document, context);
		componentCode += result.component + "\n\n";
		diagnostics.push(...result.diagnostics);
	}
	const tsxContent = `import React from 'react';\nimport { createContext, useContext } from 'react';

export const TokenContext = createContext<Record<string, string>>({});

${componentCode}`;
	const hasErrors = diagnostics.some((d) => d.severity === "error");
	return {
		format: "react",
		revision: document.manifest.revision,
		documentId: document.manifest.document_id,
		files: [{
			path: `Document-${document.manifest.document_id.value}.tsx`,
			content: tsxContent
		}],
		diagnostics,
		supported: !hasErrors,
		generatedAt: (/* @__PURE__ */ new Date()).toISOString()
	};
}
var CSS_UNIT;
var init_html = __esmMin((() => {
	init_types$1();
	CSS_UNIT = "px";
}));
// packages/export/src/index.ts
var src_exports$4 = /* @__PURE__ */ __exportAll({
	SUPPORTED_LAYOUT_KINDS: () => SUPPORTED_LAYOUT_KINDS,
	SUPPORTED_NODE_KINDS: () => SUPPORTED_NODE_KINDS,
	exportHtml: () => exportHtml,
	exportReact: () => exportReact,
	isSupportedKind: () => isSupportedKind,
	isSupportedLayout: () => isSupportedLayout
});
var init_src$5 = __esmMin((() => {
	init_types$1();
	init_html();
}));
// packages/handoff/src/handoff.ts
function makeExportMetadata(document, format) {
	return {
		documentId: document.manifest.document_id,
		revision: document.manifest.revision,
		format,
		generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		sourceRevision: document.manifest.revision,
		sourceDocumentId: document.manifest.document_id
	};
}
function qualityFindingsFromReport(report) {
	return report.issues.map((issue) => ({
		ruleId: issue.ruleId,
		severity: issue.severity,
		nodeId: issue.nodeId,
		message: issue.message,
		source: "quality",
		revision: report.revision
	}));
}
function exportDiagnosticsToFindings(diagnostics, revision) {
	return diagnostics.map((d) => ({
		ruleId: d.ruleId,
		severity: d.severity,
		nodeId: d.nodeId,
		message: d.message,
		source: "export",
		suggestion: d.suggestion,
		revision
	}));
}
function findUnresolved(findings, options) {
	const unresolved = [];
	for (const f of findings) if (f.severity === "error" || f.severity === "warning") unresolved.push({
		ruleId: f.ruleId,
		severity: f.severity,
		nodeId: f.nodeId,
		message: f.message,
		reason: "No resolution applied in handoff artifact",
		exception: options.failOnErrors ? void 0 : "Exception documented by reviewer"
	});
	return unresolved;
}
function generateHandoffReport(document, options = {}) {
	const opts = {
		...DEFAULT_HANDOFF_OPTIONS,
		...options
	};
	const generatedAt = (/* @__PURE__ */ new Date()).toISOString();
	let qualityReport;
	let qualityFindings = [];
	if (opts.includeQuality) {
		qualityReport = auditDocument(document);
		qualityFindings = qualityFindingsFromReport(qualityReport);
	} else qualityReport = {
		documentId: document.manifest.document_id,
		revision: document.manifest.revision,
		ruleVersion: "1.0.0",
		generatedAt,
		issues: [],
		passed: true
	};
	let exportResult;
	let exportFindings = [];
	if (opts.includeExport) {
		exportResult = exportHtml(document, {
			format: "html",
			width: 1440,
			includeTokens: true,
			includeComponents: true,
			prettyPrint: true
		});
		exportFindings = exportDiagnosticsToFindings(exportResult.diagnostics, document.manifest.revision);
	} else exportResult = {
		format: "html",
		revision: document.manifest.revision,
		documentId: document.manifest.document_id,
		files: [],
		diagnostics: [],
		supported: true,
		generatedAt
	};
	const allFindings = [...qualityFindings, ...exportFindings];
	const unresolved = opts.includeUnresolved ? findUnresolved(allFindings, opts) : [];
	const hasErrors = allFindings.some((f) => f.severity === "error");
	const hasWarnings = allFindings.some((f) => f.severity === "warning");
	return {
		status: hasErrors ? "blocked" : hasWarnings ? "partial" : "complete",
		metadata: makeExportMetadata(document, exportResult.format),
		exportResult,
		qualityReport,
		findings: allFindings,
		unresolved,
		canDownload: true,
		generatedAt
	};
}
var init_handoff = __esmMin((() => {
	init_src$6();
	init_src$5();
	init_types$3();
}));
// packages/handoff/src/index.ts
var src_exports$3 = /* @__PURE__ */ __exportAll({
	DEFAULT_HANDOFF_OPTIONS: () => DEFAULT_HANDOFF_OPTIONS,
	generateHandoffReport: () => generateHandoffReport
});
var init_src$4 = __esmMin((() => {
	init_types$3();
	init_handoff();
}));
// packages/provider/src/errors.ts
var ProviderErrorCode, PROVIDER_ERROR_CODES, ProviderError;
var init_errors = __esmMin((() => {
	ProviderErrorCode = {
		PROVIDER_NOT_FOUND: "PROVIDER_NOT_FOUND",
		PROVIDER_DISABLED: "PROVIDER_DISABLED",
		PROVIDER_NOT_IMPLEMENTED: "PROVIDER_NOT_IMPLEMENTED",
		INVALID_INPUT: "INVALID_INPUT",
		AUTHENTICATION_REQUIRED: "AUTHENTICATION_REQUIRED",
		AUTHENTICATION_FAILED: "AUTHENTICATION_FAILED",
		ENDPOINT_UNREACHABLE: "ENDPOINT_UNREACHABLE",
		REQUEST_TIMEOUT: "REQUEST_TIMEOUT",
		REQUEST_CANCELLED: "REQUEST_CANCELLED",
		STREAM_ERROR: "STREAM_ERROR",
		CANCEL_ERROR: "CANCEL_ERROR",
		SCHEMA_VALIDATION_ERROR: "SCHEMA_VALIDATION_ERROR",
		INTERNAL_ERROR: "INTERNAL_ERROR",
		UNKNOWN_ERROR: "UNKNOWN_ERROR"
	};
	PROVIDER_ERROR_CODES = {
		PROVIDER_NOT_FOUND: {
			retryable: false,
			defaultMessage: "Provider not found."
		},
		PROVIDER_DISABLED: {
			retryable: false,
			defaultMessage: "Provider is disabled."
		},
		PROVIDER_NOT_IMPLEMENTED: {
			retryable: false,
			defaultMessage: "Provider does not implement this operation."
		},
		INVALID_INPUT: {
			retryable: false,
			defaultMessage: "Invalid input provided to provider."
		},
		AUTHENTICATION_REQUIRED: {
			retryable: false,
			defaultMessage: "Authentication is required for this provider."
		},
		AUTHENTICATION_FAILED: {
			retryable: false,
			defaultMessage: "Authentication failed for this provider."
		},
		ENDPOINT_UNREACHABLE: {
			retryable: true,
			defaultMessage: "Provider endpoint is unreachable."
		},
		REQUEST_TIMEOUT: {
			retryable: true,
			defaultMessage: "Provider request timed out."
		},
		REQUEST_CANCELLED: {
			retryable: false,
			defaultMessage: "Provider request was cancelled."
		},
		STREAM_ERROR: {
			retryable: true,
			defaultMessage: "Provider stream encountered an error."
		},
		CANCEL_ERROR: {
			retryable: false,
			defaultMessage: "Provider cancellation failed."
		},
		SCHEMA_VALIDATION_ERROR: {
			retryable: false,
			defaultMessage: "Provider response failed schema validation."
		},
		INTERNAL_ERROR: {
			retryable: true,
			defaultMessage: "Internal provider error."
		},
		UNKNOWN_ERROR: {
			retryable: true,
			defaultMessage: "An unknown provider error occurred."
		}
	};
	ProviderError = class extends Error {
		code;
		retryable;
		details;
		cause;
		constructor(code, message, opts) {
			const def = PROVIDER_ERROR_CODES[code];
			super(message ?? def.defaultMessage);
			this.name = "ProviderError";
			this.code = code;
			this.retryable = def.retryable;
			this.details = opts?.details;
			this.cause = opts?.cause;
		}
		toInfo() {
			return {
				code: this.code,
				message: this.message,
				retryable: this.retryable,
				details: this.details
			};
		}
	};
}));
// packages/provider/src/cancel.ts
function throwIfCancelled(signal) {
	if (signal?.cancelled) throw new Error("Operation cancelled");
}
// packages/provider/src/stream.ts
function nextSeq() {
	globalSeq += 1;
	return globalSeq;
}
function createStreamEvent(type, payload, message) {
	return {
		seq: nextSeq(),
		type,
		payload,
		message,
		timestamp: (/* @__PURE__ */ new Date()).toISOString()
	};
}
function chunkStreamEvent(chunk, message) {
	return createStreamEvent("chunk", chunk, message);
}
function toolCallStreamEvent(toolName, args, message) {
	return createStreamEvent("tool_call", {
		tool: toolName,
		args
	}, message);
}
function toolResultStreamEvent(toolName, result, message) {
	return createStreamEvent("tool_result", {
		tool: toolName,
		result
	}, message);
}
function progressStreamEvent(processed, total, message) {
	return createStreamEvent("progress", {
		processed,
		total
	}, message);
}
function doneStreamEvent(message) {
	return createStreamEvent("done", void 0, message);
}
var globalSeq;
var init_stream = __esmMin((() => {
	globalSeq = 0;
}));
// packages/provider/src/mock.ts
function textToBytes(text) {
	const bytes = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
	return bytes;
}
function deterministicHash(input) {
	let hash = 0;
	for (let i = 0; i < input.length; i++) {
		const char = input.charCodeAt(i);
		hash = (hash << 5) - hash + char;
		hash |= 0;
	}
	return Math.abs(hash);
}
function deterministicChoice(items, seed, index) {
	return items[deterministicHash(`${seed}:${index}`) % items.length];
}
function createDefaultMockConfig(id = "mock-provider-1", enabled = true) {
	return {
		id,
		name: "Mock Provider",
		kind: "mock",
		enabled,
		capabilities: {
			tools: [
				"read",
				"propose",
				"apply",
				"render",
				"cancel",
				"capabilities"
			],
			streaming: true,
			cancel: true,
			max_context_tokens: 8192,
			output_formats: [
				"png",
				"svg",
				"json"
			],
			auth_required: false,
			metadata: {
				provider: "mock",
				version: "0.1.0",
				deterministic: true
			}
		}
	};
}
var DEFAULT_SEED, MockProvider;
var init_mock = __esmMin((() => {
	init_errors();
	init_stream();
	DEFAULT_SEED = "layouthero-mock-v1";
	MockProvider = class {
		id;
		name;
		kind = "mock";
		enabled;
		capabilities;
		proposals = /* @__PURE__ */ new Map();
		cancelTokens = /* @__PURE__ */ new Set();
		seed;
		constructor(config, seed) {
			this.id = config.id;
			this.name = config.name;
			this.enabled = config.enabled;
			this.seed = seed ?? DEFAULT_SEED;
			this.capabilities = {
				tools: [
					"read",
					"propose",
					"apply",
					"render",
					"cancel",
					"capabilities"
				],
				streaming: true,
				cancel: true,
				max_context_tokens: 8192,
				output_formats: [
					"png",
					"svg",
					"json"
				],
				auth_required: false,
				metadata: {
					provider: "mock",
					version: "0.1.0",
					deterministic: true
				}
			};
			config.capabilities = { ...this.capabilities };
		}
		getCapabilities() {
			return { ...this.capabilities };
		}
		read(input, signal) {
			return this.withCancellation(signal, async () => {
				throwIfCancelled(signal);
				await Promise.resolve();
				const results = [];
				const total = 5;
				for (let i = 0; i < total; i++) {
					throwIfCancelled(signal);
					results.push({
						id: `mock-item-${i}`,
						title: `Mock Item ${i + 1}`,
						content: `Deterministic content for query "${input.query}" item ${i + 1} (seed: ${this.seed})`,
						score: .9 - i * .1
					});
				}
				if (input.limit !== void 0 && input.limit < results.length) results.length = input.limit;
				return {
					results,
					total
				};
			});
		}
		propose(input, signal) {
			return this.withCancellation(signal, async () => {
				throwIfCancelled(signal);
				await Promise.resolve();
				throwIfCancelled(signal);
				const proposalId = `prop-${deterministicHash(input.prompt + this.seed)}`;
				const operations = this.buildDeterministicOperations(input.prompt);
				const record = {
					proposal_id: proposalId,
					prompt: input.prompt,
					context: input.context,
					operations,
					created_at: (/* @__PURE__ */ new Date()).toISOString()
				};
				this.proposals.set(proposalId, record);
				throwIfCancelled(signal);
				return {
					proposal_id: proposalId,
					summary: `Mock proposal for: ${input.prompt.slice(0, 60)}${input.prompt.length > 60 ? "..." : ""}`,
					operations,
					diagnostics: []
				};
			});
		}
		apply(input, signal) {
			return this.withCancellation(signal, async () => {
				throwIfCancelled(signal);
				await Promise.resolve();
				const record = this.proposals.get(input.proposal_id);
				if (!record) throw new ProviderError(ProviderErrorCode.PROVIDER_NOT_FOUND, `Proposal "${input.proposal_id}" not found.`);
				if (input.expected_revision !== void 0 && input.expected_revision !== record.context.revision) throw new ProviderError(ProviderErrorCode.INVALID_INPUT, `Expected revision ${input.expected_revision} but proposal context revision is ${record.context.revision}.`, { details: {
					expected: input.expected_revision,
					actual: record.context.revision
				} });
				throwIfCancelled(signal);
				return {
					ok: true,
					revision: (record.context.revision ?? 0) + 1,
					changed_ids: record.operations.map((_op, idx) => `mock-op-${idx}`),
					diagnostics: []
				};
			});
		}
		render(input, signal) {
			return this.withCancellation(signal, async () => {
				throwIfCancelled(signal);
				await Promise.resolve();
				const format = input.format ?? "png";
				const width = input.width ?? 1440;
				const height = input.height ?? 900;
				const hash = deterministicHash(`${input.document_id}:${input.page_id ?? "root"}:${width}:${height}:${format}:${this.seed}`);
				const bytes = textToBytes(`Mock render of document ${input.document_id} at ${width}x${height} (${format}, seed-hash=${hash})`);
				return {
					format,
					data: bytes,
					byte_length: bytes.byteLength
				};
			});
		}
		streamPropose(input, onEvent, signal) {
			return this.withCancellation(signal, async () => {
				const proposalId = `prop-stream-${deterministicHash(input.prompt + this.seed)}`;
				const operations = this.buildDeterministicOperations(input.prompt);
				await this.emit(onEvent, createStreamEvent("start", void 0, "Starting mock propose stream"), signal);
				throwIfCancelled(signal);
				const summary = `Mock streamed proposal for: ${input.prompt.slice(0, 50)}...`;
				const words = summary.split(" ");
				for (let i = 0; i < words.length; i++) {
					throwIfCancelled(signal);
					await this.emit(onEvent, chunkStreamEvent(words[i] + (i < words.length - 1 ? " " : "")), signal);
					await this.emit(onEvent, progressStreamEvent(i + 1, words.length, `Streaming word ${i + 1} of ${words.length}`), signal);
				}
				throwIfCancelled(signal);
				await this.emit(onEvent, toolCallStreamEvent("propose", { prompt: input.prompt }, "Calling propose tool"), signal);
				await this.emit(onEvent, toolResultStreamEvent("propose", {
					operations,
					proposal_id: proposalId
				}, "Propose tool completed"), signal);
				const record = {
					proposal_id: proposalId,
					prompt: input.prompt,
					context: input.context,
					operations,
					created_at: (/* @__PURE__ */ new Date()).toISOString()
				};
				this.proposals.set(proposalId, record);
				await this.emit(onEvent, doneStreamEvent("Mock propose stream completed"), signal);
				throwIfCancelled(signal);
				return {
					proposal_id: proposalId,
					summary,
					operations,
					diagnostics: []
				};
			});
		}
		streamRender(input, onEvent, signal) {
			return this.withCancellation(signal, async () => {
				const format = input.format ?? "png";
				const width = input.width ?? 1440;
				const height = input.height ?? 900;
				await this.emit(onEvent, createStreamEvent("start", void 0, `Starting mock render stream (${format})`), signal);
				const steps = [
					"analyzing document",
					"computing layout",
					"rasterizing",
					"encoding output"
				];
				for (let i = 0; i < steps.length; i++) {
					throwIfCancelled(signal);
					await this.emit(onEvent, progressStreamEvent(i + 1, steps.length, steps[i]), signal);
					await this.emit(onEvent, chunkStreamEvent(`[${steps[i]}] `), signal);
				}
				throwIfCancelled(signal);
				const hash = deterministicHash(`${input.document_id}:${input.page_id ?? "root"}:${width}:${height}:${format}:${this.seed}`);
				const bytes = textToBytes(`Mock render of document ${input.document_id} at ${width}x${height} (${format}, seed-hash=${hash})`);
				await this.emit(onEvent, doneStreamEvent(`Mock render completed: ${bytes.byteLength} bytes`), signal);
				throwIfCancelled(signal);
				return {
					format,
					data: bytes,
					byte_length: bytes.byteLength
				};
			});
		}
		cancel(signal) {
			signal.cancel();
			this.cancelTokens.add(signal);
		}
		dispose() {
			this.proposals.clear();
			for (const token of this.cancelTokens) token.cancel();
			this.cancelTokens.clear();
		}
		async withCancellation(signal, operation) {
			if (!signal) return operation();
			if (signal.cancelled) throw new ProviderError(ProviderErrorCode.REQUEST_CANCELLED, "Operation was cancelled.");
			return Promise.race([operation(), new Promise((_, reject) => {
				const unsub = signal.onCancel(() => {
					unsub();
					reject(new ProviderError(ProviderErrorCode.REQUEST_CANCELLED, "Operation was cancelled."));
				});
			})]);
		}
		async emit(handler, event, signal) {
			if (!handler) return;
			throwIfCancelled(signal);
			const result = handler(event);
			if (result instanceof Promise) await result;
			throwIfCancelled(signal);
		}
		buildDeterministicOperations(prompt) {
			const hash = deterministicHash(prompt + this.seed);
			const opCount = 2 + hash % 4;
			const ops = [];
			const opTypes = [
				"createNode",
				"updateNode",
				"setStyle",
				"createToken"
			];
			for (let i = 0; i < opCount; i++) {
				const opType = deterministicChoice(opTypes, this.seed, i);
				ops.push({
					op: opType,
					id: `mock-op-${i}`,
					target_id: `mock-target-${i}`,
					properties: {
						name: `Mock ${opType} ${i}`,
						deterministic: true,
						seed_hash: hash
					}
				});
			}
			return ops;
		}
	};
}));
// packages/provider/src/index.ts
var src_exports$2 = /* @__PURE__ */ __exportAll({
	MockProvider: () => MockProvider,
	PROVIDER_ERROR_CODES: () => PROVIDER_ERROR_CODES,
	ProviderError: () => ProviderError,
	ProviderErrorCode: () => ProviderErrorCode,
	chunkStreamEvent: () => chunkStreamEvent,
	createDefaultMockConfig: () => createDefaultMockConfig,
	createStreamEvent: () => createStreamEvent,
	doneStreamEvent: () => doneStreamEvent,
	progressStreamEvent: () => progressStreamEvent,
	throwIfCancelled: () => throwIfCancelled,
	toolCallStreamEvent: () => toolCallStreamEvent,
	toolResultStreamEvent: () => toolResultStreamEvent
});
var init_src$3 = __esmMin((() => {
	init_errors();
	init_stream();
	init_mock();
}));
// packages/proposal/src/diff.ts
function collectNodesMap(doc) {
	const map = /* @__PURE__ */ new Map();
	for (const page of doc.manifest.pages) for (const node of page.nodes) map.set(node.id.value, node);
	for (const comp of doc.components) for (const node of comp.nodes) map.set(node.id.value, node);
	return map;
}
function collectLocations(doc) {
	const locations = /* @__PURE__ */ new Map();
	for (const page of doc.manifest.pages) {
		const byId = new Map(page.nodes.map((node) => [node.id.value, node]));
		const rootOf = (node) => {
			let current = node;
			const seen = /* @__PURE__ */ new Set();
			while (current.parent_id && !seen.has(current.id.value)) {
				seen.add(current.id.value);
				const parent = byId.get(current.parent_id.value);
				if (!parent) return current.id;
				current = parent;
			}
			return current.id;
		};
		for (const node of page.nodes) locations.set(node.id.value, {
			pageId: page.id,
			rootFrameId: rootOf(node)
		});
	}
	return locations;
}
function uniqueIds(ids) {
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const id of ids) {
		if (seen.has(id.value)) continue;
		seen.add(id.value);
		out.push(id);
	}
	return out;
}
function computeProposalDiff(base, proposed) {
	const baseMap = collectNodesMap(base);
	const nextMap = collectNodesMap(proposed);
	const added_ids = [];
	const removed_ids = [];
	const modified_ids = [];
	for (const [idStr, nextNode] of nextMap.entries()) {
		const baseNode = baseMap.get(idStr);
		if (!baseNode) added_ids.push(nextNode.id);
		else if (canonicalJson(baseNode) !== canonicalJson(nextNode)) modified_ids.push(nextNode.id);
	}
	for (const [idStr, baseNode] of baseMap.entries()) if (!nextMap.has(idStr)) removed_ids.push(baseNode.id);
	const baseTokens = new Map(base.tokens.map((t) => [t.id.value, t]));
	const nextTokens = new Map(proposed.tokens.map((t) => [t.id.value, t]));
	for (const [idStr, nextTok] of nextTokens.entries()) {
		const baseTok = baseTokens.get(idStr);
		if (!baseTok) added_ids.push(nextTok.id);
		else if (canonicalJson(baseTok) !== canonicalJson(nextTok)) modified_ids.push(nextTok.id);
	}
	for (const [idStr, baseTok] of baseTokens.entries()) if (!nextTokens.has(idStr)) removed_ids.push(baseTok.id);
	if ((base.manifest.artwork_theme ?? "light") !== (proposed.manifest.artwork_theme ?? "light")) modified_ids.push(proposed.manifest.document_id);
	const baseComps = new Map(base.components.map((c) => [c.id.value, c]));
	const nextComps = new Map(proposed.components.map((c) => [c.id.value, c]));
	for (const [idStr, nextComp] of nextComps.entries()) {
		const baseComp = baseComps.get(idStr);
		if (!baseComp) added_ids.push(nextComp.id);
		else if (canonicalJson(baseComp) !== canonicalJson(nextComp)) modified_ids.push(nextComp.id);
	}
	for (const [idStr, baseComp] of baseComps.entries()) if (!nextComps.has(idStr)) removed_ids.push(baseComp.id);
	const affected_instance_ids = affectedInstanceIds(base, proposed);
	const dependency_counts = {};
	if (affected_instance_ids.length > 0 || canonicalJson(base.components) !== canonicalJson(proposed.components)) for (const comp of proposed.components) {
		const usage = componentUsage(proposed, comp.id);
		if (usage.instance_ids.length > 0) dependency_counts[comp.id.value] = usage.instance_ids.length;
	}
	const baseLocations = collectLocations(base);
	const nextLocations = collectLocations(proposed);
	const pageIds = [];
	const frameIds = [];
	const mark = (nodeId) => {
		const loc = nextLocations.get(nodeId) ?? baseLocations.get(nodeId);
		if (!loc) return;
		pageIds.push(loc.pageId);
		frameIds.push(loc.rootFrameId);
	};
	for (const id of [
		...added_ids,
		...removed_ids,
		...modified_ids
	]) mark(id.value);
	for (const id of affected_instance_ids) mark(id.value);
	if (modified_ids.some((id) => id.value === proposed.manifest.document_id.value)) for (const page of proposed.manifest.pages) {
		pageIds.push(page.id);
		for (const rootId of page.ordered_root_ids) frameIds.push(rootId);
	}
	const affected_page_ids = uniqueIds(pageIds);
	const affected_frame_ids = uniqueIds(frameIds);
	const diff = {
		added_ids,
		removed_ids,
		modified_ids,
		...affected_instance_ids.length > 0 ? { affected_instance_ids } : {},
		...Object.keys(dependency_counts).length > 0 ? { dependency_counts } : {},
		affected_page_ids,
		affected_frame_ids
	};
	return {
		added_ids: diff.added_ids,
		removed_ids: diff.removed_ids,
		modified_ids: diff.modified_ids,
		...diff.affected_instance_ids ? { affected_instance_ids: diff.affected_instance_ids } : {},
		...diff.dependency_counts ? { dependency_counts: diff.dependency_counts } : {},
		affected_page_ids,
		affected_frame_ids
	};
}
var init_diff = __esmMin((() => {
	init_src$7();
}));
// packages/proposal/src/apply.ts
var ProposalEngine;
var init_apply = __esmMin((() => {
	init_diff();
	ProposalEngine = class {
		proposals = /* @__PURE__ */ new Map();
		options;
		constructor(options = {}) {
			this.options = {
				max_operations: options.max_operations ?? 500,
				require_approval: options.require_approval ?? true,
				default_actor_id: options.default_actor_id ?? "local-owner"
			};
		}
		/**
		* Build an isolated preview document (deep clone, base untouched) plus its diff.
		* Used for visual before/after diff previews; never stores a proposal.
		*/
		previewOperations(base, operations) {
			if (operations.length === 0) return {
				ok: false,
				error: {
					code: "EMPTY_OPERATIONS",
					message: "Proposal requires at least one operation."
				}
			};
			if (operations.length > this.options.max_operations) return {
				ok: false,
				error: {
					code: "OPERATIONS_EXCEED_LIMIT",
					message: `Proposal exceeds max ${this.options.max_operations} operations (got ${operations.length}).`
				}
			};
			const proposed = structuredClone(base);
			for (const op of operations) {
				const err = this.applyOperationToDoc(proposed, op);
				if (err) return {
					ok: false,
					error: {
						code: "INVALID_OPERATION",
						message: err
					}
				};
			}
			return {
				ok: true,
				value: {
					document: proposed,
					diff: computeProposalDiff(base, proposed)
				}
			};
		}
		/** Create an isolated proposal diff from a base document and operations. No mutation. */
		createProposal(base, operations, context, proposalId) {
			const preview = this.previewOperations(base, operations);
			if (!preview.ok) return preview;
			const { diff } = preview.value;
			const id = proposalId ?? `prop-${crypto.randomUUID?.() ?? this.fallbackId()}`;
			const now = (/* @__PURE__ */ new Date()).toISOString();
			const proposal = {
				id,
				document_id: base.manifest.document_id,
				base_revision: base.manifest.revision,
				context,
				diff,
				operations: [...operations],
				status: "draft",
				created_at: now,
				updated_at: now
			};
			this.proposals.set(id, proposal);
			return {
				ok: true,
				value: proposal
			};
		}
		/** Get a proposal by id. */
		getProposal(id) {
			return this.proposals.get(id);
		}
		/** List all proposals, newest first. */
		listProposals() {
			return Array.from(this.proposals.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
		}
		/** Reject a proposal (marks rejected, no document mutation). */
		rejectProposal(id) {
			const proposal = this.proposals.get(id);
			if (!proposal) return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_FOUND",
					message: `Proposal "${id}" not found.`
				}
			};
			if (proposal.status === "applied") return {
				ok: false,
				error: {
					code: "PROPOSAL_ALREADY_APPLIED",
					message: `Proposal "${id}" already applied.`
				}
			};
			proposal.status = "rejected";
			proposal.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			return {
				ok: true,
				value: proposal
			};
		}
		/** Revoke a draft/review proposal before apply (no document mutation). */
		revokeProposal(id) {
			const proposal = this.proposals.get(id);
			if (!proposal) return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_FOUND",
					message: `Proposal "${id}" not found.`
				}
			};
			if (proposal.status !== "draft" && proposal.status !== "review") return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_DRAFT",
					message: `Proposal "${id}" is ${proposal.status}.`
				}
			};
			proposal.status = "revoked";
			proposal.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			return {
				ok: true,
				value: proposal
			};
		}
		/**
		* Apply a proposal through the DocumentStore.
		* Stale-conflict guard: proposal.base_revision must equal store current revision.
		* Dependency-safe: reports dependency_counts in the diff; apply proceeds but caller can inspect.
		*/
		applyProposal(store, proposalId, actorId, singleUseApprovalId) {
			const proposal = this.proposals.get(proposalId);
			if (!proposal) return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_FOUND",
					message: `Proposal "${proposalId}" not found.`
				}
			};
			if (proposal.status === "applied") return {
				ok: false,
				error: {
					code: "PROPOSAL_ALREADY_APPLIED",
					message: `Proposal "${proposalId}" already applied.`
				}
			};
			if (proposal.status !== "draft" && proposal.status !== "review") return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_DRAFT",
					message: `Proposal "${proposalId}" is ${proposal.status}.`
				}
			};
			const currentRevision = store.getRevision();
			if (proposal.base_revision !== currentRevision) return {
				ok: false,
				error: {
					code: "STALE_CONFLICT",
					expected_revision: proposal.base_revision,
					current_revision: currentRevision,
					message: `Proposal "${proposalId}" was built on revision ${proposal.base_revision}, but document is at ${currentRevision}.`
				}
			};
			const batch = {
				expected_revision: currentRevision,
				operations: [...proposal.operations],
				actor: {
					id: actorId ?? this.options.default_actor_id,
					kind: "owner",
					scopes: [
						"preview",
						"write",
						"undo_redo"
					]
				},
				...singleUseApprovalId ? { approval: {
					id: singleUseApprovalId,
					actor_id: actorId ?? this.options.default_actor_id,
					expected_revision: currentRevision,
					operations_digest: "",
					single_use: true
				} } : {}
			};
			const result = store.applyBatch(batch);
			if (!result.ok) return {
				ok: false,
				error: {
					code: result.error.code,
					message: result.error.message
				}
			};
			proposal.status = "applied";
			proposal.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			return {
				ok: true,
				value: result.value
			};
		}
		/** Undo the last applied proposal's batch via the store. */
		undoProposal(store, proposalId) {
			const proposal = this.proposals.get(proposalId);
			if (!proposal) return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_FOUND",
					message: `Proposal "${proposalId}" not found.`
				}
			};
			if (proposal.status !== "applied") return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_APPLIED",
					message: `Proposal "${proposalId}" is ${proposal.status}.`
				}
			};
			const currentRevision = store.getRevision();
			if (proposal.base_revision !== currentRevision - 1) return {
				ok: false,
				error: {
					code: "STALE_CONFLICT",
					expected_revision: currentRevision - 1,
					current_revision: currentRevision,
					message: `Cannot undo proposal "${proposalId}": document has moved past its applied revision.`
				}
			};
			const result = store.undo({
				expected_revision: currentRevision,
				undo_ref: proposal.base_revision
			});
			if (!result.ok) return {
				ok: false,
				error: {
					code: result.error.code,
					message: result.error.message
				}
			};
			proposal.status = "superseded";
			proposal.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			return {
				ok: true,
				value: result.value
			};
		}
		/** Mark a draft proposal as review-ready (caller inspects diff before apply). */
		setReview(proposalId) {
			const proposal = this.proposals.get(proposalId);
			if (!proposal) return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_FOUND",
					message: `Proposal "${proposalId}" not found.`
				}
			};
			if (proposal.status !== "draft") return {
				ok: false,
				error: {
					code: "PROPOSAL_NOT_DRAFT",
					message: `Proposal "${proposalId}" is ${proposal.status}.`
				}
			};
			proposal.status = "review";
			proposal.updated_at = (/* @__PURE__ */ new Date()).toISOString();
			return {
				ok: true,
				value: proposal
			};
		}
		clear() {
			this.proposals.clear();
		}
		get size() {
			return this.proposals.size;
		}
		applyOperationToDoc(doc, op) {
			switch (op.kind) {
				case "CreatePage":
				case "RenamePage": return `Unsupported operation kind ${op.kind}`;
				case "CreateNode": {
					if (op.page_id != null) return "Unsupported operation: CreateNode.page_id";
					const idExists = (doc, id) => {
						if (doc.manifest.document_id.value === id.value || doc.manifest.project_id.value === id.value) return true;
						if (doc.manifest.pages.some((p) => p.id.value === id.value || p.nodes.some((n) => n.id.value === id.value))) return true;
						if (doc.tokens.some((t) => t.id.value === id.value)) return true;
						if (doc.components.some((c) => c.id.value === id.value || c.nodes.some((n) => n.id.value === id.value))) return true;
						return false;
					};
					if (idExists(doc, op.node.id)) return `Duplicate node id ${op.node.id.value}`;
					const newNode = structuredClone(op.node);
					if (newNode.parent_id !== null) {
						let loc;
						for (let i = 0; i < doc.manifest.pages.length; i++) if (doc.manifest.pages[i].nodes.some((n) => n.id.value === newNode.parent_id.value)) {
							loc = {
								kind: "page",
								index: i
							};
							break;
						}
						if (!loc) {
							for (let i = 0; i < doc.components.length; i++) if (doc.components[i].nodes.some((n) => n.id.value === newNode.parent_id.value)) {
								loc = {
									kind: "component",
									index: i
								};
								break;
							}
						}
						if (!loc) return `Parent node ${newNode.parent_id.value} not found`;
						const nodes = loc.kind === "page" ? doc.manifest.pages[loc.index].nodes : doc.components[loc.index].nodes;
						nodes.push(newNode);
						const parent = nodes.find((n) => n.id.value === newNode.parent_id.value);
						if (parent && !parent.children.some((c) => c.value === newNode.id.value)) parent.children.push(structuredClone(newNode.id));
					} else {
						if (doc.manifest.pages.length === 0) return "Document has no pages";
						doc.manifest.pages[0].nodes.push(newNode);
						if (!doc.manifest.pages[0].ordered_root_ids.some((r) => r.value === newNode.id.value)) doc.manifest.pages[0].ordered_root_ids.push(structuredClone(newNode.id));
					}
					return null;
				}
				case "UpdateNode": {
					let found = false;
					for (const page of doc.manifest.pages) {
						const node = page.nodes.find((n) => n.id.value === op.id.value);
						if (node) {
							Object.assign(node, structuredClone(op.patch));
							found = true;
							break;
						}
					}
					if (!found) for (const comp of doc.components) {
						const node = comp.nodes.find((n) => n.id.value === op.id.value);
						if (node) {
							Object.assign(node, structuredClone(op.patch));
							found = true;
							break;
						}
					}
					if (!found) return `Node ${op.id.value} not found`;
					return null;
				}
				case "DeleteNode":
					for (const page of doc.manifest.pages) {
						const idx = page.nodes.findIndex((n) => n.id.value === op.id.value);
						if (idx >= 0) {
							page.nodes.splice(idx, 1);
							return null;
						}
					}
					for (const comp of doc.components) {
						const idx = comp.nodes.findIndex((n) => n.id.value === op.id.value);
						if (idx >= 0) {
							comp.nodes.splice(idx, 1);
							return null;
						}
					}
					return `Node ${op.id.value} not found`;
				case "SetLayout": {
					const node = this.findNodeAny(doc, op.id);
					if (!node) return `Node ${op.id.value} not found`;
					node.layout = structuredClone(op.layout);
					return null;
				}
				case "SetStyle": {
					const node = this.findNodeAny(doc, op.id);
					if (!node) return `Node ${op.id.value} not found`;
					node.paint = structuredClone(op.paint);
					return null;
				}
				case "CreateToken":
					if (doc.tokens.some((t) => t.id.value === op.token.id.value)) return `Duplicate token id ${op.token.id.value}`;
					doc.tokens.push(structuredClone(op.token));
					return null;
				case "UpdateToken": {
					const tok = doc.tokens.find((t) => t.id.value === op.id.value);
					if (!tok) return `Token ${op.id.value} not found`;
					Object.assign(tok, structuredClone(op.patch));
					return null;
				}
				case "DeleteToken": {
					const idx = doc.tokens.findIndex((t) => t.id.value === op.id.value);
					if (idx < 0) return `Token ${op.id.value} not found`;
					doc.tokens.splice(idx, 1);
					return null;
				}
				case "SetArtworkTheme":
					doc.manifest.artwork_theme = op.theme;
					return null;
				case "CreateComponent":
					if (doc.components.some((c) => c.id.value === op.component.id.value)) return `Duplicate component id ${op.component.id.value}`;
					doc.components.push(structuredClone(op.component));
					return null;
				case "UpdateComponent": {
					const comp = doc.components.find((c) => c.id.value === op.id.value);
					if (!comp) return `Component ${op.id.value} not found`;
					Object.assign(comp, structuredClone(op.patch));
					return null;
				}
				case "DeleteComponent": {
					const idx = doc.components.findIndex((c) => c.id.value === op.id.value);
					if (idx < 0) return `Component ${op.id.value} not found`;
					doc.components.splice(idx, 1);
					return null;
				}
				default: return `Unsupported operation kind ${op.kind}`;
			}
		}
		findNodeAny(doc, id) {
			for (const page of doc.manifest.pages) {
				const n = page.nodes.find((node) => node.id.value === id.value);
				if (n) return n;
			}
			for (const comp of doc.components) {
				const n = comp.nodes.find((node) => node.id.value === id.value);
				if (n) return n;
			}
		}
		fallbackId() {
			const bytes = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16));
			let binary = "";
			for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
			return btoa(binary).replace(/[+/=]/g, "").slice(0, 22);
		}
	};
}));
// packages/proposal/src/index.ts
var src_exports$1 = /* @__PURE__ */ __exportAll({
	ProposalEngine: () => ProposalEngine,
	computeProposalDiff: () => computeProposalDiff
});
var init_src$2 = __esmMin((() => {
	init_apply();
	init_diff();
}));
// packages/permissions/src/types.ts
var ROLE_SCOPES;
var init_types = __esmMin((() => {
	ROLE_SCOPES = {
		owner: [
			"preview",
			"write",
			"undo_redo",
			"audit_read"
		],
		editor: [
			"preview",
			"write",
			"undo_redo",
			"audit_read"
		],
		viewer: ["preview", "audit_read"],
		ai_agent: ["preview", "write"],
		mcp_tool: ["preview", "write"],
		plugin: ["preview"]
	};
}));
// packages/permissions/src/adversarial.ts
function redactAuditString(value) {
	return value.replace(SECRET_VALUE_RE, "[REDACTED]");
}
function redactAuditValue(value) {
	if (typeof value === "string") return redactAuditString(value);
	if (Array.isArray(value)) return value.map((item) => redactAuditValue(item));
	if (value && typeof value === "object") {
		const out = {};
		for (const [key, item] of Object.entries(value)) out[key] = SECRET_KEY_RE.test(key) ? "[REDACTED]" : redactAuditValue(item);
		return out;
	}
	return value;
}
function redactAuditMetadata(metadata) {
	return redactAuditValue(metadata);
}
var SECRET_KEY_RE, SECRET_VALUE_RE;
var init_adversarial = __esmMin((() => {
	SECRET_KEY_RE = /secret|token|password|passwd|credential|authorization|api[_-]?key|auth/i;
	SECRET_VALUE_RE = /\b(sk-[A-Za-z0-9_-]{6,}|ghp_[A-Za-z0-9]{6,}|AIza[A-Za-z0-9_-]{6,}|Bearer\s+[A-Za-z0-9._-]+)\b/g;
}));
// packages/permissions/src/manager.ts
function createId$1() {
	return `id-${crypto.randomUUID?.() ?? fallbackId$1()}`;
}
function fallbackId$1() {
	const bytes = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16));
	let binary = "";
	for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
	return btoa(binary).replace(/[+/=]/g, "").slice(0, 22);
}
function createPermissionManager(options) {
	return new PermissionManagerImpl(options);
}
var PermissionManagerImpl;
var init_manager = __esmMin((() => {
	init_types();
	init_adversarial();
	PermissionManagerImpl = class {
		actorId;
		actorKind;
		grants = /* @__PURE__ */ new Map();
		auditLog = [];
		approvals = /* @__PURE__ */ new Map();
		constructor(options) {
			this.actorId = options.actor_id;
			this.actorKind = options.actor_kind;
		}
		can(scope, resource_id) {
			if (!ROLE_SCOPES[this.actorKind].includes(scope)) {
				this.audit(`permission:${scope}`, "denied", resource_id, `actor '${this.actorId}' lacks scope '${scope}'`);
				return {
					ok: false,
					reason: `actor '${this.actorId}' lacks scope '${scope}'`
				};
			}
			const grant = this.findGrant(scope, resource_id);
			if (grant && grant.revoked) {
				this.audit(`permission:${scope}`, "denied", resource_id, `grant revoked for scope '${scope}'`);
				return {
					ok: false,
					reason: `grant revoked for scope '${scope}'`
				};
			}
			if (resource_id !== void 0 && (!grant || grant.revoked)) {
				this.audit(`permission:${scope}`, "denied", resource_id, `no active grant for scope '${scope}'`);
				return {
					ok: false,
					reason: `no active grant for scope '${scope}'`
				};
			}
			this.audit(`permission:${scope}`, "allowed", resource_id);
			return { ok: true };
		}
		grant(scope, granted_by, resource_id) {
			const id = createId$1();
			const now = (/* @__PURE__ */ new Date()).toISOString();
			const g = {
				id,
				actor_id: this.actorId,
				scope,
				resource_id,
				granted_by,
				granted_at: now,
				revoked: false
			};
			this.grants.set(id, g);
			this.audit(`grant:${scope}`, "allowed", resource_id, `granted by ${granted_by}`);
			return g;
		}
		revoke(grant_id, reason) {
			const g = this.grants.get(grant_id);
			if (!g) return false;
			g.revoked = true;
			g.revoked_at = (/* @__PURE__ */ new Date()).toISOString();
			g.revoke_reason = reason;
			this.audit(`revoke:${g.scope}`, "allowed", g.resource_id, reason);
			return true;
		}
		listGrants() {
			return Array.from(this.grants.values());
		}
		audit(action, result, resource_id, reason, metadata) {
			const entry = {
				id: createId$1(),
				actor_id: this.actorId,
				actor_kind: this.actorKind,
				action,
				resource_id,
				result,
				reason: reason !== void 0 ? redactAuditString(reason) : void 0,
				timestamp: (/* @__PURE__ */ new Date()).toISOString(),
				...metadata ? { metadata: redactAuditMetadata(metadata) } : {}
			};
			this.auditLog.push(entry);
			return entry;
		}
		getAuditLog() {
			return [...this.auditLog];
		}
		createApproval(expected_revision, operations_digest) {
			const id = createId$1();
			const now = (/* @__PURE__ */ new Date()).toISOString();
			const approval = {
				id,
				actor_id: this.actorId,
				expected_revision,
				operations_digest,
				single_use: true,
				consumed: false,
				created_at: now
			};
			this.approvals.set(id, approval);
			this.audit(`create_approval`, "allowed", void 0, `approval ${id} created`);
			return approval;
		}
		consumeApproval(approval_id, actor_id, expected_revision, operations_digest) {
			const a = this.approvals.get(approval_id);
			if (!a) {
				this.audit(`consume_approval:${approval_id}`, "denied", void 0, "approval not found");
				return false;
			}
			if (a.consumed) {
				this.audit(`consume_approval:${approval_id}`, "denied", void 0, "approval already consumed");
				return false;
			}
			if (a.actor_id !== actor_id) {
				this.audit(`consume_approval:${approval_id}`, "denied", void 0, "actor mismatch");
				return false;
			}
			if (a.expected_revision !== expected_revision) {
				this.audit(`consume_approval:${approval_id}`, "denied", void 0, "revision mismatch");
				return false;
			}
			if (a.operations_digest !== operations_digest) {
				this.audit(`consume_approval:${approval_id}`, "denied", void 0, "digest mismatch");
				return false;
			}
			a.consumed = true;
			a.consumed_at = (/* @__PURE__ */ new Date()).toISOString();
			this.audit(`consume_approval:${approval_id}`, "allowed", void 0, "approval consumed");
			return true;
		}
		clear() {
			this.grants.clear();
			this.auditLog = [];
			this.approvals.clear();
		}
		findGrant(scope, resource_id) {
			for (const g of this.grants.values()) {
				if (g.scope === scope && g.resource_id?.value === resource_id?.value) return g;
				if (g.scope === scope && !resource_id) return g;
			}
		}
	};
}));
// packages/permissions/src/index.ts
var init_src$1 = __esmMin((() => {
	init_types();
	init_manager();
	init_adversarial();
}));
// packages/mcp/src/server.ts
function createId() {
	return `mcp-${crypto.randomUUID?.() ?? fallbackId()}`;
}
function fallbackId() {
	const bytes = crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(16));
	let binary = "";
	for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
	return btoa(binary).replace(/[+/=]/g, "").slice(0, 22);
}
function okResult(id, result) {
	return {
		jsonrpc: "2.0",
		id,
		result
	};
}
function errResult(id, code, message) {
	return {
		jsonrpc: "2.0",
		id,
		error: {
			code,
			message
		}
	};
}
function roleFromActorKind(actorKind) {
	if (actorKind && actorKind in ROLE_SCOPES) return actorKind;
	return "mcp_tool";
}
function createMcpServer(options) {
	return new McpServerImpl(options);
}
/**
* Line-framed stdio MCP loop: one JSON-RPC message per input line,
* one JSON response line per request (notifications produce no output).
*/
async function serveStdio(server, io) {
	await server.start();
	try {
		for await (const rawLine of io.lines) {
			const line = rawLine.trim();
			if (!line) continue;
			const response = await server.handleRequest(line);
			if (response !== null) io.writeLine(response);
		}
	} finally {
		await server.stop();
	}
}
function buildDefaultTools(store, provider, engine) {
	return [
		{
			name: "read",
			version: "1.0.0",
			description: "Read document state at current revision",
			inputSchema: {
				type: "object",
				properties: {},
				required: [],
				additionalProperties: false
			},
			requiredScope: "preview",
			handler: async () => {
				const doc = store.getDocument();
				return {
					revision: store.getRevision(),
					document_id: doc.manifest.document_id.value,
					project_id: doc.manifest.project_id.value,
					title: doc.manifest.title
				};
			}
		},
		{
			name: "propose",
			version: "1.0.0",
			description: "Create an isolated proposal diff without mutating the document",
			inputSchema: {
				type: "object",
				properties: {
					operations: { type: "array" },
					brief: { type: "string" }
				},
				required: ["operations"],
				additionalProperties: false
			},
			requiredScope: "preview",
			handler: async (args) => {
				const ops = args.operations ?? [];
				const ctx = {
					brief: args.brief ?? "MCP proposal",
					selectedFrameIds: [],
					selectedTokenIds: [],
					assetIds: [],
					revision: String(store.getRevision()),
					previewSizeEstimate: ops.length
				};
				const base = store.getDocument();
				const result = engine.createProposal(base, ops, ctx);
				if (!result.ok) throw new Error(result.error.message);
				return {
					proposal_id: result.value.id,
					base_revision: result.value.base_revision,
					status: result.value.status,
					diff: result.value.diff
				};
			}
		},
		{
			name: "apply",
			version: "1.0.0",
			description: "Apply an approved proposal once through the DocumentStore",
			inputSchema: {
				type: "object",
				properties: {
					proposal_id: { type: "string" },
					actor_id: { type: "string" }
				},
				required: ["proposal_id", "actor_id"],
				additionalProperties: false
			},
			requiredScope: "write",
			handler: async (args, session) => {
				const proposalId = args.proposal_id;
				const actorId = args.actor_id ?? session.actorId;
				if (!engine.getProposal(proposalId)) throw new Error(`Proposal ${proposalId} not found`);
				const result = engine.applyProposal(store, proposalId, actorId);
				if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
				return {
					proposal_id: proposalId,
					status: "applied",
					revision: result.value.revision,
					changed_ids: result.value.changed_ids
				};
			}
		},
		{
			name: "reject",
			version: "1.0.0",
			description: "Reject a draft/review proposal without mutating the document",
			inputSchema: {
				type: "object",
				properties: { proposal_id: { type: "string" } },
				required: ["proposal_id"],
				additionalProperties: false
			},
			requiredScope: "write",
			handler: async (args) => {
				const proposalId = args.proposal_id;
				const result = engine.rejectProposal(proposalId);
				if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
				return {
					proposal_id: proposalId,
					status: result.value.status
				};
			}
		},
		{
			name: "undo",
			version: "1.0.0",
			description: "Undo an applied proposal as a new monotonic revision",
			inputSchema: {
				type: "object",
				properties: { proposal_id: { type: "string" } },
				required: ["proposal_id"],
				additionalProperties: false
			},
			requiredScope: "undo_redo",
			handler: async (args) => {
				const proposalId = args.proposal_id;
				const result = engine.undoProposal(store, proposalId);
				if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
				return {
					proposal_id: proposalId,
					status: "superseded",
					revision: result.value.revision
				};
			}
		},
		{
			name: "render",
			version: "1.0.0",
			description: "Render document through provider render capability",
			inputSchema: {
				type: "object",
				properties: { format: { type: "string" } },
				required: ["format"],
				additionalProperties: false
			},
			requiredScope: "preview",
			handler: async (args) => {
				const format = args.format ?? "json";
				const doc = store.getDocument();
				const out = await provider.render({
					document_id: doc.manifest.document_id.value,
					format
				});
				return {
					format,
					data: out.data,
					byte_length: out.byte_length
				};
			}
		}
	];
}
var PARSE_ERROR, INVALID_REQUEST, METHOD_NOT_FOUND, INTERNAL_ERROR, FORBIDDEN, McpServerImpl;
var init_server = __esmMin((() => {
	init_src$2();
	init_src$1();
	PARSE_ERROR = -32700;
	INVALID_REQUEST = -32600;
	METHOD_NOT_FOUND = -32601;
	INTERNAL_ERROR = -32603;
	FORBIDDEN = -32001;
	McpServerImpl = class {
		tools = /* @__PURE__ */ new Map();
		sessions = /* @__PURE__ */ new Map();
		transport;
		actorId;
		actorKind;
		permissions;
		listening = false;
		server;
		constructor(options) {
			this.transport = options.transport;
			this.actorId = options.actorId ?? "mcp-client";
			this.actorKind = options.actorKind ?? "mcp_tool";
			this.permissions = options.permissions ?? createPermissionManager({
				actor_id: this.actorId,
				actor_kind: roleFromActorKind(options.actorKind)
			});
		}
		start() {
			this.listening = true;
			return Promise.resolve();
		}
		stop() {
			this.listening = false;
			this.server?.abort();
			return Promise.resolve();
		}
		isListening() {
			return this.listening;
		}
		registerTool(tool) {
			this.tools.set(tool.name, tool);
		}
		listTools() {
			return Array.from(this.tools.values());
		}
		async handleRequest(raw) {
			let req;
			try {
				req = JSON.parse(raw);
			} catch {
				return JSON.stringify(errResult(0, PARSE_ERROR, "Parse error"));
			}
			if (!req || typeof req.method !== "string") return JSON.stringify(errResult(req?.id ?? 0, INVALID_REQUEST, "Invalid Request"));
			const sessionId = createId();
			const session = {
				id: sessionId,
				transport: this.transport,
				actorId: this.actorId,
				actorKind: this.actorKind,
				connectedAt: (/* @__PURE__ */ new Date()).toISOString(),
				lastActivityAt: (/* @__PURE__ */ new Date()).toISOString()
			};
			this.sessions.set(sessionId, session);
			const result = await this.dispatch(req, session);
			this.sessions.delete(sessionId);
			return result ? JSON.stringify(result) : null;
		}
		async dispatch(req, session) {
			const { method } = req;
			const params = req.params ?? {};
			if (method === "initialize") return okResult(req.id, {
				protocolVersion: "2024-11-05",
				capabilities: { tools: { listChanged: true } },
				serverInfo: {
					name: "layouthero",
					version: "0.1.0"
				}
			});
			if (method === "initialized" || method === "notifications/initialized") return null;
			if (method === "tools/list") return okResult(req.id, { tools: this.listTools().map(({ handler: _handler, ...t }) => ({
				...t,
				version: t.version ?? "1.0.0"
			})) });
			if (method === "tools/call") {
				const name = params.name;
				const args = params.arguments ?? {};
				const tool = this.tools.get(name);
				if (!tool) return errResult(req.id, METHOD_NOT_FOUND, `Unknown tool: ${name}`);
				const decision = this.permissions.can(tool.requiredScope);
				if (!decision.ok) return errResult(req.id, FORBIDDEN, `Permission denied for tool '${name}': ${decision.reason}`);
				try {
					const result = await tool.handler(args, session);
					return okResult(req.id, { content: [{
						type: "text",
						text: JSON.stringify(result)
					}] });
				} catch (e) {
					return errResult(req.id, INTERNAL_ERROR, e instanceof Error ? e.message : String(e));
				}
			}
			return errResult(req.id, METHOD_NOT_FOUND, `Unknown method: ${method}`);
		}
	};
}));
// packages/mcp/src/index.ts
var src_exports = /* @__PURE__ */ __exportAll({
	McpServerImpl: () => McpServerImpl,
	buildDefaultTools: () => buildDefaultTools,
	createMcpServer: () => createMcpServer,
	serveStdio: () => serveStdio
});
var init_src = __esmMin((() => {
	init_server();
}));
// packages/cli/src/index.ts
init_src$7();
const EXIT_SUCCESS = 0;
const EXIT_FATAL = 1;
const EXIT_FINDINGS = 2;
function printUsage() {
	console.log("Usage: layouthero <command> [args]\n\nCommands:\n  init <dir>              Initialize a blank project\n  inspect <file>          Show document metadata\n  audit <file>            Run quality rules and print report\n  export <file> --target html|react  Export document to HTML/CSS or React TSX\n  mcp serve --file <file> Start MCP server (stdio JSON-RPC 2.0)\n\nExit codes:\n  0  success\n  1  fatal error (file not found, parse error)\n  2  quality/export findings (partial or blocked)\n");
}
async function readDocument(path) {
	const content = await readFile(path, "utf-8");
	return JSON.parse(content);
}
function printJson(value) {
	console.log(JSON.stringify(value, null, 2));
}
async function cmdInit(args) {
	const dir = args[0];
	if (!dir) {
		console.error("Error: init requires <dir>");
		printUsage();
		return 1;
	}
	console.log(`Initializing project in ${dir}`);
	return 0;
}
async function cmdInspect(args) {
	const file = args[0];
	if (!file) {
		console.error("Error: inspect requires <file>");
		printUsage();
		return 1;
	}
	try {
		const doc = await readDocument(file);
		printJson({
			documentId: doc.manifest?.document_id,
			revision: doc.manifest?.revision,
			title: doc.manifest?.title,
			pageCount: doc.manifest?.pages?.length ?? 0,
			tokenCount: doc.tokens?.length ?? 0,
			componentCount: doc.components?.length ?? 0
		});
		return 0;
	} catch (err) {
		console.error(`Error: ${err.message}`);
		return 1;
	}
}
async function cmdAudit(args) {
	const file = args[0];
	if (!file) {
		console.error("Error: audit requires <file>");
		printUsage();
		return 1;
	}
	try {
		const doc = await readDocument(file);
		const { generateHandoffReport } = await Promise.resolve().then(() => (init_src$4(), src_exports$3));
		const report = generateHandoffReport(doc, {
			includeQuality: true,
			includeExport: false,
			includeUnresolved: true,
			failOnErrors: true
		});
		printJson(report);
		return report.status === "blocked" || report.status === "partial" ? EXIT_FINDINGS : 0;
	} catch (err) {
		console.error(`Error: ${err.message}`);
		return 1;
	}
}
async function cmdExport(args) {
	const file = args[0];
	const targetIndex = args.indexOf("--target");
	const target = targetIndex >= 0 ? args[targetIndex + 1] : "html";
	if (!file) {
		console.error("Error: export requires <file>");
		printUsage();
		return 1;
	}
	try {
		const doc = await readDocument(file);
		const { exportHtml, exportReact } = await Promise.resolve().then(() => (init_src$5(), src_exports$4));
		let result;
		if (target === "react") result = exportReact(doc, { format: "react" });
		else result = exportHtml(doc, {
			format: "html",
			width: 1440
		});
		printJson({
			format: result.format,
			revision: result.revision,
			documentId: result.documentId,
			supported: result.supported,
			diagnostics: result.diagnostics,
			fileCount: result.files.length,
			generatedAt: result.generatedAt
		});
		return result.supported ? 0 : EXIT_FINDINGS;
	} catch (err) {
		console.error(`Error: ${err.message}`);
		return 1;
	}
}
async function cmdMcpServe(args = []) {
	const fileIndex = args.indexOf("--file");
	const file = fileIndex >= 0 ? args[fileIndex + 1] : void 0;
	if (!file) {
		console.error("Error: mcp serve requires --file <document.json>");
		printUsage();
		return 1;
	}
	try {
		const doc = await readDocument(file);
		const { MockProvider, createDefaultMockConfig } = await Promise.resolve().then(() => (init_src$3(), src_exports$2));
		const { ProposalEngine } = await Promise.resolve().then(() => (init_src$2(), src_exports$1));
		const { createMcpServer, buildDefaultTools, serveStdio } = await Promise.resolve().then(() => (init_src(), src_exports));
		const store = new DocumentStore({
			document: doc,
			defaultActor: createOwnerActor("owner-1")
		});
		const provider = new MockProvider(createDefaultMockConfig());
		const engine = new ProposalEngine();
		const server = createMcpServer({
			transport: "stdio",
			actorId: "owner-1",
			actorKind: "owner"
		});
		for (const tool of buildDefaultTools(store, provider, engine)) server.registerTool(tool);
		const rl = createInterface({
			input: process.stdin,
			crlfDelay: 1e400
		});
		await serveStdio(server, {
			lines: rl,
			writeLine: (line) => process.stdout.write(`${line}\n`)
		});
		rl.close();
		return 0;
	} catch (err) {
		console.error(`Error: ${err.message}`);
		return 1;
	}
}
const COMMANDS = {
	init: cmdInit,
	inspect: cmdInspect,
	audit: cmdAudit,
	export: cmdExport,
	mcp: async (args) => {
		if (args[0] === "serve") return cmdMcpServe(args.slice(1));
		console.error("Error: unknown mcp subcommand");
		printUsage();
		return 1;
	}
};
async function main(argv) {
	const [command, ...args] = argv;
	if (!command || command === "--help" || command === "-h") {
		printUsage();
		return 0;
	}
	const handler = COMMANDS[command];
	if (!handler) {
		console.error(`Error: unknown command "${command}"`);
		printUsage();
		return 1;
	}
	return handler(args);
}
if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).then((code) => process.exit(code)).catch((err) => {
	console.error(`Fatal: ${err.message}`);
	process.exit(1);
});
export { EXIT_FATAL, EXIT_SUCCESS, cmdAudit, cmdExport, cmdInit, cmdInspect, cmdMcpServe, main };
