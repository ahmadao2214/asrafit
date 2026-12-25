import { sportTheme, type Scheme } from '../../sportTokens'
import { JOINT_NAMES } from '../motion'
import { hexRgb } from '../palette'
import { HAIR_HIGH, HAIR_LOW, WIDTH } from './female'
import { TAIL_POINTS, TAIL_RINGS, TAIL_SIDES } from './tail'

const f = (x: number) => (Number.isInteger(x) ? `${x}.` : String(x))

/** The female torso's width by height, so her kit seams sit where the standard athlete's do. */
const SLIM = (() => {
  let fn = 'fn slim(z:f32)->f32{let q=z*1000.;'
  for (let i = 1; i < WIDTH.length; i++) {
    const [z0, w0] = WIDTH[i - 1]
    const [z1, w1] = WIDTH[i]
    fn += `if(q<${f(z1)}){return mix(${f(w0)},${f(w1)},smoothstep(${f(z0)},${f(z1)},q));}`
  }
  return fn + `return ${f(WIDTH[WIDTH.length - 1][1])};}`
})()

/** One bit per joint in JOINT_NAMES order, set on the joints of one side. */
const sideBits = (suffix: string) => {
  const words = [0, 0]
  JOINT_NAMES.forEach((name, i) => {
    if (name.endsWith(suffix)) words[i >> 5] |= 1 << (i & 31)
  })
  return `vec2u(${words.map((w) => `${w >>> 0}u`).join(',')})`
}

/** Paint for materials 10..16 (apparatus.ts), sRGB. The rim and the square are the board's Ember pen. */
function apparatusPaint(scheme: Scheme): string {
  const ember = hexRgb(sportTheme('basketball', scheme).marker.hex)
  const [leather, seam, board, line, net] =
    scheme === 'chalkboard'
      ? [
          [0.93, 0.36, 0.2],
          [0.13, 0.075, 0.055],
          [0.165, 0.143, 0.125],
          [0.87, 0.82, 0.74],
          [0.8, 0.75, 0.68],
        ]
      : [
          [0.8, 0.27, 0.1],
          [0.16, 0.07, 0.04],
          [0.915, 0.885, 0.85],
          [0.3, 0.25, 0.21],
          [0.46, 0.41, 0.37],
        ]
  const rows = [leather, seam, ember, board, line, net, ember]
  return `array<vec3f,7>(${rows.map((c) => `vec3f(${c.map(f).join(',')})`).join(',')})`
}

/**
 * Paint for materials 17..28, sRGB: seven balls and their marks, then wood, navy, white, cord and
 * a cricket ball's red.
 * The gear is painted as itself on both boards; only the cords take the board's pen.
 */
function gearColours(scheme: Scheme): string {
  const night = scheme === 'chalkboard'
  const white = night ? [0.94, 0.92, 0.87] : [0.965, 0.95, 0.92]
  const ink = [0.13, 0.12, 0.12]
  const navy = night ? [0.27, 0.36, 0.5] : [0.13, 0.21, 0.33]
  const optic = [0.83, 0.88, 0.2]
  const stitch = [0.78, 0.2, 0.13]
  const rows = [
    [white, ink],
    [[0.96, 0.77, 0.2], navy],
    [optic, [0.36, 0.4, 0.08]],
    [optic, white],
    [white, stitch],
    [optic, stitch],
    [[0.55, 0.27, 0.13], white],
    [[0.8, 0.58, 0.33], white],
    [navy, white],
    [white, ink],
    [night ? [0.8, 0.75, 0.68] : [0.46, 0.41, 0.37], ink],
    [[0.72, 0.13, 0.12], white],
  ].flat()
  return `array<vec3f,${rows.length}>(${rows.map((c) => `vec3f(${c.map(f).join(',')})`).join(',')})`
}

// Cords are thinner than an outline, so they take none: 255 is a code no other surface writes.
const cord = (props: boolean) =>
  ` if((m>26.5 && m<27.5) || ${props ? '(m>42.5 && m<59.5)' : 'm>42.5'}){return vec4f(col,1.);}\n`

/** The first material of a scene's own props, and the first bone they hang on. */
export const PROP_MATERIAL = 60
export const PROP_BONE = 64

/** What a scene brings along: how many bones its props have, and the sRGB of each material. */
export interface PropPaint {
  bones: number
  colours: Readonly<Record<Scheme, readonly (readonly [number, number, number])[]>>
}

function propPaint({ colours }: PropPaint): string {
  const rows = (scheme: Scheme) => {
    const list = colours[scheme].map((c) => `vec3f(${c.map(f).join(',')})`)
    return `array<vec3f,${list.length}>(${list.join(',')})`
  }
  return `fn propPaint(k:i32)->vec3f{var night=${rows('chalkboard')};var day=${rows('whiteboard')};return select(day[k],night[k],paint.bg.w<.5);}
`
}

/** Paint for materials 40..47, sRGB: earth, grass, stone, water, its depths, a mat, its border and spray. */
function placeColours(scheme: Scheme): string {
  const rows =
    scheme === 'chalkboard'
      ? [
          [0.52, 0.38, 0.26],
          [0.45, 0.56, 0.33],
          [0.56, 0.54, 0.5],
          [0.25, 0.47, 0.6],
          [0.1, 0.24, 0.35],
          [0.18, 0.23, 0.32],
          [0.72, 0.32, 0.19],
          [0.87, 0.95, 0.98],
        ]
      : [
          [0.71, 0.55, 0.39],
          [0.38, 0.5, 0.26],
          [0.62, 0.6, 0.56],
          [0.5, 0.72, 0.82],
          [0.33, 0.56, 0.69],
          [0.72, 0.77, 0.84],
          [0.93, 0.47, 0.3],
          [0.7, 0.87, 0.94],
        ]
  return `array<vec3f,${rows.length}>(${rows.map((c) => `vec3f(${c.map(f).join(',')})`).join(',')})`
}

const GEAR_PAINT =
  () => /* wgsl */ `// The payoff sports' gear, by material from 17. A ball's marks are drawn per pixel. They soften
// over one pixel, sized from the camera: no derivatives, so this can sit behind a branch.
fn gearPaint(k:i32,q:vec3f)->vec3f{
 var night=${gearColours('chalkboard')};
 var day=${gearColours('whiteboard')};
 let dark=paint.bg.w<.5;
 let base=select(day[2*k],night[2*k],dark);
 if(k>6){return base;}
 let r=max(length(q),1e-5);
 let d=q/r;let a=abs(d);
 let e=1.2/(scene.up.w*scene.viewport.x*r);
 var mark=0.;
 // Nearest of the twelve pentagons, and of the twenty hexagons between them.
 let five=max(max(a.x*.5257+a.y*.8507,a.y*.5257+a.z*.8507),a.z*.5257+a.x*.8507);
 if(k==0){mark=smoothstep(.935-.35*e,.935+.35*e,five);}
 if(k==1){
  let s=select(select(d.x/a.z,d.z/a.y,a.y>a.z),d.y/a.x,a.x>max(a.y,a.z));
  mark=1.-smoothstep(.34-e,.34+e,abs(s));
 }
 if(k==2){
  let six=max(max(max(a.y*.9342+a.z*.3568,a.z*.9342+a.x*.3568),a.x*.9342+a.y*.3568),(a.x+a.y+a.z)*.5774);
  mark=smoothstep(.982-.19*e,.982+.19*e,max(five,six));
 }
 if(k>2 && k<6){
  let seam=abs(length(vec2f(a.x-1.02,d.z))-.66);
  mark=1.-smoothstep(.05-e,.05+e,seam);
 }
 if(k==6){
  let z=abs(q.z);let w=.5*e*r;
  mark=smoothstep(.084-w,.084+w,z)*(1.-smoothstep(.1-w,.1+w,z));
 }
 return mix(base,select(day[2*k+1],night[2*k+1],dark),mark);
}
// The ground a sport is played on, by material from 40.
fn placePaint(k:i32)->vec3f{
 var night=${placeColours('chalkboard')};
 var day=${placeColours('whiteboard')};
 return select(day[k],night[k],paint.bg.w<.5);
}
`

/** Warm skin, sleeveless kit and Chalk-Cel lighting. The second pass resolves four
 * material/depth samples and draws the silhouette at a constant screen width.
 * `scene.hair.x` is 1 for the female athlete: her kit, her hair and the ponytail lofted from
 * `scene.tail`. At 0 every value is computed exactly as before she existed.
 * `scene.hair.y` is how far the environment has faded into the board, 0 (drawn in full) to 1. In the
 * gear program `scene.hair.z` is the same for the athlete and what they hold.
 * The gear program's depth range reaches 5 m each way, not 4: a long run-up starts that far out, and
 * so does the goal seen from behind the ball. That program also keeps a flat foot's
 * toe bend off exactly zero, where a software renderer returned a wrong angle and folded the toe.
 * `paint.marker.w` is how far the working muscle has faded into skin and kit, 0 (inked in full,
 * as in every exercise demo) to 1 (no pigment, edge or contour at all).
 * Outside the gear program `scene.hair.z` and `.w` do the same for the athlete's left and right side
 * (`effort.ts`). Either both sides hold the same fade, or one is fully faded: that resting side is
 * drawn with no working muscle, except the core and lower back, which work on both sides at once. */
const chalkShader = (gear: boolean, clear = false, props?: PropPaint) => /* wgsl */ `
struct Scene {
 right:vec4f, dir:vec4f, up:vec4f,
 equipment:array<mat4x4f,3>,
 dims:vec4f, flags:vec4f,
 hair:vec4f, tail:array<vec4f,${TAIL_POINTS}>,
 crank:mat4x4f,
 viewport:vec4f
}
struct Palette {
 bg:vec4f, marker:vec4f,
 primary:array<vec4f,4>, support:array<vec4f,4>,
 skinLow:vec4f, skinHigh:vec4f, shirtLow:vec4f, shirtHigh:vec4f,
 shortsLow:vec4f, shortsHigh:vec4f, hatch:vec4f,
 trim:vec4f, sole:vec4f
}
@group(0) @binding(0) var<uniform> bone:array<mat4x4f,55>;
@group(0) @binding(1) var<uniform> scene:Scene;
@group(0) @binding(2) var<uniform> paint:Palette;
@group(0) @binding(5) var kb:texture_3d<f32>;
@group(0) @binding(6) var probe:sampler;
${props ? `@group(0) @binding(7) var<uniform> props:array<mat4x4f,${props.bones}>;\n` : ''}fn grid(p:vec3f)->f32{
 let uv=(p.zyx/.007+vec3f(2.5,15.,15.5))/vec3f(44.,30.,31.);
 if(any(uv<vec3f(0.)) || any(uv>vec3f(1.))){return .014;}
 return (textureSampleLevel(kb,probe,uv,0.).x*255.-128.)*(.014/127.);
}
// Dual carries have two independent grips. An absent second prop has a zero matrix.
fn nearestBell(p:vec3f)->mat4x4f {
 let a=scene.equipment[0];
 let b=scene.equipment[1];
 if(b[3].w!=0. && distance(p,b[3].xyz)<distance(p,a[3].xyz)){return b;}
 return a;
}
fn grasp(pt:vec3f,anchor:vec3f)->vec3f{
 var p=pt;
 let kind=scene.flags.y;
 if(kind==1.){
  let M=nearestBell(p);
  let R=mat3x3f(M[0].xyz,M[1].xyz,M[2].xyz);
  var x=transpose(R)*(p-M[3].xyz);
  if(grid(x)<.005){
   let q=mix(x,transpose(R)*(anchor-M[3].xyz),.91);
   let e=vec3f(.002,0.,0.);
   let g=vec3f(grid(q+e.xyz)-grid(q-e.xyz),grid(q+e.yxz)-grid(q-e.yxz),grid(q+e.yzx)-grid(q-e.yzx));
   let u=select(vec3f(1.,0.,0.),g/max(length(g),1e-6),length(g)>1e-8);
   x+=u*max(0.,.0026-grid(q)+dot(u,q-x));
  }
  for(var k=0;k<5;k++){
   let sdf=grid(x);
   if(sdf>.00228){break;}
   let e=vec3f(.002,0.,0.);
   let g=vec3f(grid(x+e.xyz)-grid(x-e.xyz),grid(x+e.yxz)-grid(x-e.yxz),grid(x+e.yzx)-grid(x-e.yzx));
   x+=g/max(.000001,length(g))*(.00228-sdf);
  }
  p=M[3].xyz+R*x;
 }else if(kind>=2.){
  for(var j=0;j<2;j++){
   if(j==1 && (kind!=3. || scene.equipment[1][3].w==0.)){break;}
   let M=scene.equipment[select(j,2,kind==4.)];
   var a=M[0].xyz;
   var h=.0621;var r=.017;var w=.075;
   if(kind==2.){h=.20195;r=.0135;w=.558;a=normalize(a+.0012*M[2].xyz);}
   if(kind==4.){h=scene.dims.y;r=scene.dims.z;w=scene.dims.x;}
   let c=M[3].xyz+M[2].xyz*h;
   let d=p-c-a*clamp(dot(p-c,a),-w,w);
   let radial=anchor-c-a*clamp(dot(anchor-c,a),-w,w);
   let u=radial/max(1e-6,length(radial));
   let space=.00186+.0056*(1.-smoothstep(.011,.022,length(radial)));
   p+=u*max(0.,r+space-dot(d,u))*(1.-smoothstep(r+.009,r+.018,length(d)));
  }
 }
 return vec3f(p.xy,max(${gear ? 'select(.0003,-9.,scene.flags.x==3. && p.y<0.)' : '.0003'},p.z));
}
struct In {
 @location(0) point:vec4f, @location(1) normal:vec4f, @location(2) joints:vec4u,
 @location(3) m0:vec4f,@location(4) m1:vec4f,@location(5) m2:vec4f,@location(6) m3:vec4f
}
struct Out {
 @builtin(position) position:vec4f, @location(0) normal:vec3f,
 @location(1) mat:vec4f, @location(2) local:vec3f,
 @location(3) world:vec3f, @location(4) @interpolate(flat) hand:u32, @location(5) facing:f32,
 @location(6) @interpolate(flat) gone:f32,
 @location(7) @interpolate(flat) side:i32, @location(8) middle:vec2f
}
${SLIM}
fn tailPoint(i:i32)->vec3f{return scene.tail[clamp(i,0,${TAIL_POINTS - 1})].xyz;}
// Catmull-Rom through the chain, t from 0 at the tie to 1 at the tip.
fn centre(t:f32)->vec3f{
 let s=t*${f(TAIL_POINTS - 1)};let i=min(${TAIL_POINTS - 2},i32(floor(s)));let u=s-f32(i);
 let a=tailPoint(i-1);let b=tailPoint(i);let c=tailPoint(i+1);let d=tailPoint(i+2);
 return .5*(2.*b+(c-a)*u+(2.*a-5.*b+4.*c-d)*u*u+(3.*b-3.*c+d-a)*u*u*u);
}
fn girth(t:f32)->f32{let e=smoothstep(.5,1.,t);return .0145+.0165*smoothstep(.03,.5,t)-.021*e*sqrt(sqrt(e));}
struct TailVertex { p:vec3f, n:vec3f }
// One vertex of the tube: rings carried along the curve with a frame that starts at the head's
// side axis and is kept square to the curve ring by ring, so the tube never twists.
fn tailVertex(ring:u32,side:u32,head:mat4x4f)->TailVertex{
 var out:TailVertex;
 if(ring>=${TAIL_RINGS}u){let a=centre(.985);let b=centre(1.);out.p=b;out.n=normalize(b-a);return out;}
 var x=head[0].xyz;var z=vec3f(0.,0.,1.);var t=0.;
 for(var r=0u;r<=ring;r++){
  t=f32(r)/${f(TAIL_RINGS - 1)}*.985;
  z=normalize(centre(min(1.,t+.02))-centre(max(0.,t-.02)));
  x=normalize(x-z*dot(x,z));
 }
 let y=cross(z,x);let a=6.2831853*f32(side)/${f(TAIL_SIDES)};
 out.p=centre(t)+(x*cos(a)+y*(sin(a)*.82))*girth(t);
 out.n=normalize(x*(cos(a)*.82)+y*sin(a));
 return out;
}
// 1 on a joint of the left side, -1 on the right, 0 on the spine, the head and equipment.
fn jointSide(j:u32)->i32{
 if(j>63u){return 0;}
 let w=j/32u;let bit=1u<<(j%32u);
 let l=${sideBits('_l')};let r=${sideBits('_r')};
 return select(select(0,-1,(r[w]&bit)!=0u),1,(l[w]&bit)!=0u);
}
// How far each side has faded: left, right.
fn sideFade()->vec2f{return ${gear ? 'vec2f(paint.marker.w)' : 'max(vec2f(paint.marker.w),scene.hair.zw)'};}
fn matrix(j:u32)->mat4x4f {
 if(j<55u){return bone[j];}
${props ? ` if(j>=${PROP_BONE}u){return props[j-${PROP_BONE}u];}\n` : ''} if(j==58u){return scene.crank;}
 return scene.equipment[j-55u];
}
fn deform(v:In)->Out{
 var out:Out;
 let a=matrix(v.joints.x);let b=matrix(v.joints.y);
 let w=f32(v.joints.z)/255.;
 let xf=a*(1.-w)+b*w;
 var p=(xf*vec4f(v.point.xyz,1.)).xyz;
 var n=(xf*vec4f(v.normal.xyz,0.)).xyz;
 var local=v.point.xyz;
 if(v.joints.w==8u){
  let tv=tailVertex(u32(v.point.x),u32(v.point.y),a);p=tv.p;n=tv.n;
  local=transpose(mat3x3f(a[0].xyz,a[1].xyz,a[2].xyz))*(p-a[3].xyz);
 }
 ${gear ? '// Skates ride the feet while there is ice, and close up under the shoe as it comes down to the floor.\n if(v.joints.x==57u && v.joints.y<55u){p=vec3f(p.xy,max(p.z,0.))*step(.5,a[0].x);}\n' : ''}if(v.joints.x<55u){
  if(v.joints.w==1u || v.joints.w==2u){
   let center=vec4f(select(v.point.x,v.m0.x*.255-.128+sign(v.point.x)*.191,v.joints.w==2u),0.,v.point.z,1.);
   p=grasp(p,(xf*center).xyz);
  }
  // Restore skin volume lost at the blend between two rotated segments.
  if(v.joints.w==4u || v.joints.w==7u){
   let loss=1.-min(1.,length(n));
   let radius=select(.044,.058,v.joints.w==4u);
   p+=n*radius*loss;
  }
  // Compress soft tissue against the pad without moving the joint hierarchy.
  if(scene.flags.x==1. && p.z>.29 && p.z<scene.dims.z){
   let e=scene.equipment[2];let off=p-e[3].xyz;
   let q=abs(vec2f(dot(off,e[0].xyz),dot(off,e[1].xyz)));
   let gap=max(q.x-scene.dims.x,q.y-scene.dims.y);
   p.z=mix(scene.dims.z+.0004,p.z,smoothstep(.0,.026,gap));
  }
  if(v.point.w>2.5){
   let t=-v.point.y-.15;
   let up=a[2].xyz;let fwd=-a[1].xyz;
   let sole=(a*vec4f(v.point.x,-.15,-.9605,1.)).xyz;
   var level=0.;
   if(scene.flags.x==2.){
    let q=abs(p.xy-scene.equipment[2][3].xy);
    if(all(q<=scene.dims.xy) && p.z>scene.dims.z-.025){level=scene.dims.z;}
   }
   ${gear ? 'var' : 'let'} bend=clamp(atan2(${gear ? '1e-6' : ''}-fwd.z,up.z),0.,1.35)*(1.-smoothstep(.02,.07,sole.z-level));
${gear ? '   if(scene.flags.x==3.){bend*=smoothstep(-.25,0.,sole.y);}\n' : ''}   if(t>0.){
    let h=v.point.z+.9605;
    p=sole+fwd*(cos(bend)*t-sin(bend)*h)+up*(sin(bend)*t+cos(bend)*h);
    let u=dot(n,up);let f=dot(n,fwd);
    n+=fwd*(cos(bend)*f-sin(bend)*u-f)+up*(sin(bend)*f+cos(bend)*u-u);
   }
${gear ? '   if(scene.flags.x==3.){level=select(0.,-9.,p.y<0.);}\n' : ''}   p.z=max(p.z,level+.00035);
  }
 }
 out.position=vec4f((dot(p,scene.right.xyz)-scene.right.w)*scene.up.w,(dot(p,scene.up.xyz)-scene.dir.w)*scene.up.w*scene.viewport.z,.5+${gear ? '.1' : '.125'}*dot(p,scene.dir.xyz),1.);
 out.normal=vec3f(dot(n,scene.right.xyz),dot(n,scene.up.xyz),dot(n,scene.dir.xyz));
 let prim=dot(v.m0,paint.primary[0])+dot(v.m1,paint.primary[1])+dot(v.m2,paint.primary[2])+dot(v.m3,paint.primary[3]);
 let supp=dot(v.m0,paint.support[0])+dot(v.m1,paint.support[1])+dot(v.m2,paint.support[2])+dot(v.m3,paint.support[3]);
 out.mat=vec4f(v.point.w,v.normal.w,select(prim,0.,v.joints.w==2u),select(supp,0.,v.joints.w==2u));
 out.facing=dot(xf[1].xyz,scene.dir.xyz);out.local=local;out.world=p;out.hand=v.joints.w;
 out.gone=select(${gear ? 'scene.hair.z' : '0.'},scene.hair.y,v.joints.x==57u);
 // The core and the lower back alone, for the side at rest.
 let middle=vec2f(dot(v.m3.yz,paint.primary[3].yz),dot(v.m3.yz,paint.support[3].yz));
 out.middle=select(middle,vec2f(0.),v.joints.w==2u);
 // Limbs and shoulders take their joint's side: the inner thighs cross the midline. 0 is the trunk.
 let near=jointSide(v.joints.x);
 out.side=select(select(near,jointSide(v.joints.y),near==0),0,v.joints.w==3u);
 return out;
}
@vertex fn skin(v:In)->Out{return deform(v);}
fn sq(x:f32)->f32{return x*x;}
fn hash(p:vec2f)->f32{return fract(52.982*fract(dot(p,vec2f(.06711056,.00583715))));}
// A planar triangle can cut across a round grip despite clear endpoints.
// Trim the fragment against the same implicit contact surface.
fn insideGrip(p:vec3f)->bool {
 let kind=scene.flags.y;
 if(kind==1.){
  let M=nearestBell(p);
  let R=mat3x3f(M[0].xyz,M[1].xyz,M[2].xyz);
  return grid(transpose(R)*(p-M[3].xyz))<.0001;
 }
 if(kind>=2.){
  for(var i=0;i<2;i++){
   if(i==1 && (kind!=3. || scene.equipment[1][3].w==0.)){break;}
   let M=scene.equipment[select(i,2,kind==4.)];
   var a=M[0].xyz;var h=.0621;var r=.017;var w=.075;
   if(kind==2.){h=.20195;r=.0135;w=.558;a=normalize(a+.0012*M[2].xyz);}
   if(kind==4.){h=scene.dims.y;r=scene.dims.z;w=scene.dims.x;}
   let d=p-M[3].xyz-M[2].xyz*h;
   if(length(d-a*clamp(dot(d,a),-w,w))<r+.0001){return true;}
  }
 }
 return false;
}
fn ballSeam(q:vec3f)->f32{
 let d=normalize(q+vec3f(1e-9,0.,0.));
 return min(min(abs(d.y),abs(d.z)),abs(length(vec2f(abs(d.x)-1.02,d.z))-.66));
}
fn apparatusPaint(i:i32)->vec3f{
 var night=${apparatusPaint('chalkboard')};
 var day=${apparatusPaint('whiteboard')};
 return select(day[i],night[i],paint.bg.w<.5);
}
${gear ? GEAR_PAINT() : ''}${props ? propPaint(props) : ''}@fragment fn chalkCel(v:Out)->@location(0) vec4f {
 ${props ? `var N=normalize(v.normal);if(v.mat.x>${PROP_MATERIAL - 0.5} && N.z<0.){N=-N;}` : 'let N=normalize(v.normal);'}

 let her=scene.hair.x>.5;
 let m=v.mat.x;var p=v.local;
 // Her torso and bridge are narrower in bind space; seams are placed in the standard build.
 if(her){if(v.hand==3u){p.x/=slim(p.z);}if(v.hand==6u){p.x/=.80;}}
 let grain=hash(floor(v.position.xy));
 let stitch=ballSeam(p);
 let stitchWidth=.6*fwidth(stitch);
 let key=dot(N,normalize(vec3f(-.58,.77,.52)));
 let hl=key*.5+.5;
 let stepWidth=clamp(.48*fwidth(hl),.009,.048);
 let shade=smoothstep(.545-stepWidth,.545+stepWidth,hl);
 let catchlight=1.-smoothstep(.06,.26,N.z);
 var col=mix(paint.skinLow.rgb,paint.skinHigh.rgb,shade);
 let kit=mix(paint.shortsLow.rgb,paint.shortsHigh.rgb,shade);
 let shirt=mix(paint.shirtLow.rgb,paint.shirtHigh.rgb,shade);
 let ax=abs(p.x);
 let z=p.z;
 let trunk=v.hand==3u;
 let leg=v.hand==4u;

 let bridge=v.hand==6u;
 let fabric=trunk || bridge;
 let belt=trunk && z>.081 && z<.114;
 let hem=leg && abs(z+select(.216,.175,her))<.003;
 var jerseyMask=false;
 if(m<1.5){
  col=mix(col,kit,smoothstep(.42,.58,m)*select(1.,smoothstep(-.180,-.176,z),leg && her));
  if(belt || hem){col=paint.trim.rgb;}
  if(fabric){
   let collar=.558-.096*max(0.,1.-ax*ax/.0085)*smoothstep(.0,.092,-p.y);
   let armhole=.175-.047*smoothstep(.355,.49,z)+.021*smoothstep(.44,.52,z);
   let inside=min(collar-z,armhole-select(0.,.07*smoothstep(.0,.045,p.y)*smoothstep(.33,.42,z),her)-ax+.12*(1.-smoothstep(.30,.42,z)));
   jerseyMask=inside>.012 && z>.117;
   col=mix(col,mix(paint.trim.rgb,shirt,smoothstep(.006,.012,inside)),smoothstep(-.003,.002,inside)*smoothstep(.109,.117,z));
  }
 }else if(m<2.5){
  col=kit+.045;
 }else if(m<5.5){
  let rubber=paint.sole.rgb;
  let mesh=shirt;
  let h=p.z+.9605;
  let t=p.y+.15;
  let outsole=.024+.013*smoothstep(.01,.13,t)+.012*smoothstep(.036,.08,-t);
  let panel=smoothstep(.042,.050,t-h*.49);
  col=mix(mesh,kit,panel);
  if(t>.174 && h<.092){col=mesh*.85;}
  if(t>.006 && t<.081 && h>.074 && abs(fract(t*50.)-.5)<.17){col*=.55;}
  col=mix(rubber,col,smoothstep(outsole-.002,outsole+.002,h));
  if(h<.005 && t>-.045){col=paint.trim.rgb;}
 }else if(m>9.5){
  // The ball and the hoop. Seams are drawn per pixel, so they stay smooth at any size.
  let i=min(6,i32(m+.5)-10);
  col=apparatusPaint(i);
  if(i==0){col=mix(col,apparatusPaint(1),1.-smoothstep(.036-stitchWidth,.036+stitchWidth,stitch));}
${props ? `  if(m>${PROP_MATERIAL - 0.5}){col=propPaint(i32(m+.5)-${PROP_MATERIAL});}else\n` : ''}${gear ? '  if(m>39.5){col=placePaint(i32(m+.5)-40);}else if(m>16.5){col=gearPaint(i32(m+.5)-17,p);}\n' : ''}  col=col*select(.9+.1*shade,.76+.24*shade,i<3 || i>5)+.06*catchlight;
 }else if(m<6.5){
  col=paint.trim.rgb*(.5+.55*shade)+.115*catchlight;
 }else if(m<7.5){
  col=mix(paint.shirtLow.rgb,paint.sole.rgb,.27+.46*shade);
 }else{
  col=mix(paint.trim.rgb,shirt,.19+.31*shade)+.075*catchlight;
 }
 // Hair: the ponytail, and the head behind the hairline.
 let hairy=her && (v.hand==8u || (v.hand==5u && p.z+.92*p.y-.705+.9*abs(p.x)*max(0.,-p.y-.02)>0.));
 if(hairy){col=mix(vec3f(${HAIR_LOW.join(',')}),vec3f(${HAIR_HIGH.join(',')}),shade)+.05*catchlight;}
 // Keep the texture centered on the pigment, independent of board color.
 col+=vec3f(.09*(.5-grain)*select(.25,.48,m<.5 && !jerseyMask));
 col*=mix(1.,v.mat.y,.35);
 let ma=paint.marker.xyz;
 let fades=sideFade();
 let fade=min(fades.x,fades.y);
 let glow=1.-clamp(fade,0.,1.);
 let left=select(v.side>0,v.local.x>0.,v.side==0);
 let resting=select(fades.y,fades.x,left)>fade;

 var core=v.mat.z;
 var help=v.mat.w;
 var middle=v.middle;
 // Compression panels. The pelvis covers both proximal lofts at deep flexion.
 if((trunk || leg) && z<.115 && z>-.46){

  let yoke=1.-smoothstep(.073,.088,z);
  let lateral=smoothstep(.016,.076,ax);
  let outer=smoothstep(.132,.20,ax);
  let inner=select(1.,smoothstep(.013,.033,ax),leg);

  let glute=select(1.,smoothstep(-.22,.07,v.facing),leg)*smoothstep(-.014,.027,p.y+.014*outer)*yoke*inner*smoothstep(-.178,-.099,z-.018*outer);

  let distal=z+.444-.034*outer-.018*sq((ax-.093)*9.);
  let quad=select(0.,(1.-smoothstep(.004,.065,p.y-.015*outer))*smoothstep(.011,.028,ax)*smoothstep(-.019,.033,distal)*(1.-smoothstep(-.09,.003,z-.044*outer)),leg);
  let ham=smoothstep(-.23,.08,v.facing)*inner*smoothstep(-.019,.023,p.y-.004*outer)*smoothstep(-.434,-.369,z)*(1.-smoothstep(-.132,-.079,z))*lateral;
  let flex=select(0.,1.,leg)*smoothstep(-.178,-.095,z)*(1.-smoothstep(.056,.106,z))*smoothstep(.039,.091,ax)*smoothstep(.015,.061,-p.y);
  let masks=vec4f(quad,glute,ham,flex);
  core=min(1.,dot(masks,vec4f(paint.primary[0].xyz,paint.primary[3].w)));
  help=min(1.,dot(masks,vec4f(paint.support[0].xyz,paint.support[3].w)));
  middle=vec2f(0.);
 }
 if(trunk && z>.116 && z<.57){
  let side=smoothstep(-.046,.023,p.y);
  let taper=smoothstep(.149,.444,z);
  let wing=smoothstep(.13,.205,z)*smoothstep(.005+.022*taper,.026+.047*taper,ax);
  let split=smoothstep(.335+.77*ax,.397+.68*ax,z);
  let lat=smoothstep(-.085,-.012,p.y)*wing*(1.-split);
  let back=smoothstep(-.14,.24,v.facing)*smoothstep(.017,.082,p.y)*split*(1.-smoothstep(.491,.545,z));
  let lower=side*smoothstep(.095,.14,z)*(1.-smoothstep(.266,.333,z))*(1.-smoothstep(.082,.145,ax));
  let front=1.-side;
  core=max(core*front,dot(vec3f(lat,back,lower),vec3f(paint.primary[2].xy,paint.primary[3].z)));
  help=max(help*front,dot(vec3f(lat,back,lower),vec3f(paint.support[2].xy,paint.support[3].z)));
  middle=max(middle*front,lower*vec2f(paint.primary[3].z,paint.support[3].z));
 }
 if(trunk && paint.primary[3].y>.5){
  let oblique=smoothstep(.104,.17,z)*(1.-smoothstep(.266,.353,z))*(1.-smoothstep(.001,.067,p.y));
  core=max(core,oblique);
  middle.x=max(middle.x,oblique);
 }
 // Project a fixed diagonal in the bind pose. The projection factor is
 // constant for the rep and independent of limb velocity or camera pitch.
 let anchored=(p.x-p.z+.19*p.y)*70.71*scene.up.w;
 let dist=anchored;
 let stripeDistance=abs(fract(dist/4.12)-.5)*4.12;
 let fw=.43*fwidth(dist);
 let stripe=mix(1.-smoothstep(.84-fw,.84+fw,stripeDistance),.408,smoothstep(.88,1.9,fw));
 if(v.hand==7u && paint.primary[1].y>0. && z>.35){
   core=max(core,smoothstep(.379,.45,z)*smoothstep(.128,.18,ax));
 }
 // Upper back should not leak over the anterior armhole.
 if(bridge && paint.support[2].y>.5){help*=smoothstep(.025,.063,p.y)*smoothstep(-.14,.24,v.facing);}
 // The payoff sets hatch.w: a solid tint by that much, which it fades itself. Everywhere else it is 0,
 // and the hatching stands and fades with the glow.
 let support=select(mix(paint.shortsHigh.rgb,paint.hatch.rgb,stripe),mix(col,ma,paint.hatch.w),paint.hatch.w>0.);
 let band=vec3f(.034,.029,.025);
 // Slopes are taken before the side at rest is cut away, so the cut draws no edge of its own.
 let ds=clamp(select(fwidth(help),fwidth(middle.y),resting)*.47,.025,.32);
 let grad=select(length(vec2f(dpdx(core),dpdy(core))),length(vec2f(dpdx(middle.x),dpdy(middle.x))),resting);
 if(resting){core=middle.x;help=middle.y;}
 col=mix(col,support,smoothstep(.61-ds,.61+ds,help)*select(glow,1.,paint.hatch.w>0.));
 let dw=clamp(grad*scene.viewport.w*1.04,.062,.363);
 let line=smoothstep(.46-dw*1.33,.46-dw*.88,core);
 let inside=smoothstep(.46-dw*.14,.46+dw*.27,core);
 let tint=ma*select(1.,.94,hem);
 col=mix(col,mix(band,tint,inside),line*glow);
 if((v.hand==1u || v.hand==2u) && insideGrip(v.world)){discard;}
 let seat=trunk && z<.082 && z>-.1 && p.y>.038;
 if(seat){col=mix(col,vec3f(.074,.064,.059), .20*(1.-smoothstep(.001,.006,ax)));}
 // Alpha is a compact classification for the multisample resolve.
 // 1..7 = skin, jersey, shorts, shoe, load, handle, set. 8 = primary. 11..13 = fading primary over skin, jersey, shorts.
 // 14 = fading into the board, 15 = no inner outline.
 var material=select(1.,2.,jerseyMask);
 if(m>.5 && !(her && leg && m<1.5 && z<-.178)){material=select(3.,4.,m>1.5);}
 if(m>5.5){material=select(5.,select(6.,7.,m>7.5),m>6.5);}
 if(hairy){material=7.;}
 // Edge-on faces of the thin hoop parts would be all outline.
 if(m>12.5 && ${gear ? 'm<16.5 && ' : ''}N.z<.35 && (m<14.5 || m>15.5)){material=15.;}
 if(inside>.86){if(glow>=.999){material=8.;}else if(material<3.5){material=10.+material;}}
 if(seat && ax<.007){material=9.;}
 if(v.gone>0.){col=mix(col,paint.bg.rgb,v.gone);material=14.;}
${gear ? cord(!!props) : ''} return vec4f(col,(material*16.+round(clamp(N.z,0.,1.)*15.))/255.);
}
@group(0) @binding(3) var lit:texture_multisampled_2d<f32>;
@group(0) @binding(4) var depth:texture_depth_multisampled_2d;
@vertex fn full(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 return vec4f(array(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.))[i],0.,1.);
}
// A tap past the canvas would wrap to its far edge, where the hoop may be cut off.
fn tap(q:vec2i)->f32{return textureLoad(lit,clamp(q,vec2i(0),vec2i(scene.viewport.xy)-1),0).a;}
// How strongly a sample is outlined: fully, or by how much of a fading piece is left.
fn outlined(a:f32)->f32{
 if(a<=0.${gear ? ' || a>.998' : ''}){return 0.;}
 return select(1.,1.-scene.hair.y,a>.876 && a<.94);
}
@fragment fn compose(@builtin(position) pos:vec4f)->@location(0) vec4f {
 let xy=vec2i(pos.xy);
 let halfSize=scene.viewport.xy*.5;
 let dark=paint.bg.w<.5;
 let fades=sideFade();
 let glow=1.-clamp(min(fades.x,fades.y),0.,1.);
 // Fade the muscle contour out smoothly as glow drops toward .35.
 let contour=glow*smoothstep(.35,.6,glow);
 let fadeEdge=1.-smoothstep(0.,.85,glow);
 var sum=vec3f(0.);var coverage=0.;var solid=0.;var muscle=0.;var seatSeam=false;
 for(var k=0;k<4;k++){
  let val=textureLoad(lit,xy,k);
  sum+=val.rgb*.25;coverage+=select(0.,.25,val.a>0.);
  solid+=select(0.,.25,val.a>.5 && val.a<.63);
  muscle+=select(0.,.25,(val.a>.5 && val.a<.563) || (val.a>.688 && val.a<.876));
  seatSeam=seatSeam || (val.a>.56 && val.a<.63);
 }
 let px=scene.viewport.w;
 let ink=select(vec3f(.137,.103,.08),vec3f(1.,.943,.829),dark);
 let dust=hash(floor(pos.xy));
 let x=pos.x/px;
 let wobble=.22*sin(x*.125)+.096*sin(x*.4);
 var shadow=vec4f(0.);
 if(coverage<1.){
  let floorY=halfSize.y+(scene.dir.w-scene.flags.z)*scene.up.w*halfSize.x;
  let dz=abs((pos.y-floorY)/px-wobble);
  let span=scene.flags.w*scene.up.w*halfSize.x/px;
  let alpha=(1.-smoothstep(.0,.7,dz))*(1.-smoothstep(span-6.,span,abs(pos.x-halfSize.x)/px))*.47;
  shadow=vec4f(ink*alpha,alpha);
 }
 let z=textureLoad(depth,xy,0);
 // Keep the same contour width through foreshortening and across loft seams.
 var shaded=sum;
 if(solid<1. && !seatSeam){
  let center=round(textureLoad(lit,xy,0).a*255.);
  let mat=floor(center/16.);
  let isFade=mat>10.5 && mat<13.5;
  let baseMat=select(mat,mat-10.,isFade);
  let nz=fract(center/16.);
  let radius=.86;
  var edge=0.;var activeCount=0.;var rim=0.;
  {
   // Outside the silhouette only coverage is needed. Four cardinal taps
   // skip the depth/normal/material work on empty tiles.
   if(coverage==0.){
    let a=vec2i(i32(round(px*radius)),0);
    rim=outlined(tap(xy+a))+outlined(tap(xy-a))+outlined(tap(xy+a.yx))+outlined(tap(xy-a.yx));
    rim*=1.63;
   }else{
   for(var i=0;i<8;i++){
    let a=f32(i)*.785398;
    let dir=vec2f(cos(a),sin(a));
    let q=xy+vec2i(round(dir*px*radius));
    let k=round(tap(q)*255.);
    let other=floor(k/16.);
    let otherFade=other>10.5 && other<13.5;
    let otherBase=select(other,other-10.,otherFade);
    if(other==8. || otherFade){activeCount+=1.;}
    if(other>0. && other!=15.){
     rim+=outlined(k/255.);
     if(baseMat>0. && baseMat<14. && other!=14. && other!=8. && other!=9.){
      let dz=(textureLoad(depth,q,0)-z)*8.;
      let overlap=smoothstep(.046,.108,dz);
      let boundary=f32(baseMat!=otherBase && baseMat<otherBase);
      let crease=smoothstep(.54,.87,abs(nz-fract(k/16.)))*smoothstep(.015,.048,dz);
      let w=select(1.,fadeEdge,isFade || otherFade);
      edge=max(edge,max(max(overlap,crease),boundary)*w);
     }
    }
   }
  }
  }
  if(coverage<1.){
   let strength=select(.96,.74+.22*dust,dark);
   let a=min(1.,rim*select(.66,.53,dark))*strength;
   shadow=vec4f(ink*a,a)+shadow*(1.-a);
  }
  if(coverage>0.){
   let line=select(vec3f(.112,.08,.061),vec3f(.963,.91,.82),dark && (baseMat==3. || baseMat==4. || baseMat==5. || baseMat==7.));
   shaded=mix(shaded,line*coverage,edge*.56);
   if(activeCount>0. && muscle<.5 && !(baseMat==3. && activeCount>=3.)){
    let stroke=vec3f(.034,.029,.025);
    shaded=mix(shaded,stroke*coverage,min(1.,activeCount*.77)*contour);
   }
   // A partially covered triangle on the pelvis may expose one sample of a
   // hidden shorts edge. Seal only surrounded samples, preserving the seam.
   if(activeCount>=6. && (baseMat==3. || mat==8. || isFade) && coverage==1.){shaded=mix(shaded,paint.marker.rgb,contour);}
  }
 }
 let fg=vec4f(shaded,coverage)+shadow*(1.-coverage);
 ${clear ? 'return fg;' : 'return vec4f(fg.rgb+paint.bg.rgb*(1.-fg.a),1.);'}
}
`

/** Every exercise, and the dunk. */
export const CHALK_SHADER = chalkShader(false)
/**
 * The same with the payoff sports' gear. It is a second program because any added code, even
 * behind a branch, lets the GPU's compiler round the shared parts differently: a pixel here and
 * there in the demos would change.
 */
export const CHALK_GEAR_SHADER = chalkShader(true)
/** Both again with no ground behind the figure, for a picture that has its own (the streak's fire). */
export const clearChalkShader = (gear: boolean) => chalkShader(gear, true)
/** The gear program with props of a scene's own, for a picture that has its own ground. */
export const propShader = (props: PropPaint) => chalkShader(true, true, props)
