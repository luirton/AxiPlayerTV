import type { ReactNode } from 'react';

export const metadata = {
  title: 'Axi Player TV API',
  description: 'Cloud Processing & Unified Multi-Server Catalog Engine for Axi Player TV',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body style={{ background: '#070A12', color: '#F8FAFC', fontFamily: 'system-ui, sans-serif', margin: 0 }}>
        {children}
      </body>
    </html>
  );
}
