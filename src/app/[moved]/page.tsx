import type { Metadata } from "next";
import Link from "next/link";
import { Page } from "@/components/Page";

// Pages that were merged into others keep their address: each sends the reader on. GitHub Pages
// has no server redirects, so this is a meta refresh with a plain link as the fallback.
const MOVED: Record<string, [to: string, name: string]> = {
  backtests: ["/incidents/", "Incidents"],
  atlas: ["/incidents/#atlas", "Incidents"],
  health: ["/ask/#health", "Ask"],
  lineage: ["/catalog/#lineage", "Data"],
  scale: ["/stack/#scale", "Tech stack"],
  briefs: ["/#brief", "the home page"],
  built: ["/about/#site", "About"],
  maker: ["/about/#author", "About"],
  corrections: ["/about/#corrections", "About"],
};
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const dynamicParams = false;
export const metadata: Metadata = { title: "Moved", robots: { index: false } };
export const generateStaticParams = () => Object.keys(MOVED).map((moved) => ({ moved }));

export default async function Moved({ params }: { params: Promise<{ moved: string }> }) {
  const [to, name] = MOVED[(await params).moved]!;
  return (
    <Page title="This page has moved">
      <meta httpEquiv="refresh" content={`0; url=${BASE}${to}`} />
      <p>
        It is now part of <Link prefetch={false} href={to}>{name}</Link>.
      </p>
    </Page>
  );
}
