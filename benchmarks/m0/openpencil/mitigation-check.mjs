// Smoke only: verify the scoped override still permits the transitively installed PPTX library
// to emit a deck with a trusted synthetic PNG. No LayoutHero PPTX support is implied.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import pptxgen from 'pptxgenjs';
import {imageSize} from 'image-size';
const png=readFileSync('artifacts/node-320.png'),size=imageSize(png);assert.equal(size.width,1352);assert.equal(size.height,3296);
const pptx=new pptxgen();const slide=pptx.addSlide();slide.addImage({data:`image/png;base64,${png.toString('base64')}`,x:1,y:1,w:1,h:2.44});const deck=await pptx.write({outputType:'nodebuffer'});assert.equal(deck.subarray(0,2).toString(),'PK');console.log(JSON.stringify({check:'synthetic PNG dimension read + PPTX ZIP signature',png:size,pptxBytes:deck.length,status:'PASS',limitation:'not comprehensive PPTX compatibility'}));
