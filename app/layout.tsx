import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Guardrail Wallet - spend governance for AI agents",
  description:
    "Natural-language spend policies, virtual cards and scoped Shared Payment Tokens that stop autonomous agents from overspending.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
