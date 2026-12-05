import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import { AppHeader } from "@/components/app/app-header";
import { ChatPanel } from "@/components/app/chat-drawer";
import { ChatProvider } from "@/components/app/chat-state";
import { BillDetailModal } from "@/components/app/dashboard/overview-parts";
import { ModelProvider } from "@/components/app/model-context";
import { Toaster } from "@/components/base/toast/toast";
import "@/styles/globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], axes: ["opsz"] });
// Serif for dashboard card headings only (the font-serif utility).
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], axes: ["opsz"] });

export const metadata: Metadata = {
  title: "Bijlli: your electricity dashboard",
  description: "Add K-Electric, LESCO or IESCO bills to see your electricity use and costs, and ask questions about them.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col bg-background-full text-text-primary">
        <ModelProvider>
          <ChatProvider>
            <AppHeader />
            {/* The chat panel docks beside the page and narrows it, rather than covering it. */}
            <div className="flex flex-1 items-start">
              <main className="flex min-w-0 flex-1 flex-col self-stretch">
                <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 py-6 sm:px-6">{children}</div>
              </main>
              <ChatPanel />
            </div>
            <BillDetailModal />
          </ChatProvider>
        </ModelProvider>
        <Toaster />
      </body>
    </html>
  );
}
