import React from "react";

const passthrough = (name) => {
  const C = ({ children }) => React.createElement(React.Fragment, null, children);
  C.displayName = name;
  return C;
};

const Screen = () => null;

export const Stack = Object.assign(passthrough("Stack"), { Screen });
export const Tabs = Object.assign(passthrough("Tabs"), { Screen });

/*
 * `asChild` is expo-router's way of handing its press behaviour to the child;
 * dropped here, since a static render has nothing to press. So are the React
 * Native text props a real Link forwards to its Text -- on a DOM element
 * react-dom only complains about them, and that noise buries real errors.
 */
export const Link = ({ children, asChild, href, style, numberOfLines, ...rest }) =>
  React.createElement("a", { href: String(href ?? "") }, children);

export const Redirect = ({ href }) => React.createElement("span", { "data-redirect": String(href) });

export const router = { replace() {}, push() {}, back() {} };

let params = {};
export const useLocalSearchParams = () => params;
export const setParams = (next) => { params = next; };

export const useFocusEffect = (effect) => { React.useEffect(() => effect(), [effect]); };

export default { Stack, Tabs, Link, Redirect, router, useLocalSearchParams, useFocusEffect };
