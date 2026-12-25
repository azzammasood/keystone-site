import type { ReactNode } from "react";

// Remounts on every navigation, so each page arrives with one sonar sweep: a scan line passes
// down the screen. Decoration only: the page itself shows at once. Off for reduced motion.
export default function Template({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="scanline" aria-hidden="true" />
      {children}
    </>
  );
}
