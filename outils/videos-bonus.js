// Met à jour data/videos.js à partir de la liste publique des vidéos de la chaîne YouTube.
// Lancé toutes les heures par .github/workflows/videos-bonus.yml.
// Une vidéo est un « bonus » si son titre ne commence pas par « L'actu tech et geek ».
// Les vidéos déjà dans la liste ne sont jamais retirées, et leur titre n'est pas modifié.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const CHAINE = "UCniJ-7roF_qfbwfe-nX-kBQ";
const FICHIER = path.join(__dirname, "..", "data", "videos.js");
const ENTETE = `// Vidéos bonus (Shorts YouTube), de la plus récente à la plus ancienne.
// Mis à jour automatiquement toutes les heures par outils/videos-bonus.js.
// Une vidéo encore privée ou programmée reste cachée : elle apparaît toute seule dès qu'elle est publique.
`;

function texteSimple(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
}
function nettoyer(titre) {
  return titre
    .replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]/gu, "")
    .replace(/#[\p{L}\p{N}_]+/gu, "")
    .replace(/\s+/g, " ").trim();
}
function estNews(titre) {
  return /^l['’]actu tech et geek/i.test(nettoyer(titre));
}
function lireFlux(xml) {
  return (xml.match(/<entry>[\s\S]*?<\/entry>/g) || []).map(function (e) {
    const champ = function (re) { const m = re.exec(e); return m ? m[1].trim() : ""; };
    return {
      id: champ(/<yt:videoId>([\w-]{11})<\/yt:videoId>/),
      titre: texteSimple(champ(/<title>([\s\S]*?)<\/title>/)),
      date: champ(/<published>(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/)
    };
  }).filter(function (v) { return v.id && v.titre; });
}
function fusionner(liste, flux) {
  const sortie = liste.map(function (v) { return Object.assign({}, v); });
  flux.filter(function (v) { return !estNews(v.titre); }).forEach(function (v) {
    const connue = sortie.find(function (x) { return x.id === v.id; });
    if (connue) { if (v.date) connue.date = v.date; }
    else sortie.push({ id: v.id, titre: nettoyer(v.titre) || "Vidéo bonus", date: v.date });
  });
  // Sans date = pas encore publique : en tête, elle sera la plus récente à sa sortie.
  return sortie.sort(function (a, b) { return (b.date || "9999").localeCompare(a.date || "9999"); });
}

async function principal() {
  const r = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + CHAINE);
  if (!r.ok) throw new Error("YouTube a répondu " + r.status);
  const flux = lireFlux(await r.text());
  if (!flux.length) throw new Error("Aucune vidéo lue : data/videos.js n'est pas modifié.");
  const ancien = fs.readFileSync(FICHIER, "utf8");
  const ctx = { window: {} };
  vm.runInNewContext(ancien, ctx);
  const liste = fusionner(JSON.parse(JSON.stringify(ctx.window.VIDEOS_BONUS || [])), flux);
  const nouveau = ENTETE + "window.VIDEOS_BONUS = [\n" + liste.map(function (v) { return "  " + JSON.stringify(v); }).join(",\n") + "\n];\n";
  if (nouveau === ancien) { console.log("Rien de nouveau."); return; }
  fs.writeFileSync(FICHIER, nouveau, "utf8");
  console.log("Liste mise à jour : " + liste.length + " vidéo(s) bonus.");
}

module.exports = { nettoyer, estNews, lireFlux, fusionner };
if (require.main === module) principal().catch(function (e) { console.error(e.message); process.exit(1); });
