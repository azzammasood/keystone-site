import type { Metadata, Viewport } from "next";
import { Space_Mono, Sora, Syne } from "next/font/google";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import "./globals.css";

const mono = Space_Mono({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-space-mono" });
const sora = Sora({ subsets: ["latin"], weight: ["600"], variable: "--font-sora" });
// The hero and the intro only: its very wide capitals are the site's signature, but tire the eye elsewhere.
const syne = Syne({ subsets: ["latin"], weight: ["800"], variable: "--font-syne" });

export const metadata: Metadata = {
  title: { default: "Keystone", template: "%s · Keystone" },
  description:
    "Open-source supply-chain radar: public GitHub activity linked to packages and known vulnerabilities. Signals, never predictions.",
};

export const viewport: Viewport = { themeColor: "#02060d", width: "device-width", initialScale: 1 };

// Applied before paint: the saved mode, the `js` class that enables motion, and on the home page
// the `intro` class that covers the landing until the intro (components/home/Intro) mounts. The
// intro plays on a browser's first visit only (localStorage), not once per session.
const base = JSON.stringify(process.env.NEXT_PUBLIC_BASE_PATH ?? "");
const boot = `(function(d){d.classList.add("js");try{var m=localStorage.getItem("keystone-mode");if(m)d.dataset.mode=m;var p=location.pathname;if((p===${base}+"/"||p===${base})&&!localStorage.getItem("keystone-intro-seen")&&!matchMedia("(prefers-reduced-motion: reduce)").matches)d.classList.add("intro")}catch(e){}})(document.documentElement)`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${mono.variable} ${sora.variable} ${syne.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: boot }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <div id="water" aria-hidden="true" />
        <Nav />
        <main id="main">{children}</main>
        <footer className="site">
          <nav aria-label="More">
            <Link prefetch={false} href="/about/#corrections">Corrections and removal</Link>
            <a href="https://github.com/azzammasood/keystone-pipeline">Source on GitHub</a>
          </nav>
        </footer>
      </body>
    </html>
  );
}
