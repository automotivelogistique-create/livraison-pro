# Build APK — Pointage Pro (Livraison)

Procédure pour générer le fichier `pointage-pro-release.apk` signé de
l'application mobile Android (React 19 + Capacitor 8 + Vite).

## 1. Prérequis environnement (Windows)

| Élément | État | Chemin / valeur |
|---|---|---|
| Node.js | ✅ présent (v22.20.0) | `node -v` |
| npm | ✅ présent (v11.12.1) | `npm -v` |
| JDK | ⚠️ **JAVA_HOME INVALIDE** | doit pointer vers `C:\Program Files\Java\jdk-21.0.10` (actuellement `C:\Program Files\Java\jdk-21` → n'existe pas) |
| Android SDK | ✅ configuré | `C:\Users\soufien\AppData\Local\Android\Sdk` (déclaré dans `android/local.properties` → `sdk.dir`) |
| Keystore release | ✅ présent + câblé | `android/app/keystore/pointagepro.keystore` ; identifiants dans `android/gradle.properties` (`POINTAGEPRO_KEYSTORE_PATH/PASSWORD/ALIAS`) |
| Capacitor | ✅ configuré | `capacitor.config.ts` (`appId: com.pointage.livraison`, `androidScheme: 'http'`) |

> Le build release **signe automatiquement** l'APK (pas d'APK « unsigned ») grâce
> aux variables de `android/gradle.properties`. Ne modifiez pas ces valeurs sauf
> nécessité.

## 2. Correction obligatoire de JAVA_HOME (PowerShell)

Le Gradle échoue tant que `JAVA_HOME` n'est pas correct. À faire **avant** le build :

```powershell
# Vérifier la valeur actuelle (provoque l'erreur "invalid directory")
echo $env:JAVA_HOME

# Corriger pour la session courante
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21.0.10"

# Vérifier
& "$env:JAVA_HOME\bin\java.exe" -version
```

Pour un build reproductible, ajoutez cette ligne dans votre profil PowerShell
(`$PROFILE`) ou exportez-la dans l'environnement système.

## 3. Procédure de build (à la racine du projet)

```powershell
# 0. (répéter si nouveau terminal) corriger JAVA_HOME
$env:JAVA_HOME = "C:\Program Files\Java\jdk-21.0.10"

# 1. Installer les dépendances (si pas déjà fait)
npm install

# 2. Build du code web (Vite). Doit finir sans erreur.
npm run build
#   -> génère ./dist

# 3. Synchroniser le web dans le projet Android Capacitor
npx cap sync android

# 4. Générer l'APK release signé
cd android
.\gradlew.bat assembleRelease
cd ..
```

## 4. Emplacement de l'APK généré

```
android/app/build/outputs/apk/release/app-release.apk
```

Pour livrer sous le nom attendu, copier/renommer :

```powershell
Copy-Item android/app/build/outputs/apk/release/app-release.apk `
          pointage-pro-release.apk
```

## 5. Vérifications pré-build (qualité)

```powershell
# TypeScript (zéro erreur attendue)
npx tsc --noEmit

# Build Vite (zéro erreur attendue)
npm run build
```

## 6. Structure mobile concernée (pour vérifier/reprendre le code)

- `App.tsx` : état global + handlers + synchronisation SSE (`subscribeSSE`,
  `flushNow`, file hors-ligne persistée). Branche mobile pilotée par
  `mobileTab` (`HOME | SESSIONS | SCAN | HISTORY`).
- `components/MobileNavBar.tsx` : barre du bas 4 onglets + indicateur réseau.
- `components/MobileHomeScreen.tsx` : écran d'accueil (cartes).
- `components/MobileSessionListScreen.tsx` : liste sessions (recherche + filtres).
- `components/MobileReconciliationScanScreen.tsx` : scan + réconciliation
  (KPI, `BarcodeScanner`, lignes colorées MATCH/MISSING/PARTIAL/EXTRA).
- `components/ColisageEditorModal.tsx` : éditeur colisage
  (`qtyPerColis`, `nbColis`, boutons +1/+5/+10/-1).
- `components/MobileHistoryScreen.tsx` : historique sessions + export.
- `services/sync.ts` : client REST + SSE + file de push séquentielle
  (déjà complet : reconnect auto, `appStateChange`, offline queue).

## 7. Dépannage

| Symptôme | Cause | Correctif |
|---|---|---|
| `JAVA_HOME is set to an invalid directory` | JAVA_HOME → `jdk-21` (inexistant) | `$env:JAVA_HOME = "C:\Program Files\Java\jdk-21.0.10"` |
| `SDK location not found` | `local.properties` absent | vérifier `android/local.properties` → `sdk.dir=C:\Users\soufien\AppData\Local\Android\Sdk` |
| APK non signé / `Keystore was tampered` | identifiants keystore | utiliser les valeurs de `android/gradle.properties` (ne pas les changer) |
| Écran blanc dans l'APK | build web non synchronisé | relancer `npm run build` puis `npx cap sync android` |
| Pas de son/vibration au scan | webview | normal sur desktop ; OK sur APK |

## 8. Notes

- Ne pas modifier `vite.config.ts` (le `server.port: 3000` est pour le dev ;
  l'APK utilise le bundle `dist` copié par Capacitor).
- L'URL du serveur backend est saisissable dans l'app (Paramètres) ; défaut
  port `3025` (`services/sync.ts` → `normalizeServerUrl`).
- Le build ne nécessite pas le serveur backend pour produire l'APK.
