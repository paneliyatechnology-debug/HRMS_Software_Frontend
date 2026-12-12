import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { SocketProvider } from '../context/SocketContext';
import { WorkSessionProvider } from '../context/WorkSessionContext';
import { AIChatProvider } from '../context/AIChatContext';
import { AIAssistant } from '../components/ai-assistant/AIAssistant';
import { OfflineScreen } from '../components/common/OfflineScreen';
import { PhoneSecureLink } from '../components/common/PhoneSecureLink';
import { PwaInstallPrompt } from '../components/common/PwaInstallPrompt';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
});

export const dynamic = 'force-dynamic';
export const dynamicParams = true;
export const revalidate = 0;

export const viewport: Viewport = {
  themeColor: '#166534',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'MyOwn HRMS — Enterprise Workforce & Talent Management System',
  description: 'Production-ready Human Resource Management System with complete employee lifecycle management, biometric attendance, payroll calculation, ATS recruitment, and compliance reporting.',
  applicationName: 'MyOwn HRMS',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'MyOwn HRMS',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: [
      { url: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

import fs from 'fs';
import path from 'path';

function getLiveEnvConfig() {
  let apiUrl = '';
  let socketUrl = '';
  try {
    const envPath = path.join(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const apiMatch = content.match(/NEXT_PUBLIC_API_URL\s*=\s*([^\r\n]+)/);
      const socketMatch = content.match(/NEXT_PUBLIC_SOCKET_URL\s*=\s*([^\r\n]+)/);
      if (apiMatch) apiUrl = apiMatch[1].trim().replace(/^['"]|['"]$/g, '');
      if (socketMatch) socketUrl = socketMatch[1].trim().replace(/^['"]|['"]$/g, '');
    }
  } catch (err) {
    console.warn('Could not read .env from disk in layout:', err);
  }

  if (!apiUrl) {
    apiUrl = process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_BACKEND_URL || '';
  }
  if (!socketUrl) {
    socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || '';
  }

  return { apiUrl, socketUrl };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const liveEnv = getLiveEnvConfig();

  return (
    <html lang="en" className={`${inter.variable} h-full light`}>
      <head>
        <meta name="hrms-live-env" content={JSON.stringify(liveEnv)} />
      </head>
      <body className="h-full bg-slate-50 text-slate-900 selection:bg-indigo-600 selection:text-white m-0 p-0 antialiased font-sans">
        <OfflineScreen />
        <PhoneSecureLink />
        <PwaInstallPrompt />
        <ThemeProvider>
          <AuthProvider>
            <SocketProvider>
              <WorkSessionProvider>
                <AIChatProvider>
                  {children}
                  <AIAssistant />
                </AIChatProvider>
              </WorkSessionProvider>
            </SocketProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
