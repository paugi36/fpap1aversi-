# FPAP Poker

App de gestio de torneigs de poquer (Normal, Bounty, Mystery Bounty i Main Event II).
Les dades es guarden al navegador (localStorage). Sense base de dades ni variables d'entorn.

## Executar en local
    npm install
    npm run dev

## Desplegar a Vercel
1. Puja el projecte a GitHub (l'arrel del repositori ha de ser aquesta carpeta: package.json al nivell superior).
2. A Vercel: Add New > Project > importa el repositori. Framework: Vite (es detecta sol). Build: `npm run build`, Output: `dist`.
3. Deploy. No cal cap variable d'entorn.
