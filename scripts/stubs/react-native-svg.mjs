import React from "react";

// react-dom complains loudly about props it does not recognise on a DOM
// element, and that noise would bury a real error. So: only strings and
// numbers, and only the SVG attributes react-dom actually knows -- spelled the
// way it wants them.
const KNOWN = new Set([
  "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "width", "height",
  "fill", "stroke", "strokeWidth", "strokeDasharray", "strokeLinecap",
  "strokeLinejoin", "viewBox", "fontSize", "textAnchor", "opacity", "transform",
]);

function sanitise(props) {
  const out = {};
  for (const [key, value] of Object.entries(props)) {
    if (!KNOWN.has(key)) continue;
    if (typeof value === "string" || typeof value === "number") out[key] = value;
  }
  return out;
}

const tag = (name) => {
  const C = ({ children, ...rest }) => React.createElement(name, sanitise(rest), children);
  C.displayName = name;
  return C;
};

export const Svg = tag("svg");
export const Path = tag("path");
export const Circle = tag("circle");
export const Line = tag("line");
export const Rect = tag("rect");
export const G = tag("g");
export const Text = tag("text");

export default Svg;
