import { SceneGraph } from '@open-pencil/scene-graph';
import { computeLayout } from '@open-pencil/core/layout';
import { measureDocumentText, headlessRenderNodes } from '@open-pencil/core/io/formats/raster';
import { flatten } from './fixture.mjs';
const rgba=v=>({r:parseInt(v.slice(1,3),16)/255,g:parseInt(v.slice(3,5),16)/255,b:parseInt(v.slice(5,7),16)/255,a:1});
const fills=v=>v?[{type:'SOLID',color:rgba(v),opacity:1,visible:true}]:[];
export function project(doc){const g=new SceneGraph(),page=g.addPage('Synthetic fixture'),ids=new Map();
 function add(n,p,parent){let row=n.direction==='row';const props={name:n.id,x:n.x??0,y:n.y??0,width:typeof n.width==='number'?n.width:100,height:typeof n.height==='number'?n.height:100};
 if(n.kind==='frame')Object.assign(props,{layoutMode:row?'HORIZONTAL':'VERTICAL',primaryAxisSizing:(row?n.width:n.height)==='hug'?'HUG':'FIXED',counterAxisSizing:(row?n.height:n.width)==='hug'?'HUG':'FIXED',itemSpacing:n.gap,paddingTop:n.padding,paddingBottom:n.padding,paddingLeft:n.padding,paddingRight:n.padding,fills:fills(n.fill)});
 if(n.kind==='text')Object.assign(props,{text:n.text,fontFamily:'Inter',fontSize:14,fontWeight:400,textAutoResize:'NONE',fills:fills('#22233b')});
 if(n.kind==='rect')props.fills=fills(n.fill);
 if(parent?.direction==='row'&&n.width==='fill')props.layoutGrow=1;
 if(parent?.direction==='column'&&n.width==='fill')props.layoutAlignSelf='STRETCH';
 const native=g.createNode(n.kind==='frame'?'FRAME':n.kind==='rect'?'RECTANGLE':'TEXT',p,props);ids.set(n.id,native.id);for(const c of n.children??[])add(c,native.id,n);}
 doc.frames.forEach(n=>add(n,page.id,null));return {g,page,ids};}
export function layout(projected,doc){for(const root of doc.frames)computeLayout(projected.g,projected.ids.get(root.id));}
export function boxes(p,doc){return flatten(doc).map(({n})=>{const id=p.ids.get(n.id),el=p.g.getNode(id),pt=p.g.getAbsolutePosition(id);return {id:n.id,x:pt.x,y:pt.y,w:el.width,h:el.height,kind:n.kind};});}
export async function render(p,doc){return await headlessRenderNodes(p.g,p.page.id,doc.frames.map(n=>p.ids.get(n.id)),{scale:1,format:'PNG',trimTransparent:false});}
export async function fonts(p){return await measureDocumentText(p.g,[p.page.id]);}
