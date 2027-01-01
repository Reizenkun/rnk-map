/** The programs of the graphics card. All lengths are pixels of the screen, and every colour is multiplied by its opacity. */
import { SHADE_STEP } from '../data/ground-file.ts';
import { RAMP } from './paint.ts';

/** From metres to pixels around the middle of the view, y up. */
const CAMERA = `#version 300 es
precision highp float;
uniform vec2 u_centre;
uniform vec2 u_scale;
uniform vec2 u_halfPx;
vec2 toPx(vec2 place) { return (place - u_centre) * u_scale; }
vec4 toClip(vec2 px) { return vec4(px / u_halfPx, 0.0, 1.0); }
`;

/** The colour of a corner comes from the ramp, and the card mixes the three colours over the triangle. */
export const MESH_VERTEX = `${CAMERA}
layout(location = 0) in vec2 a_place;
layout(location = 1) in float a_shade;
uniform vec4 u_ramp[${RAMP.length}];
out vec4 v_colour;
void main() {
  gl_Position = toClip(toPx(a_place));
  float shade = a_shade / ${SHADE_STEP}.0;
  int step = min(int(shade), ${RAMP.length - 2});
  v_colour = mix(u_ramp[step], u_ramp[step + 1], shade - float(step));
}
`;

export const MESH_FRAGMENT = `#version 300 es
precision mediump float;
in vec4 v_colour;
out vec4 o_colour;
void main() { o_colour = v_colour; }
`;

export const AREA_VERTEX = `${CAMERA}
layout(location = 0) in vec2 a_place;
void main() { gl_Position = toClip(toPx(a_place)); }
`;

export const AREA_FRAGMENT = `#version 300 es
precision mediump float;
uniform vec4 u_colour;
out vec4 o_colour;
void main() { o_colour = u_colour; }
`;

/**
 * All zones in one call: each corner has the colour, the opacity and the number of its zone. The zone under the cursor covers
 * a little more of the ground, but one that is not visible stays so.
 */
export const ZONE_VERTEX = `${CAMERA}
layout(location = 0) in vec2 a_place;
layout(location = 1) in vec4 a_colour;
layout(location = 2) in float a_number;
uniform float u_litNumber;
out vec4 v_colour;
void main() {
  gl_Position = toClip(toPx(a_place));
  bool isLit = a_number == u_litNumber && a_colour.a > 0.0;
  float opacity = min(a_colour.a + (isLit ? 0.14 : 0.0), 1.0);
  v_colour = vec4(a_colour.rgb, 1.0) * opacity;
}
`;

/**
 * One instance is one piece of a line, from a point of the buffer to the next one. It is drawn with round ends, so every
 * joint is round. A mark ends the line: no piece starts there.
 */
export const LINE_VERTEX = `${CAMERA}
layout(location = 0) in vec2 a_from;
layout(location = 1) in vec2 a_to;
layout(location = 2) in vec2 a_look;
uniform float u_leastPx;
out vec2 v_place;
flat out float v_length;
flat out float v_half;
void main() {
  if (a_look.y > 0.5) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  vec2 from = toPx(a_from);
  vec2 step = toPx(a_to) - from;
  v_length = length(step);
  v_half = max(a_look.x * 0.25 * u_scale.x, u_leastPx) * 0.5;
  vec2 ahead = v_length > 0.0 ? step / v_length : vec2(1.0, 0.0);
  float reach = v_half + 1.0;
  float along = (gl_VertexID & 1) == 0 ? -reach : v_length + reach;
  float across = (gl_VertexID & 2) == 0 ? -reach : reach;
  v_place = vec2(along, across);
  gl_Position = toClip(from + ahead * along + vec2(-ahead.y, ahead.x) * across);
}
`;

/** How much of a pixel the line covers comes from the distance to its middle. */
export const LINE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_place;
flat in float v_length;
flat in float v_half;
uniform vec4 u_colour;
out vec4 o_colour;
void main() {
  float beyond = max(max(-v_place.x, v_place.x - v_length), 0.0);
  float far = length(vec2(beyond, v_place.y));
  o_colour = u_colour * min(clamp(v_half + 0.5 - far, 0.0, 1.0), 2.0 * v_half);
}
`;
