import type { Metadata, Viewport } from 'next';
import { Inter, Syne, DM_Mono } from 'next/font/google';
import '@/styles/globals.css';

const syne = Syne({
  subsets: ['latin'],
  variable: '--font-syne',
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const dmMono = DM_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: {
    default:  'CaneIQ — AI Cane Grading Platform | ISMA SugarNXT',
    template: '%s | CaneIQ',
  },
  description: 'Real-time AI sugarcane grading — Pol% estimation with ±0.18% accuracy. ISMA SugarNXT platform.',
  keywords: ['sugarcane', 'grading', 'AI', 'Pol%', 'NIR spectroscopy', 'ISMA', 'SugarNXT'],
};

export const viewport: Viewport = {
  themeColor: '#0A0E1A',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${syne.variable} ${inter.variable} ${dmMono.variable}`}>
      <body className="font-sans bg-[#0A0E1A] text-gray-100 antialiased">
        {children}
      </body>
    </html>
  );
}
