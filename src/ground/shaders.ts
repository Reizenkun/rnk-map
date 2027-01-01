/** The programs of the graphics card. All lengths are pixels of the screen, and every colour is multiplied by its opacity. */
import { SHADE_STEP } from '../data/ground-file.ts';
import { RAMP } from './paint.ts';
import { ZONE_FADE_MS } from './zones.ts';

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
 * All zones in one call: each corner has the colour, the opacity, the number and the time of its zone. The time is when the
 * zone began to come or, as a negative number, when it will have gone. The zone under the cursor covers a little more of the
 * ground, but one that is not visible stays so.
 */
export const ZONE_VERTEX = `${CAMERA}
layout(location = 0) in vec2 a_place;
layout(location = 1) in vec4 a_colour;
layout(location = 2) in float a_number;
layout(location = 3) in float a_timeMs;
uniform float u_nowMs;
uniform float u_litNumber;
uniform float u_light;
out vec4 v_colour;
void main() {
  gl_Position = toClip(toPx(a_place));
  bool isLit = a_number == u_litNumber && a_colour.a > 0.0;
  float opacity = min(a_colour.a + (isLit ? 0.14 * u_light : 0.0), 1.0);
  float passedMs = a_timeMs < 0.0 ? -a_timeMs - u_nowMs : u_nowMs - a_timeMs;
  v_colour = vec4(a_colour.rgb, 1.0) * opacity * smoothstep(0.0, ${ZONE_FADE_MS}.0, passedMs);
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

/** The pictures in one row of the sheet with the characters of the postal codes. */
export const SHEET_COLUMNS = 16;

/** One instance is one character. At rest each code stands on whole pixels, so its letters are sharp. */
export const CODE_VERTEX = `${CAMERA}
layout(location = 0) in vec2 a_place;
layout(location = 1) in vec3 a_character;
uniform sampler2D u_sheet;
uniform bool u_isAtRest;
uniform vec2 u_picture;
uniform float u_top;
uniform float u_growth;
uniform float u_first;
out vec2 v_place;
out float v_opacity;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 middle = toPx(a_place);
  if (u_isAtRest) middle = floor(middle + u_halfPx + 0.5) - u_halfPx;
  vec2 off = vec2(a_character.x, u_top) + vec2(corner.x, -corner.y) * u_picture;
  gl_Position = toClip(middle + off * u_growth);
  int number = int(a_character.y + u_first);
  vec2 picture = vec2(number % ${SHEET_COLUMNS}, number / ${SHEET_COLUMNS});
  v_place = (picture + corner) * u_picture / vec2(textureSize(u_sheet, 0));
  v_opacity = a_character.z;
}
`;

export const CODE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_sheet;
in vec2 v_place;
in float v_opacity;
out vec4 o_colour;
void main() { o_colour = texture(u_sheet, v_place) * v_opacity; }
`;
