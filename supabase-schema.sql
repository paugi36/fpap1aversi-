-- FPAP Poker — Supabase schema
-- Executa a: Dashboard → SQL Editor → New query → Run all
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Crea la taula
CREATE TABLE IF NOT EXISTS fpap_data (
  id          TEXT        PRIMARY KEY,
  value       TEXT        NOT NULL,
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- 2. RLS: permet tothom llegir i escriure (la seguretat d'admin és a l'app)
ALTER TABLE fpap_data ENABLE ROW LEVEL SECURITY;

-- Elimina polítiques anteriors si existeixen
DROP POLICY IF EXISTS "Public all"    ON fpap_data;
DROP POLICY IF EXISTS "Public read"   ON fpap_data;
DROP POLICY IF EXISTS "Auth insert"   ON fpap_data;
DROP POLICY IF EXISTS "Auth update"   ON fpap_data;
DROP POLICY IF EXISTS "Auth delete"   ON fpap_data;
DROP POLICY IF EXISTS "Auth write"    ON fpap_data;

-- Política única: accés total per a la anon key (que és el que usa l'app)
CREATE POLICY "Anon full access"
  ON fpap_data
  FOR ALL
  TO anon
  USING (true)
  WITH CHECK (true);

-- 3. Activa Realtime (opcional, el polling funciona sense això)
-- Si vols WebSocket en temps real:
ALTER PUBLICATION supabase_realtime ADD TABLE fpap_data;

-- ─────────────────────────────────────────────────────────────────────────────
-- IMPORTANT: A Supabase Dashboard → Settings → API
-- Assegura't que "anon" key tingui accés habilitat.
-- ─────────────────────────────────────────────────────────────────────────────
