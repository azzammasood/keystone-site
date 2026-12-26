import { ViewTransition, type ReactNode } from "react";

// Remounts on every navigation. <ViewTransition> runs the change of page as a browser view
// transition: the old page fades out while the new one fades in over it (globals.css, page
// arrival), and one sonar scan line passes down the screen. The background and nav stay live, so
// the screen is never blank. Off for reduced motion; browsers without view transitions swap at once.
export default function Template({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="scanline" aria-hidden="true" />
      <ViewTransition enter="page-in" exit="page-out" default="none">
        <div>{children}</div>
      </ViewTransition>
    </>
  );
}
