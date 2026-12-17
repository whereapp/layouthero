import {fixture, flatten} from '../../../../benchmarks/m0/openpencil/fixture.mjs';
import {writeFileSync} from 'node:fs';
const d = fixture(390);
writeFileSync('fixtures/op-pilot-390.json', JSON.stringify(d, null, 2));
console.log('frozen op-pilot-390.json nodes:', flatten(d).length);
