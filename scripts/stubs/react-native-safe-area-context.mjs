import React from "react";

export const SafeAreaProvider = ({ children }) =>
  React.createElement(React.Fragment, null, children);

export const useSafeAreaInsets = () => ({ top: 24, bottom: 12, left: 0, right: 0 });

export default { SafeAreaProvider, useSafeAreaInsets };
