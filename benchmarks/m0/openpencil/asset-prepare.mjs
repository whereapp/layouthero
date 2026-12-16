// Copies installed, lockfile-pinned runtime assets to an ignored local build folder.
import {mkdirSync,copyFileSync,readdirSync} from 'node:fs';
mkdirSync('public/runtime',{recursive:true});
for(const name of readdirSync('node_modules/@open-pencil/core/assets'))copyFileSync(`node_modules/@open-pencil/core/assets/${name}`,`public/runtime/${name}`);
copyFileSync('node_modules/@open-pencil/canvaskit/dist/canvaskit.wasm','public/runtime/canvaskit.wasm');
