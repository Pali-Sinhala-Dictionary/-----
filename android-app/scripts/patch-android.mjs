// `npx cap add android` මගින් සාදන Android project එකට අපගේ සැකසුම් යොදයි:
//  • අයිකන / ආරම්භක තිරය (resources/res)   • versionCode / versionName
//  • GitHub Secrets හි keystore එක ඇත්නම් release signing
import { readFileSync, writeFileSync, cpSync, readdirSync, rmSync, existsSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '..', 'android', 'app');
const resDir = join(appDir, 'src', 'main', 'res');
const must = (ok, msg) => { if (!ok) throw new Error('patch-android: ' + msg); };
must(existsSync(appDir), 'android/app not found — run `npx cap add android` first');

// 1) Capacitor ගේ පෙරනිමි splash.png සියල්ල ඉවත් කර, අපගේ අයිකන හා splash.xml යොදයි
for (const d of readdirSync(resDir)) {
  const f = join(resDir, d, 'splash.png');
  if (d.startsWith('drawable') && existsSync(f)) rmSync(f);
}
cpSync(resolve(here, '..', 'resources', 'res'), resDir, { recursive: true });

// 1b) ස්වදේශීය (Java) කේතය: MainActivity (Play In-App Update) + AppBars plugin (තීරු වර්ණය, installer())
const javaDir = join(appDir, 'src', 'main', 'java', 'com', 'yogasrama', 'psu');
must(existsSync(join(javaDir, 'MainActivity.java')), 'MainActivity.java not found in ' + javaDir);
for (const f of ['MainActivity.java', 'AppBarsPlugin.java']) cpSync(resolve(here, '..', 'native', f), join(javaDir, f));

// 1c) icon එක යටින් පෙනෙන නම (launcher label) — capacitor.config.json හි appName ("ශබ්දකෝෂය")
{
  const sf = join(resDir, 'values', 'strings.xml');
  const appName = JSON.parse(readFileSync(resolve(here, '..', 'capacitor.config.json'), 'utf8')).appName;
  let sx = readFileSync(sf, 'utf8');
  sx = sx.replace(/(<string name="app_name">)[^<]*(<\/string>)/, `$1${appName}$2`)
         .replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, `$1${appName}$2`);
  writeFileSync(sf, sx);
  must(sx.includes(`<string name="app_name">${appName}</string>`), 'app_name not set in strings.xml');
  console.log('launcher label (app_name):', appName);
}

// 2) AndroidManifest: අමතර අවසර අවශ්‍ය නැත (ශබ්දකෝෂය සම්පූර්ණයෙන්ම offline; INTERNET Capacitor විසින්ම එක් කරයි)

// 3) app/build.gradle: අනුවාදය + signing
const gf = join(appDir, 'build.gradle');
let g = readFileSync(gf, 'utf8');
const run = parseInt(process.env.GITHUB_RUN_NUMBER || '0', 10);
const vCode = parseInt(process.env.VERSION_CODE || String(100 + run), 10);   // Actions → Run workflow හිදී ඔබ දෙන අගය (Play හි අවසාන අගයට වඩා වැඩි විය යුතුය)
const vName = process.env.VERSION_NAME || `2.0.${run}`;
must(/versionCode\s*=?\s*\d+/.test(g), 'versionCode not found');
g = g.replace(/versionCode(\s*=?\s*)\d+/, `versionCode$1${vCode}`).replace(/versionName(\s*=?\s*)"[^"]*"/, `versionName$1"${vName}"`);
if (!g.includes('signingConfigs')) {
  must(/buildTypes\s*\{/.test(g), 'buildTypes not found');
  g = g.replace(/(\n\s*)buildTypes\s*\{/, `$1signingConfigs {
        release {
            if (System.getenv("KS_FILE")) {
                storeFile = file(System.getenv("KS_FILE"))
                storePassword = System.getenv("KS_PASS")
                keyAlias = System.getenv("KS_ALIAS")
                keyPassword = System.getenv("KS_KEY_PASS")
            }
        }
    }$1buildTypes {`);
  must(/buildTypes\s*\{\s*release\s*\{/.test(g), 'buildTypes.release not found');
  g = g.replace(/(buildTypes\s*\{\s*release\s*\{)/, `$1\n            if (System.getenv("KS_FILE")) { signingConfig = signingConfigs.release }`);
  // පරීක්ෂණ (debug) ඇප් එක දැනට ඇති ඇප් එක ඉවත් නොකර වෙනම install කළ හැකි වීමට: com.yogasrama.psu.debug
  if (!/\bdebug\s*\{/.test(g)) g = g.replace(/(buildTypes\s*\{)/, `$1\n        debug {\n            applicationIdSuffix = ".debug"\n            versionNameSuffix = "-test"\n        }`);
}
// Google Play In-App Updates (MainActivity → Play හි නව version එකක් ඇත්නම් "Update available" තිරය)
if (!g.includes('com.google.android.play:app-update')) {
  must(/dependencies\s*\{/.test(g), 'dependencies block not found');
  g = g.replace(/dependencies\s*\{/, `dependencies {\n    implementation "com.google.android.play:app-update:2.1.0"`);
}
// R8: භාවිත නොවන කේතය / සම්පත් ඉවත් කිරීම (classes.dex 7.4MB → ~1.2MB පමණ). Play Store Android 9+ උපාංගවලට dex සම්පීඩනය
// නොකර යවන නිසා මෙයින් ස්ථාපිත ප්‍රමාණය ~6MB කින් අඩු වේ. Capacitor / අපගේ කේතය native/proguard-rules.pro මගින් රැකේ.
if (/minifyEnabled(\s*=?\s*)false/.test(g)) {
  g = g.replace(/minifyEnabled(\s*=?\s*)false/, (_, sp) => `minifyEnabled${sp}true\n            shrinkResources${sp}true`);
  g = g.replace(/getDefaultProguardFile\(\s*['"]proguard-android\.txt['"]\s*\)/, "getDefaultProguardFile('proguard-android-optimize.txt')");
} else console.warn('patch-android: minifyEnabled false not found — R8 not enabled');
writeFileSync(gf, g);
const pr = join(appDir, 'proguard-rules.pro');
const rules = existsSync(pr) ? readFileSync(pr, 'utf8') : '';
if (!rules.includes('# dpsd keep rules')) writeFileSync(pr, rules + '\n' + readFileSync(resolve(here, '..', 'native', 'proguard-rules.pro'), 'utf8'));

// 4) ස්ථාපිත අනුවාදය ඇප් එක ඇතුළේ (script.js → යාවත්කාලීන දැනුම්දීම සඳහා)
const pub = join(appDir, 'src', 'main', 'assets', 'public');
must(existsSync(pub), 'assets/public not found — run `npx cap sync android` first');
writeFileSync(join(pub, 'app-build.json'), JSON.stringify({ platform: 'android', versionCode: vCode, versionName: vName }) + '\n');

console.log(`patched: versionCode=${vCode} versionName=${vName}, signing=${process.env.KS_FILE ? 'release keystore' : 'none (debug build)'}`);
const vg = resolve(here, '..', 'android', 'variables.gradle');
if (existsSync(vg)) console.log(readFileSync(vg, 'utf8').split('\n').filter(l => /SdkVersion/.test(l)).join('\n'));
