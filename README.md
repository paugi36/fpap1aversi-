# FPAP Poker 🃏

## Configuració Supabase (pas a pas)

### 1. Crea el projecte
- supabase.com → "New project" → dona-li un nom

### 2. Executa l'esquema SQL
- Dashboard → **SQL Editor** → "New query"
- Enganxa el contingut de `supabase-schema.sql` → **Run**

### 3. ⚠️ IMPORTANT — Configura les variables d'entorn a Vercel
- Dashboard Supabase → **Settings → API**
- Copia **Project URL** → `VITE_SUPABASE_URL`
- Copia **anon / public** key → `VITE_SUPABASE_ANON_KEY`
- A Vercel → Settings → Environment Variables → afegeix les dues
- **Redeploy** (Deployments → els tres punts → Redeploy)

### 4. Com verificar que funciona
Obre la consola del navegador (F12 → Console):
- Has de veure `[FPAP] Mode Supabase activat`
- Quan guardis dades: `[FPAP] Saved OK`
- Quan un altre dispositiu canvia dades: `[FPAP] Applying remote update`

Si veus errors, comprova que les variables d'entorn a Vercel són correctes.

### 5. Login admin
- Clica 🔐 Admin
- Usuari: `admin` · Contrasenya: `fpap2025`

## Com funciona la sincronització
L'app fa polling a Supabase cada 2 segons. Quan un dispositiu guarda dades,
els altres les veuen en menys de 2 segons automàticament.

## Prova local (sense Supabase)
```
VITE_LOCAL_MODE=true npm run dev
```

## Desplegament
```bash
npm install
npm run build
# Puja dist/ a Vercel o connecta el repo GitHub
```
