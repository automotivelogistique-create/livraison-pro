# PLAN DE CORRECTION — PointagePro Livraison (Pour Kilo Code)

**Source :** `DIAGNOSTIC_SENIOR_KILOCODE.md` + Vérification 2026-09-30  
**Objectif :** Rendre le projet déployable (Docker + APK + Sync temps réel)  
**Mode :** Exécution séquentielle, validation à chaque étape

---

## 📋 PHASE 1 — BLOQUANTS CRITIQUES (Ordre Strict)

### **Tâche 1.1 — Corriger encodage `server.cjs` (UTF-16 → UTF-8)**
```bash
# Vérifier encodage actuel
file server.cjs
# Attendu : "UTF-16 little-endian"

# Convertir
iconv -f UTF-16LE -t UTF-8 server.cjs > server.cjs.tmp && mv server.cjs.tmp server.cjs

# Valider
head -5 server.cjs
# Doit afficher du JS lisible (pas \u0000)
```

**Critère de succès :** `node -c server.cjs` passe sans erreur.

---

### **Tâche 1.2 — Corriger `handleUpdateColis` dans `App.tsx` (ligne ~1107)**
```typescript
// AVANT (ligne 1107-1112) :
const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  setColisMap(prev => ({ ...prev, [key]: lines }));
  broadcastLocalSync({ type: 'colis', payload: { key, lines, activeSessionId } });
  // ❌ MANQUANT : push serveur
};

// APRÈS :
const handleUpdateColis = (key: string, lines: ColisGroupLine[]) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  setColisMap(prev => {
    const next = { ...prev, [key]: lines };
    // Push serveur
    if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        enqueuePush('session', { ...session, colis: next }, serverUrl, clientIdRef.current);
        broadcastLocalSync({ type: 'session', payload: { ...session, colis: next } });
      }
    }
    return next;
  });
};
```

**Critère de succès :** Modification colis dans `App.tsx` → visible dans `GET /api/sync` et reçue via SSE sur autre appareil.

---

### **Tâche 1.3 — Corriger `handleAssignPalette` dans `App.tsx` (ligne ~1114)**
```typescript
// AVANT (ligne 1114-1133) :
const handleAssignPalette = (key: string, qtyPerColis: number, palette: string) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  const targetPal = (palette || '').trim();
  setColisMap(prev => { ... });
  setScannedItems(prev => ...);
  broadcastLocalSync({ type: 'session', payload: { id: activeSessionId, colisKey: key, palette: targetPal } });
  // ❌ MANQUANT : push serveur
};

// APRÈS :
const handleAssignPalette = (key: string, qtyPerColis: number, palette: string) => {
  if (isClosed) return;
  viewDirtyRef.current = true;
  const targetPal = (palette || '').trim();
  
  setColisMap(prev => {
    const next = { ...prev };
    if (next[key]) {
      next[key] = next[key].map(line => ({ ...line, palette: targetPal }));
    }
    // Push serveur
    if (activeSessionId && syncEnabled && serverUrl && clientIdRef.current) {
      const session = sessions.find(s => s.id === activeSessionId);
      if (session) {
        enqueuePush('session', { ...session, colis: next }, serverUrl, clientIdRef.current);
        broadcastLocalSync({ type: 'session', payload: { ...session, colis: next } });
      }
    }
    return next;
  });

  setScannedItems(prev => prev.map(s =>
    s.cableCode + '-' + s.orderNumber === key ? { ...s, paletteId: targetPal } : s
  ));
};
```

**Critère de succès :** Assignation palette → persistée après reload + synchronisée via SSE.

---

### **Tâche 1.4 — Corriger fallback palette `""` dans `handleManualAddItem` (ligne ~1100)**
```typescript
// AVANT :
paletteId: paletteId && paletteId !== '' ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),

// APRÈS :
paletteId: (paletteId && paletteId !== '') ? paletteId : (currentPalette && currentPalette !== ALL_PALETTES ? currentPalette : ''),
```

**Critère de succès :** Ajout manuel sans palette sélectionnée → utilise `currentPalette` (pas chaîne vide).

---

### **Tâche 1.5 — Corriger encodage `App.tsx` (UTF-8 sans BOM)**
```bash
# Dans VS Code : File → Save with Encoding → UTF-8 (sans BOM)
# Ou en CLI :
iconv -f UTF-8 -t UTF-8 App.tsx > App.tsx.tmp && mv App.tsx.tmp App.tsx
# Vérifier : head -15 App.tsx → commentaires français lisibles
```

**Critère de succès :** `npx tsc --noEmit` sans erreurs d'encodage.

---

## 📋 PHASE 2 — CONFIGURATION RUNTIME

### **Tâche 2.1 — Corriger `localStorage` URL de sync**
```javascript
// Dans navigateur (Console F12) ou via SettingsWindow :
localStorage.setItem('pointagepro_server_url', 'http://backend:3025');
// En dev local :
localStorage.setItem('pointagepro_server_url', 'http://localhost:3025');
```

**Critère de succès :** `GET /api/sync` et `/api/events` répondent 200.

---

### **Tâche 2.2 — Valider `frontend/nginx.conf` (Déjà OK)**
```nginx
# Vérifier présence :
location /api/ {
    proxy_pass http://backend:3025;
    proxy_http_version 1.1;
    proxy_set_header Connection '';
    proxy_read_timeout 60s;
}
location /api/events {
    proxy_pass http://backend:3025;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
}
```
**Critère de succès :** `curl http://localhost:8080/api/health` → 200 (via nginx proxy).

---

## 📋 PHASE 3 — NETTOYAGE WORKING TREE

### **Tâche 3.1 — Supprimer fichiers parasites**
```bash
# Fichiers test / temporaires
rm -f *.cjs *.js test-*.js final-*.cjs verify.cjs write_file.js zip_apk*.py create_tests.js
rm -rf test/ backups/
rm -f BUILD_STATUS.md DIAGNOSTIC_OPERATIONS_MANUELLES.md PLAN_UNIQUE_EXECUTION.md
rm -f sessiondetail_diff.txt sessiondetail_patch.txt test-btns.cjs test-results.txt test-sync-bugs.js tsc-output.txt
# GARDER : DIAGNOSTIC_SENIOR_KILOCODE.md
```

---

## 📋 PHASE 4 — VALIDATION COMPLÈTE

### **Tâche 4.1 — Build Docker**
```bash
docker compose build --no-cache
# Doit passer : backend, frontend, db, backup
```

### **Tâche 4.2 — Démarrage Stack**
```bash
docker compose up -d
docker compose ps
# Tous services : Up (healthy)
```

### **Tâche 4.3 — Health Checks**
```bash
# Backend direct
curl http://localhost:3025/api/health
# {"ok":true,"db":"postgres","time":...}

# Via nginx proxy
curl http://localhost:8080/api/health
# Même réponse

# SSE
curl -N http://localhost:3025/api/events | head -3
# retry: 3000 ...
# : ping ...
```

### **Tâche 4.4 — Test Sync Bout-en-Bout**
```bash
# 1. Ouvrir app sur 2 appareils/navigateurs
# 2. Se connecter (admin/admin123)
# 3. Créer/ouvrir session sur appareil A
# 4. Modifier colis (handleUpdateColis) sur A
# 5. Vérifier réception sur B en < 1s (SSE)
# 6. Assigner palette (handleAssignPalette) sur A
# 7. Vérifier palette sur B
# 8. Recharger page B → données persistées
```

### **Tâche 4.5 — Build APK Final**
```bash
npm run build && npx cap copy android
cd android && ./gradlew assembleRelease
# BUILD SUCCESSFUL → app-release.apk (~26 MB)
```

---

## ✅ CHECKLIST DE VALIDATION FINALE

| # | Test | Critère | Statut |
|---|---|---|---|
| 1 | `node -c server.cjs` | Exit 0 | ☐ |
| 2 | `npx tsc --noEmit` | 0 erreur | ☐ |
| 3 | `docker compose build --no-cache` | Tous services OK | ☐ |
| 4 | `curl /api/health` (direct + proxy) | 200 OK | ☐ |
| 5 | `curl /api/events` | SSE stream | ☐ |
| 6 | Modif colis App.tsx → SSE reçu | < 1s | ☐ |
| 7 | Assign palette App.tsx → persisté | Après reload | ☐ |
| 8 | Ajout manuel sans palette | currentPalette utilisée | ☐ |
| 9 | `./gradlew assembleRelease` | APK générée | ☐ |

---

## 📝 NOTES POUR KILO CODE

1. **Ne pas modifier** `SessionDetailPage.tsx` (déjà correct) — seulement `App.tsx`
2. **Copier la logique** de `SessionDetailPage.tsx:handleUpdateColis` vers `App.tsx`
3. **Tester chaque tâche** avant de passer à la suivante
4. **Commiter** après chaque phase (messages clairs)
5. **Pousser** `origin/main` à la fin

---

## 📁 FICHIERS À MODIFIER

| Fichier | Tâches |
|---|---|
| `server.cjs` | 1.1 (encodage) |
| `App.tsx` | 1.2, 1.3, 1.4, 1.5 |
| `frontend/nginx.conf` | 2.2 (vérif only) |
| `localStorage` (runtime) | 2.1 |
| Working tree | 3.1 (nettoyage) |

---

**Durée estimée :** 2-3h pour Phase 1-2, 1h pour Phase 3-4  
**Prérequis :** Docker, Node 20, Java 17, Android SDK (pour APK)

---

*Plan prêt pour exécution par Kilo Code.*