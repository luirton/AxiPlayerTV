export default function HomePage() {
  return (
    <main style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
      <div style={{ maxWidth: 540, textAlign: 'center', border: '1px solid rgba(0,229,255,0.25)', borderRadius: 16, padding: 32, background: 'rgba(15,23,42,0.8)' }}>
        <h1 style={{ color: '#00E5FF', margin: '0 0 12px', fontSize: 28 }}>Axi Player TV • Cloud Engine</h1>
        <p style={{ color: '#94A3B8', lineHeight: 1.6, margin: 0 }}>
          Motor de processamento e catálogo multi-servidor ativo na Vercel (São Paulo • gru1) conectado ao Supabase PostgreSQL (sa-east-1).
        </p>
      </div>
    </main>
  );
}
