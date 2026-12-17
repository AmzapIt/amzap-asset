import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Sidebar from "./components/Sidebar";
import NavigationTracker from "./components/NavigationTracker";
import { auth } from "@/auth";
import { query } from "@/lib/db";
import { loadAccountPermissions } from "@/lib/permissions";
import "./globals.css";

// =========================================================
// Fonts
// =========================================================
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// =========================================================
// Browser metadata
// =========================================================
export const metadata: Metadata = {
  title: "AMZAP Asset",
  description: "AMZAP Asset Management System",
};

// =========================================================
// Root Layout
// =========================================================
export default async function RootLayout({
  children,
}: LayoutProps<"/">) {
  // อ่าน Login Session ฝั่ง Server
  const session = await auth();
  // สิทธิ์ของบัญชี ใช้ซ่อนเมนูที่ไม่มีสิทธิ์ (หน้าและ API ตรวจสิทธิ์ซ้ำเองทุกครั้ง)
  let permissions: string[] = [];
  if (session?.user?.id) {
    try {
      const account = await loadAccountPermissions({ query }, session.user.id);
      if (account?.is_active) permissions = [...account.permissions];
    } catch (error) {
      console.error("Load menu permissions failed", error);
    }
  }

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-slate-50 lg:flex">
        {/* ถ้าไม่ได้ Login Sidebar จะ return null
            เช่นตอนอยู่หน้า /login */}
        <Sidebar user={session?.user ?? null} permissions={permissions} />
        {/* จดเส้นทางที่เปิด ให้ปุ่ม "← กลับ" รู้ว่ามาจากหน้าไหน */}
        <NavigationTracker />

        {/* เนื้อหาของหน้าปัจจุบัน */}
        <div
          className={`app-content min-w-0 flex-1 ${session?.user ? "pt-16 lg:pt-0" : ""}`}
        >
          {children}
        </div>
      </body>
    </html>
  );
}
