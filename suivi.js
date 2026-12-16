// Widget Grist « Suivi des référencements en apprentissage »
// Tables : Suivi (une ligne par formation demandée), Fiches (formulaire en ligne), Catalogue (export Carif-Oref), Parametres.
// 7 étapes : mail reçu → lien envoyé → fiche reçue → UAI → RNCP → Carif-Oref (auto, export) → catalogue national (manuel).

const JOUR = 86400;
const ACADEMIE = "Bordeaux";

// Problèmes de la formation dans l'export Carif-Oref qui empêchent la publication sur Parcoursup
// Une session « de rentrée » doit démarrer en début d'année scolaire : entre ces deux dates de l'année cible (mois 1 à 12)
const RENTREE_DU = [6, 1], RENTREE_AU = [12, 31];
function fenetreRentree() { const a = rentreeCible(); return [Date.UTC(a, RENTREE_DU[0] - 1, RENTREE_DU[1]), Date.UTC(a, RENTREE_AU[0] - 1, RENTREE_AU[1])]; }
const dateFiche = t => t ? new Date(t * 1000).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "";
function texteFenetre() { const [d, f] = fenetreRentree(), x = t => new Date(t).toLocaleDateString("fr-FR", { timeZone: "UTC" }); return `entre le ${x(d)} et le ${x(f)}`; }
function debutsSessions(c) {
  return String((c && c.Debuts_sessions) || "").split(/[,;\s]+/).map(t => /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t)).filter(Boolean)
    .map(m => ({ txt: m[0], t: Date.UTC(+m[3], +m[2] - 1, +m[1]) }));
}
// true / false selon les dates de début de session (ou l'année de rentrée si l'export n'a pas les dates), null si inconnu
function rentreeOk(c) {
  const d = debutsSessions(c);
  if (d.length) { const [a, b] = fenetreRentree(); return d.some(x => x.t >= a && x.t <= b); }
  const ans = String((c && c.Annee_de_rentree) || "").split(/[,;\s]+/).filter(Boolean);
  return ans.length ? ans.includes(String(rentreeCible())) : null;
}
function texteRentree(c) {
  const d = debutsSessions(c);
  return d.length ? "débuts de session : " + d.map(x => x.txt).join(", ") : "rentrées : " + ((c && c.Annee_de_rentree) || "?");
}
function problemesCarif(c) {
  if (!c) return [];
  const pb = [], cible = rentreeCible();
  if (/archiv/i.test(c.Etat_diplome || "")) pb.push("diplôme archivé (code expiré) : mise à conformité RNCP / code diplôme");
  if (rentreeOk(c) === false) {
    const d = debutsSessions(c);
    pb.push(`pas de session à la rentrée ${cible} (${d.length ? "dernière : " + d[d.length - 1].txt : texteRentree(c)}) → dates à mettre à jour`);
  }
  return pb;
}
const ETAPES = [
  { col: "Mail_recu", nom: "Mail reçu", type: "date" },
  { col: "Lien_envoye", nom: "Lien envoyé", type: "date" },
  { col: "Fiche_recue", nom: "Fiche reçue", type: "date" },
  { col: "UAI", nom: "UAI", type: "verif" },
  { col: "RNCP", nom: "RNCP", type: "verif" },
  { col: null, nom: "Carif-Oref", type: "auto" },
  { col: "Publiee", nom: "Catalogue national", type: "pub" },
];

// ------------------------------------------------------------------ utilitaires

const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const chiffres = v => String(v ?? "").replace(/\.0$/, "").replace(/\D/g, "");
const code = v => String(v ?? "").trim().toUpperCase().replace(/\.0$/, "");
function aujourdhui() { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 1000; }
function dateCourte(sec) {
  if (!sec) return "";
  const d = new Date(sec * 1000);
  return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0");
}
const versInput = sec => sec ? new Date(sec * 1000).toISOString().slice(0, 10) : "";
function depuisInput(v) { if (!v) return null; const [a, m, j] = v.split("-").map(Number); return Date.UTC(a, m - 1, j) / 1000; }
function lignes(table) {
  if (!table || !table.id) return [];
  const cols = Object.keys(table);
  return table.id.map((_, i) => { const r = {}; for (const c of cols) r[c] = table[c][i]; return r; });
}
// SIRET sur 14 chiffres, ou "" s'il est vide (un SIRET vide ne doit jamais relier deux organismes)
const siret14 = v => { const s = chiffres(v); return /[1-9]/.test(s) ? s.padStart(14, "0") : ""; };
function uaiValide(v) {
  const u = code(v);
  return /^\d{7}[A-Z]$/.test(u) && "ABCDEFGHJKLMNPRSTUVWXYZ"[Number(u.slice(0, 7)) % 23] === u[7];
}
function siretValide(v) {
  const s = chiffres(v);
  if (s.length !== 14) return false;
  let t = 0;
  for (let i = 0; i < 14; i++) { let n = Number(s[13 - i]) * (i % 2 ? 2 : 1); t += n > 9 ? n - 9 : n; }
  return t % 10 === 0 || s.startsWith("356000000");
}

// ------------------------------------------------------------------ données

let DEMO = false, ROWS = [], FICHES = [], CATALOGUE = [], PARAM = {};
let INDEX = null;

function indexer() {
  INDEX = { siret: new Map(), uai: new Map() };
  const ajoute = (m, k, c) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(c); };
  for (const c of CATALOGUE) {
    c._sf = siret14(c.Siret_formateur); c._sg = siret14(c.Siret_gestionnaire);
    c._uai = code(c.UAI_validee); c._rncp = chiffres(c.Code_RNCP); c._cfd = code(c.Code_scolarite).padStart(8, "0");
    ajoute(INDEX.siret, c._sf, c); if (c._sg && c._sg !== c._sf) ajoute(INDEX.siret, c._sg, c); ajoute(INDEX.uai, c._uai, c);
    c._torg = jetons(c.Formateur_RS, c.Gestionnaire_RS); c._corg = colle(c.Formateur_RS) + "|" + colle(c.Gestionnaire_RS); c._tform = jetons(c.Libelle_formation, c.Diplome || "");
    c._tlieu = jetons(c.Formateur_RS, c.Ville, c.Adresse_de_formation);
  }
}

// Génération des données : augmente à chaque chargement et à chaque affichage ; les calculs gardés en mémoire
// (fiche de chaque ligne, rattachements, formations déjà ouvertes) ne valent que pour une génération
let GEN = 0;
let FICHES_PAR_CODE = { gen: -1, map: new Map() };
// Fiche d'une ligne : la plus récente reçue avec son code
function ficheDe(r) {
  if (FICHES_PAR_CODE.gen !== GEN) {
    const m = new Map();
    for (const f of FICHES) {
      if (!f.Code) continue;
      const k = code(f.Code), p = m.get(k);
      if (!p || (f.Recu_le || 0) > (p.Recu_le || 0)) m.set(k, f);
    }
    FICHES_PAR_CODE = { gen: GEN, map: m };
  }
  return r && r.Code ? FICHES_PAR_CODE.map.get(code(r.Code)) || null : null;
}

// Retrouve la formation de la fiche dans l'export Carif-Oref : même organisme (SIRET ou UAI) + même RNCP ou code diplôme
function trouverCatalogue(f) {
  if (!f || !CATALOGUE.length) return null;
  if (!INDEX) indexer();
  const siret = siret14(f.Siret);
  const uais = [f.UAI_formateur, f.UAI_lieu, f.UAI_gestionnaire].map(code).filter(Boolean);
  const cands = new Set([...(INDEX.siret.get(siret) || []), ...uais.flatMap(u => INDEX.uai.get(u) || [])]);
  const rncp = chiffres(f.Code_RNCP), cfd = f.Code_diplome ? code(f.Code_diplome).padStart(8, "0") : "";
  let best = null, score = 0;
  for (const c of cands) {
    let s = (cfd && c._cfd === cfd ? 2 : 0) + (rncp && c._rncp === rncp ? 2 : 0);
    if (!s) continue;
    s += (String(c.CP || "").slice(0, 5) === String(f.Code_postal || "").slice(0, 5) ? 1 : 0) + (uais.includes(c._uai) ? 1 : 0);
    if (s > score) { best = c; score = s; }
  }
  return best;
}

// Formations historiques (déjà sur Parcoursup, sans fiche ni codes) : rapprochées une fois pour toutes d'une formation
// de l'export (colonne Suivi.Cle_carif = clé de l'export, ou « ABSENTE »), automatiquement quand c'est sûr, sinon à la main.
// Mots, abréviations, noms collés, « déjà ouverte » : règles communes avec le module Thunderbird, dans regles.js.
// le nom de l'établissement correspond-il à l'organisme, une fois les espaces et la ponctuation retirés ?
const memeNomColle = (nom, c) => { const n = colle(nom); return n.length >= 4 && (c._corg || "").includes(n); };
// Nouvelle demande publiée lors d'une campagne précédente (publiée avant le 1er septembre de la campagne en cours) :
// elle est désormais suivie comme une formation déjà ouverte, revérifiée avec l'export (calculé à l'affichage, rien n'est écrit)
const estBasculee = r => !!(r.Publiee === "Publiée" && r.Publiee_le && r.Publiee_le < debutCampagne());
const estHistorique = r => !!(r.Origine && !r.Mail_recu && !ficheDe(r)) || estBasculee(r);

// Nouvelle demande d'une formation déjà ouverte pour le même établissement (onglet « Formations déjà ouvertes ») :
// même établissement (nom collé, l'un contenant l'autre) et tous les mots utiles de l'intitulé demandé dans l'intitulé ouvert.
// Signalée tant que la fiche n'est pas reçue, sauf si le SAIO a indiqué « ce n'est pas la même » (Suivi.Deja_ouverte = « NON »).
// « Vérifiée » (Suivi.Deja_ouverte = « OUI ») : c'est bien la formation déjà ouverte, suivie dans l'autre onglet ; la demande
// sort des « à faire » (état « doublon », sans étape à suivre).
let HIST = { cle: null, liste: [] };
function formationsOuvertes() {
  if (HIST.cle !== GEN)
    HIST = { cle: GEN, liste: ROWS.filter(estHistorique).map(h => ({ h, etab: colle(h.Etablissement), t: jetons(titreSansSite(h.Formation)) })) };
  return HIST.liste;
}
function dejaOuvertes(etab, formation) {
  const e = colle(etab), q = jetons(titreSansSite(formation));
  if (e.length < 4 || !q.size) return [];
  return formationsOuvertes().filter(x => x.etab.length >= 4 && (x.etab.includes(e) || e.includes(x.etab)) && part(q, x.t) === 1 && part(x.t, q) >= 0.5).map(x => x.h);
}
// Rattachements à l'export : quelles lignes du suivi pointent vers chaque formation de l'export.
// Formation déjà ouverte : rattachement choisi (Cle_carif) ; nouvelle demande : choisi, sinon retrouvé depuis sa fiche.
let LIENS = { cle: null, map: new Map() };
function cleExportDe(r) {
  if (r.Cle_carif) return r.Cle_carif === "ABSENTE" ? "" : r.Cle_carif;
  if (estHistorique(r) && !estBasculee(r)) return "";
  const c = trouverCatalogue(ficheDe(r));
  return c ? c.Cle_ME : "";
}
function rattachements() {
  if (LIENS.cle !== GEN) {
    const map = new Map();
    for (const r of ROWS) { const k = cleExportDe(r); if (k) { if (!map.has(k)) map.set(k, []); map.get(k).push(r); } }
    LIENS = { cle: GEN, map };
  }
  return LIENS.map;
}
const autresRattaches = (cle, id) => cle ? (rattachements().get(cle) || []).filter(x => x.id !== id) : [];
const decrireLigne = x => `« ${x.Formation} » (${x.g_ta_cod ? "n° " + x.g_ta_cod + ", " : ""}${estHistorique(x) ? "déjà ouverte" : "nouvelle demande"})`;
// Désignation courte d'une ligne (« n° 51709 (déjà ouverte) ») pour les mentions ; l'explication complète va en info-bulle
const decrireCourt = x => (x.g_ta_cod ? "n° " + x.g_ta_cod : "« " + x.Formation + " »") + (estHistorique(x) ? " (déjà ouverte)" : " (nouvelle demande)");
// Nouvelles demandes qui portent sur une formation déjà ouverte (même formation de l'export, ou intitulé correspondant),
// sauf celles marquées « ce n'est pas la même »
function demandesSur(h) {
  const k = cleExportDe(h);
  return ROWS.filter(x => !estHistorique(x) && x.Deja_ouverte !== "NON" && x.Publiee !== "Publiée" && !estRefusee(x)
    && ((k && cleExportDe(x) === k) || doublonDe(x).includes(h)));
}
// Message commun quand plusieurs lignes du suivi pointent vers la même formation de l'export : ce que c'est, et quoi faire
function conseilMemeExport(r, autres) {
  const toutes = [r, ...autres], mixte = toutes.some(estHistorique) && toutes.some(x => !estHistorique(x));
  return `Cette formation de l'export est aussi rattachée à ${autres.map(decrireLigne).join(", ")}. ` + (mixte
    ? "Une nouvelle demande et une formation déjà ouverte sur la même formation de l'export : c'est probablement une redemande (« ✓ Vérifiée »), sauf s'il s'agit d'un autre site (« ce n'est pas la même »)."
    : "Deux sites ? Une seule figure dans l'export : gardez-la pour la bonne ligne, et l'autre est « Elle n'est pas dans l'export ». Même formation publiée deux fois sur Parcoursup ? Vous pouvez garder les deux.");
}

// ------------------------------------------------------------------ décision « Non publiable »
// Après expertise, le SAIO peut juger une demande non publiable (Suivi.Decision, Motif_decision, Decision_le) :
// elle sort des « à faire », et une demande ultérieure de la même formation le rappelle.
const MOTIFS_REFUS = ["Titre ou diplôme de niveau 3 (hors Parcoursup)", "Pas en apprentissage (contrat de professionnalisation, formation continue…)",
  "Pas de session à la rentrée visée", "Recrutement hors Parcoursup maintenu", "Organisme non éligible (Qualiopi, UAI…)", "Autre motif"];
// Formation déjà ouverte : ne doit plus être publiée (la vérification de l'export ne suffit pas à le dire)
const MOTIFS_RETRAIT = ["Fermeture ou retrait demandé par l'établissement", "Plus en apprentissage", "Recrutement hors Parcoursup maintenu",
  "Organisme non éligible (Qualiopi, UAI…)", "Autre motif"];
const estRefusee = r => r.Decision === "Non publiable";
const dateCourteLongue = t => t ? new Date(t * 1000).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "";
const motifDecision = r => (r.Motif_decision || "décision du SAIO") + (r.Decision_le ? " (" + dateCourteLongue(r.Decision_le) + ")" : "");
// Demandes du même établissement déjà jugées non publiables, dont l'intitulé correspond (même règle que « déjà ouverte »)
function refuseesAvant(r) {
  if (estRefusee(r) || estHistorique(r)) return [];
  const e = colle(r.Etablissement), q = jetons(titreSansSite(r.Formation));
  if (e.length < 4 || !q.size) return [];
  return ROWS.filter(x => x.id !== r.id && estRefusee(x) && (c => c.length >= 4 && (c.includes(e) || e.includes(c)))(colle(x.Etablissement))
    && (t => part(q, t) === 1 && part(t, q) >= 0.5)(jetons(titreSansSite(x.Formation))));
}
function noteRefusAvant(r) {
  const x = refuseesAvant(r)[0];
  return x ? `<div class="mention-export" title="${esc(x.Formation)}">${ico("alerte")} Jugée non publiable${x.Decision_le ? " en " + new Date(x.Decision_le * 1000).getUTCFullYear() : ""}${x.Motif_decision ? " : " + esc(x.Motif_decision) : ""}</div>` : "";
}
// Fenêtre de décision : motif choisi dans la liste, précision libre
function jugerNonPubliable(id, ancre) {
  const r = ROWS.find(x => x.id === id);
  if (!r) return;
  const pop = nouvellePop("pop-large"), motifs = estHistorique(r) ? MOTIFS_RETRAIT : MOTIFS_REFUS;
  pop.innerHTML = `<b>Non publiable — ${esc(r.Formation || "")}</b>
    <p class="rien">${estHistorique(r) ? "Formation déjà ouverte : elle ne sera plus publiée, même si l'export Carif-Oref est à jour." : "La formation sort des « à faire »."} La décision reste visible et peut être annulée.</p>
    <div>${motifs.map((m, i) => `<label class="case"><input type="radio" name="motif" value="${esc(m)}"${i === 0 ? " checked" : ""}> ${esc(m)}</label>`).join("")}</div>
    <label>Précision <small>(facultatif)</small><input id="refus-precision" placeholder="Ex. titre pro de niveau 3"></label>
    <div class="pop-btns"><button class="btn rouge" id="refus-ok">Enregistrer : non publiable</button><button class="btn gris" id="refus-annul">Annuler</button></div>`;
  placer(pop, ancre || null);
  document.getElementById("refus-annul").addEventListener("click", fermerPop);
  document.getElementById("refus-ok").addEventListener("click", async () => {
    const m = (pop.querySelector("input[name=motif]:checked") || {}).value || "", pr = document.getElementById("refus-precision").value.trim();
    const motif = m === "Autre motif" ? (pr || "Autre motif") : m + (pr ? " : " + pr : "");
    fermerPop();
    await maj(id, { Decision: "Non publiable", Motif_decision: motif, Decision_le: aujourdhui() });
  });
}

const doublonDe = r => r.Deja_ouverte === "NON" || r.Publiee === "Publiée" || estHistorique(r) ? [] : dejaOuvertes(r.Etablissement, r.Formation);

function catalogueLie(r) {
  if (!r.Cle_carif || r.Cle_carif === "ABSENTE") return null;
  return CATALOGUE.find(c => c.Cle_ME === r.Cle_carif) || null;
}

// Formations de l'export qui peuvent correspondre, les plus probables d'abord ; sur = un seul candidat nettement en tête
// ------------------------------------------------------------------ site et type de diplôme
// Site de la formation suivie : champ Lieu, ou précision finale de l'intitulé (« … (AFTRAL Périgueux) »)
const precisionSite = r => String(r.Lieu || "") + " " + ((String(r.Formation || "").match(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i) || [])[1] || "");
// Villes de l'export (nom collé, 4 lettres au moins) : seules elles servent à reconnaître un site, pour ne pas prendre un nom de campus pour une ville
let VILLES = { cat: null, n: 0, set: new Set() };
function villesExport() {
  if (VILLES.cat !== CATALOGUE || VILLES.n !== CATALOGUE.length)
    VILLES = { cat: CATALOGUE, n: CATALOGUE.length, set: new Set(CATALOGUE.map(c => colle(c.Ville)).filter(v => v.length >= 4)) };
  return VILLES.set;
}
// Villes citées par le site de la formation suivie (vide si on ne sait pas)
const villesDuSite = r => { const t = colle(precisionSite(r)); return t ? [...villesExport()].filter(v => t.includes(v)) : []; };
// Même site ? true / false, ou null si le site de la formation suivie n'est pas connu (« Bordeaux » et « Artigues-près-Bordeaux » vont ensemble)
function memeSite(r, c) {
  const vs = villesDuSite(r), v = colle(c.Ville);
  if (!vs.length || !v) return null;
  return vs.some(x => x === v || x.includes(v) || v.includes(x));
}
// Type de diplôme repéré dans un intitulé (null si on ne sait pas)
const TYPES_DIPLOME = [["Ingénieur", /ing[eé]nieur/i], ["BUT", /\bBUT\b|\bDUT\b|bachelor universitaire/i], ["Licence pro", /licence pro|\bLP\b/i],
  ["Master", /\bmaster\b|\bMBA\b|mast[eè]re/i], ["Licence", /\blicence\b/i], ["BTS", /\bBTS\b|brevet de technicien sup/i], ["Titre pro", /titre pro|\bTP\b|titre professionnel/i],
  ["Bachelor", /bachelor/i], ["Bac pro", /bac pro|baccalaur[eé]at professionnel/i], ["CAP", /\bCAP\b|certificat d.aptitude/i],
  ["BP", /\bBP\b|brevet professionnel/i], ["Mention compl.", /mention compl/i], ["CQP", /\bCQP\b/i], ["Diplôme d'État", /dipl[oô]me d.[eé]tat/i], ["Diplôme d'État", /^\s*DE\s+[A-ZÀ-Ü]|(?:^|[\s(-])DE(?:AES|ASS|EJE|ES|JEPS|SJEPS|AVS|AMP|ME|IDE|AP|AS)\b/]];
const typeDiplome = (...txt) => { const t = txt.filter(Boolean).join(" "); const x = TYPES_DIPLOME.find(([, re]) => re.test(t)); return x ? x[0] : null; };
const typeSuivi = r => typeDiplome(r.Formation);
const typeExport = c => typeDiplome(c.Diplome, c.Libelle_formation);
// Même type de diplôme ? true / false, ou null si l'un des deux n'est pas reconnu
const memeType = (r, c) => { const a = typeSuivi(r), b = typeExport(c); return a && b ? a === b : null; };
// Une proposition est écartée (fin de liste, jamais « le plus probable ») quand le site ou le type de diplôme diffère
const compatible = (r, c) => memeSite(r, c) !== false && memeType(r, c) !== false;
// Raisons de revoir un rapprochement enregistré : autre site, autre diplôme, même formation de l'export qu'une autre formation déjà ouverte
function raisonsRevoir(r, c) {
  if (!c) return [];
  const out = [];
  if (memeSite(r, c) === false) out.push(`site différent : ${villesDuSite(r).map(v => (CATALOGUE.find(x => colle(x.Ville) === v) || {}).Ville || v).join(", ")} ≠ ${c.Ville}`);
  if (memeType(r, c) === false) out.push(`diplôme différent : ${typeSuivi(r)} ≠ ${typeExport(c)}`);
  const autres = autresRattaches(c.Cle_ME, r.id).filter(estHistorique);
  if (autres.length) out.push(`même formation de l'export que ${autres.map(x => x.g_ta_cod ? "le n° " + x.g_ta_cod : "« " + x.Formation + " »").join(", ")}`);
  return out;
}

// Pourquoi une proposition est écartée (vide si compatible)
const ecart = (r, c) => [memeSite(r, c) === false ? "autre site" : "", memeType(r, c) === false ? "autre diplôme" : ""].filter(Boolean).join(" · ");
// Proposition dans une liste déroulante : la ville d'abord, pour distinguer les sites d'un même organisme
const texteOption = (c, prob) => `${prob ? "★ " : ""}${String(c.Ville || "?").toUpperCase()} · ${c.Libelle_formation} · ${c.UAI_validee || ""}`;
// Options regroupées : même site, autres propositions, écartées (autre site / autre diplôme)
function optionsGroupees(r, cs, prob, choisi) {
  const opt = c => `<option value="${esc(c.Cle_ME)}"${c === choisi ? " selected" : ""}>${esc(texteOption(c, c === prob))}${ecart(r, c) ? " — " + esc(ecart(r, c)) : ""}</option>`;
  const groupes = [["Même site", cs.filter(c => compatible(r, c) && memeSite(r, c) === true)],
    [villesDuSite(r).length ? "Autres propositions" : "Propositions", cs.filter(c => compatible(r, c) && memeSite(r, c) !== true)],
    ["Écartées : autre site ou autre diplôme", cs.filter(c => !compatible(r, c))]].filter(([, l]) => l.length);
  return groupes.map(([lib, l]) => `<optgroup label="${esc(lib)}">${l.map(opt).join("")}</optgroup>`).join("");
}

function candidatsHistorique(r) {
  if (!INDEX) indexer();
  const etab = jetons(r.Etablissement);
  const intitule = String(r.Formation || "").replace(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i, "");
  const precision = jetons(r.Lieu || "", (String(r.Formation || "").match(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i) || [])[1] || "");
  const form = jetons(intitule);
  const liste = [];
  // si l'organisme existe sous son nom collé (« NOSCHOOL »), on s'en tient à lui (sinon « school » attraperait toutes les écoles)
  const colleTrouve = CATALOGUE.some(c => memeNomColle(r.Etablissement, c));
  for (const c of CATALOGUE) {
    const sf = part(form, c._tform);
    if (sf < 0.5) continue;
    // organisme au nom proche (« THETA FORMATION CONTINUE » pour « ECOLE THETA ») : seulement si tout l'intitulé y est,
    // proposé en dessous et jamais rapproché automatiquement
    const proche = colleTrouve && !memeNomColle(r.Etablissement, c) && sf >= 0.99 && part(etab, c._torg) >= 0.5;
    const se = proche ? 0.5 : colleTrouve ? (memeNomColle(r.Etablissement, c) ? 1 : 0) : part(etab, c._torg);
    if (se < 0.5) continue;
    const sl = precision.size ? part(precision, c._tlieu) : 0;
    liste.push({ c, score: se + sf + sl + (c.Statut_catalogue === "Publiée" ? 0.1 : 0), sf, proche });
  }
  liste.sort((a, b) => b.score - a.score);
  // rapprochement automatique : seulement parmi les propositions du même site et du même type de diplôme, du même organisme
  const ok = liste.filter(x => compatible(r, x.c) && !x.proche);
  const sur = ok.length > 0 && ok[0].sf >= 0.6 && (ok.length === 1 || ok[1].score < ok[0].score - 0.25);
  if (sur && ok[0] !== liste[0]) liste.splice(liste.indexOf(ok[0]), 1), liste.unshift(ok[0]);
  return { liste, sur };
}

// Rapproche automatiquement les cas sûrs (une seule fois par chargement)
let RAPPRO_FAIT = false, LIENS_FAITS = false, REPRISE_FAITE = false;
async function rapprocherAuto() {
  if (RAPPRO_FAIT || !CATALOGUE.length) return false;
  RAPPRO_FAIT = true;
  const ids = [], cles = [];
  // une formation de l'export déjà rattachée à une autre ligne, ou sûre pour deux lignes, est laissée au choix du SAIO
  const proposees = new Map();
  for (const r of ROWS) {
    if ((r.Cle_carif && r.Cle_carif !== "ABSENTE") || !estHistorique(r) || cleExportDe(r)) continue;
    const { liste, sur } = candidatsHistorique(r);
    if (sur) { const k = liste[0].c.Cle_ME; proposees.set(k, [...(proposees.get(k) || []), r.id]); }
  }
  for (const [k, lignes_] of proposees) {
    if (lignes_.length > 1 || autresRattaches(k, lignes_[0]).length) continue;
    ids.push(lignes_[0]); cles.push(k);
  }
  if (!ids.length) return false;
  if (DEMO) { ids.forEach((id, i) => { ROWS.find(x => x.id === id).Cle_carif = cles[i]; }); return true; }
  await actions([["BulkUpdateRecord", "Suivi", ids, { Cle_carif: cles }]]);
  return true;
}

// ------------------------------------------------------------------ logique de suivi

function verifAuto(fiche, cat) {
  const vide = { uai: { s: "todo" }, rncp: { s: "todo" } };
  if (!fiche || !cat) return vide;
  if (!INDEX) indexer();
  const uais = [fiche.UAI_formateur, fiche.UAI_lieu, fiche.UAI_gestionnaire].map(code).filter(Boolean);
  const out = { ...vide };
  if (cat._uai) {
    const ok = uais.includes(cat._uai);
    out.uai = { s: ok ? "done" : "ko", t: "auto" };
    if (!ok) out.uaiAttendu = cat.UAI_validee;
  }
  const rf = chiffres(fiche.Code_RNCP);
  if (cat._rncp && rf) {
    const ok = rf === cat._rncp;
    out.rncp = { s: ok ? "done" : "ko", t: "auto" };
    if (!ok) out.rncpAttendu = "RNCP" + cat._rncp;
  }
  return out;
}

function analyser(r, maintenant) {
  const fiche = ficheDe(r);
  const cat = r.Cle_carif && r.Cle_carif !== "ABSENTE" ? catalogueLie(r) : trouverCatalogue(fiche);
  const ficheDate = (fiche && fiche.Recu_le) || r.Fiche_recue;
  const etat = (s, t) => ({ s, t });
  const verif = v => v === "Conforme" ? etat("done") : v === "À corriger" ? etat("ko") : etat("todo");
  // UAI et RNCP vérifiés automatiquement avec l'export quand la formation y est retrouvée (le choix manuel reste prioritaire)
  const auto = verifAuto(fiche, cat);
  // l'établissement indique dans la fiche que la formation n'est pas (encore) déclarée au Carif-Oref
  const nonDeclaree = !!(fiche && /^non/i.test(String(fiche.Referencee_Carif_Oref || "")));
  const e = [
    r.Mail_recu ? etat("done", dateCourte(r.Mail_recu)) : etat("todo"),
    r.Lien_envoye ? etat("done", dateCourte(r.Lien_envoye)) : etat(ficheDate ? "done" : "todo"),
    ficheDate ? etat("done", dateCourte(ficheDate)) : etat("todo"),
    r.UAI ? verif(r.UAI) : auto.uai, r.RNCP ? verif(r.RNCP) : auto.rncp,
    cat ? (problemesCarif(cat).length ? etat("ko") : etat("done"))
      : ((r.Cle_carif === "ABSENTE" || nonDeclaree) && CATALOGUE.length ? etat("ko") : etat("todo")),
    r.Publiee === "Publiée" ? etat("done", dateCourte(r.Publiee_le)) : etat("todo"),
  ];
  const base = { e, fiche, cat };
  // déjà ouverte sur Parcoursup : le circuit complet a été fait ; à chaque campagne on revérifie seulement l'export Carif-Oref
  if (estHistorique(r)) {
    const lie = catalogueLie(r) || (estBasculee(r) && r.Cle_carif !== "ABSENTE" ? cat : null), cible = rentreeCible();
    const pb = lie ? problemesCarif(lie) : [];
    const e6 = !CATALOGUE.length ? etat("todo") : r.Cle_carif === "ABSENTE" || pb.length ? etat("ko") : lie ? etat("done") : etat("todo");
    const h = { ...base, cat: lie, historique: true, e: ETAPES.map((x, i) => i === 5 ? e6 : etat("done")) };
    const pub = r.Publiee_le ? new Date(r.Publiee_le * 1000).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "";
    const num = `Ouverte en ${anneeOuverture(r)} sur Parcoursup${pub ? " (publiée le " + pub + ")" : ""}${r.g_ta_cod ? " · n° " + r.g_ta_cod : ""}`;
    // décision du SAIO : la formation ne doit plus être publiée (fermeture, retrait demandé…)
    if (estRefusee(r)) return { ...h, refus: true, cat_: "refus", next: { cls: "wait", titre: "Non publiable", txt: motifDecision(r) } };
    if (!CATALOGUE.length) return { ...h, cat_: "attente", next: { cls: "warn", titre: "Revérification " + cible, txt: "Importer l'export Carif-Oref pour vérifier" } };
    if (r.Cle_carif === "ABSENTE") return { ...h, cat_: "nonpub", next: { cls: "wait", titre: "Bloquée pour " + cible,
      txt: "Absente de l'export Carif-Oref : à déclarer dans Rafael (Cap Métiers)" } };
    if (!lie) return { ...h, rappro: true, cat_: "saio", next: { cls: "warn", titre: "À retrouver", txt: "Retrouver la formation dans l'export Carif-Oref" } };
    if (pb.length) return { ...h, cat_: "nonpub", next: { cls: "wait", titre: "Bloquée pour " + cible, txt: "À mettre à jour dans Rafael (Cap Métiers) : " + pb.join(" · ").replace(/ → dates à mettre à jour/g, "") } };
    return { ...h, cat_: "parcoursup", next: { cls: "ok", titre: "Publiable", txt: `${num} · publiable pour la rentrée ${cible} : publication automatique` } };
  }
  if (r.Publiee === "Publiée") return { ...base, cat_: "publie", next: { cls: "ok", titre: "Terminé", txt: "Publiée au catalogue national" } };
  const ATT = "En attente de l'établissement";
  const jours = d => d ? Math.max(0, Math.floor((maintenant - d) / JOUR)) : null;
  const ficheJ = ficheDate ? jours(ficheDate > 1e11 ? Math.floor(ficheDate / 1000) : ficheDate) : null;
  // décision du SAIO (non publiable, déjà ouverte vérifiée) : prime sur les corrections demandées à l'établissement
  // formations déjà ouvertes rattachées à la même formation de l'export que cette demande
  const memeExport = cat && r.Publiee !== "Publiée" ? autresRattaches(cat.Cle_ME, r.id).filter(estHistorique) : [];
  if (estRefusee(r)) return { ...base, refus: true, cat_: "refus", next: { cls: "wait", titre: "Non publiable", txt: motifDecision(r) } };
  if (r.Deja_ouverte === "OUI") {
    const parTitre = doublonDe(r), doublon = parTitre.length ? parTitre : memeExport, h = doublon[0];
    return { ...base, doublon, verifie: true, cat_: "doublon", next: { cls: "wait", titre: "Déjà ouverte, vérifiée",
      txt: "Suivie dans « Formations déjà ouvertes »" + (h && h.g_ta_cod ? " (n° " + h.g_ta_cod + ")" : "") } };
  }
  if (e[3].s === "ko" || e[4].s === "ko") {
    const parts = [e[3].s === "ko" ? "UAI à corriger" + (!r.UAI && auto.uaiAttendu ? " (attendu : " + auto.uaiAttendu + ")" : "") : "",
      e[4].s === "ko" ? "RNCP à corriger" + (!r.RNCP && auto.rncpAttendu ? " (attendu : " + auto.rncpAttendu + ")" : "") : ""].filter(Boolean);
    const court = [e[3].s === "ko" ? "UAI" : "", e[4].s === "ko" ? "RNCP" : ""].filter(Boolean).join(" et ") + " à corriger";
    return { ...base, cat_: "attente", depuis: ficheJ, motif: court, next: { cls: "wait", titre: ATT, txt: parts.join(" · ") } };
  }
  // une demande dont la formation de l'export est déjà rattachée à une formation déjà ouverte : preuve plus sûre qu'un intitulé
  if (memeExport.length && r.Deja_ouverte !== "NON") return { ...base, doublon: memeExport, doublonExport: true, cat_: "saio",
    next: { cls: "warn", titre: "À faire au SAIO", txt: "Vérifier : déjà ouverte en " + anneeOuverture(memeExport[0]) } };
  if (!ficheDate) {
    const doublon = doublonDe(r);
    if (doublon.length) return { ...base, doublon, cat_: "saio", next: { cls: "warn", titre: "À faire au SAIO", txt: "Vérifier : déjà ouverte en " + anneeOuverture(doublon[0]) } };
  }
  if (!r.Lien_envoye && !ficheDate) return { ...base, cat_: "saio", next: { cls: "warn", titre: "À faire au SAIO", txt: "Envoyer le lien de la fiche" } };
  if (!ficheDate) {
    const j = jours(r.Lien_envoye);
    return { ...base, cat_: "attente", depuis: j, motif: "fiche à remplir", next: { cls: "wait", titre: ATT, txt: `Fiche à remplir (lien envoyé il y a ${j} j)` } };
  }
  if (e[3].s === "todo") return { ...base, cat_: "saio", next: { cls: "warn", titre: "À faire au SAIO", txt: "Vérifier l'UAI (voir la fiche)" } };
  if (e[4].s === "todo") return { ...base, cat_: "saio", next: { cls: "warn", titre: "À faire au SAIO", txt: "Vérifier le RNCP (voir la fiche)" } };
  // fiche non retrouvée automatiquement dans l'export : on la cherche à la main avant de conclure qu'elle est absente
  if (!cat && CATALOGUE.length && nonDeclaree) return { ...base, cat_: "attente", depuis: ficheJ, motif: "à déclarer au Carif-Oref",
    next: { cls: "wait", titre: ATT, txt: "Formation à déclarer au Carif-Oref (non référencée selon la fiche)" } };
  if (!cat && CATALOGUE.length && r.Cle_carif !== "ABSENTE") return { ...base, rappro: true, cat_: "saio",
    next: { cls: "warn", titre: "À faire au SAIO", txt: "Retrouver la formation dans l'export Carif-Oref" } };
  if (e[5].s === "ko") return { ...base, cat_: "attente", depuis: ficheJ, motif: "Carif-Oref à mettre à jour", next: { cls: "wait", titre: ATT,
    txt: "Carif-Oref : " + (cat ? problemesCarif(cat).join(" · ").replace(/ → dates à mettre à jour/g, "") : "formation absente de l'export, à déclarer") } };
  if (e[5].s === "todo") return { ...base, cat_: "saio", next: { cls: "warn", titre: "À faire au SAIO", txt: "Importer l'export Carif-Oref pour vérifier" } };
  return { ...base, publiable: true, cat_: "saio", next: { cls: "warn", titre: "À faire au SAIO", txt: "Publier au catalogue national" } };
}

// Ordre des formations dans un établissement : alphabétique et stable. Une formation ne change pas de place quand son état
// change (UAI passé « à corriger », fiche reçue…) ; ce qui reste à faire se voit aux pastilles et dans les panneaux.
const ordreFormations = (a, b) => String(a.r.Formation || "").localeCompare(String(b.r.Formation || ""), "fr", { numeric: true, sensitivity: "base" }) || a.r.id - b.r.id;

function construire(rows, maintenant = aujourdhui()) {
  const groupes = new Map();
  for (const r of rows) {
    const nom = (r.Etablissement || "").trim() || "Sans établissement", k = norm(nom);
    if (!groupes.has(k)) groupes.set(k, { cle: k, nom, formations: [] });
    groupes.get(k).formations.push({ r, ...analyser(r, maintenant) });
  }
  const gs = [...groupes.values()];
  for (const g of gs) g.formations.sort((a, b) => ordreFormations(a, b));
  const actif = g => g.formations.some(f => f.cat_ !== "parcoursup");
  gs.sort((a, b) => (actif(b) - actif(a)) || a.nom.localeCompare(b.nom));
  return gs;
}

// ------------------------------------------------------------------ écriture dans Grist

let DERNIERE_ECRITURE = 0;
async function actions(acts) {
  if (DEMO) return;
  const rep = await grist.docApi.applyUserActions(acts);
  DERNIERE_ECRITURE = Date.now();
  return rep;
}
async function maj(id, champs) {
  if (DEMO) { Object.assign(ROWS.find(x => x.id === id), champs); rendre(); return; }
  await actions([["UpdateRecord", "Suivi", id, champs]]);
  await charger();
}
async function ajouter(liste) {
  if (DEMO) { for (const c of liste) ROWS.push({ id: Math.max(0, ...ROWS.map(r => r.id)) + 1, ...c }); ROWS.forEach(r => r.Code = r.Code || "F-" + String(r.id).padStart(4, "0")); rendre(); return; }
  const cols = {};
  for (const k of new Set(liste.flatMap(Object.keys))) cols[k] = liste.map(x => x[k] ?? null);
  await actions([["BulkAddRecord", "Suivi", liste.map(() => null), cols]]);
  await charger();
}

// ------------------------------------------------------------------ affichage principal

let filtre = "tous", recherche = "";
// Dernier calcul de l'affichage (par ligne du suivi, et groupes d'établissements), repris par le contrôle d'affichage et le PDF
let ANALYSES = new Map(), GROUPES = [];
// « voir » d'une demande vers la formation déjà ouverte (ou l'inverse) : on garde de quoi revenir (onglet, filtre, recherche)
let RETOUR = null;
const NOMS_ONGLETS = { demandes: "Nouvelles demandes", ouvertes: "Formations déjà ouvertes", controle: "Contrôle d'affichage" };
function poserRecherche(v) { recherche = v; const q = document.getElementById("q"); if (q) q.value = v; }
function allerVers(o, q) {
  RETOUR = { onglet, filtre, recherche };
  onglet = o; filtre = "tous"; poserRecherche(q);
  rendre();
}
function revenir() {
  if (!RETOUR) return;
  ({ onglet, filtre } = RETOUR); poserRecherche(RETOUR.recherche); RETOUR = null;
  rendre();
}
// Tuile de chiffre clé, cliquable pour filtrer la liste (un second clic retire le filtre)
function tuile(f, cls, nb, lib) {
  return `<button class="kpi ${cls}${filtre === f ? " actif" : ""}" data-f="${f}" title="${filtre === f ? "Retirer le filtre" : "Afficher seulement : " + esc(lib)}"><b>${nb}</b><span>${esc(lib)}</span></button>`;
}
let onglet = "demandes";
try { const o = localStorage.getItem("suivi-onglet"); onglet = ["ouvertes", "controle"].includes(o) ? o : "demandes"; } catch (e) { /* stockage indisponible */ }
// Code couleur commun : vert à contour = publiable (reste à publier, ou publication automatique), vert plein = publiée
// Lexique commun (écran, PDF, manuel) : À faire au SAIO · En attente · Publiable · Publiée · Non publiable (décision du SAIO)
// · Bloquée · Rafael (déjà ouverte, à mettre à jour dans Rafael) · À retrouver (dans l'export) ; le bouton est toujours « Retrouver »
const PASTILLE = { saio: ["warn", "À faire au SAIO"], attente: ["wait", "En attente"], publie: ["ok", "Publiée"], parcoursup: ["okc", "Publiable"],
  nonpub: ["wait", "Bloquée · Rafael"], refus: ["wait", "Non publiable"], doublon: ["wait", "Déjà ouverte"] };
const AIDE_AUTO = `Sera publiée automatiquement sur Parcoursup si les informations sont à jour dans Rafael (Cap Métiers) pour la rentrée ${rentreeCible()}.`;
const CHIPS = {
  demandes: [["tous", "Tous"], ["saio", "À faire au SAIO"], ["attente", "En attente"], ["publiable", "Publiables"], ["publie", "Publiées"], ["refus", "Non publiables"]],
  ouvertes: [["tous", "Tous"], ["parcoursup", "Publiables"], ["nonpub", "Bloquées · Rafael"], ["saio", "À retrouver"], ["refus", "Non publiables"], ["revoir", "Rapprochements à revoir"]],
  controle: [["afaire", "À contrôler"], ["ko", "Non conformes"], ["surv", "À surveiller"], ["ok", "Conformes"], ["tous", "Tous"]],
};
// Légende discrète sous les filtres : ce que veut dire chaque couleur dans l'onglet affiché
const LEG = (cls, lib, sens) => `<span><span class="pill ${cls}">${lib}</span> ${sens}</span>`;
const LEGPT = (cls, sens) => `<span><i class="lg-pt ${cls}"></i>${sens}</span>`;
const LEGENDES = {
  demandes: LEG("warn", "À faire au SAIO", "action du SAIO") + LEG("wait", "En attente", "l'établissement doit agir") + LEG("okc", "Publiable", "prête à publier")
    + LEG("ok", "Publiée", "au catalogue national") + `<span class="lg-sep">Étapes :</span>` + LEGPT("done", "faite") + LEGPT("cur", "en cours") + LEGPT("ko", "à corriger") + LEGPT("", "à venir"),
  ouvertes: LEG("okc", "Publiable", "publiée automatiquement si Rafael est à jour") + LEG("wait", "Bloquée · Rafael", "à mettre à jour dans Rafael")
    + LEG("warn", "À retrouver", "à rapprocher de l'export") + LEG("wait", "Non publiable", "décision du SAIO"),
  controle: LEGPT("c-afaire", "à contrôler") + LEGPT("c-encours", "demande en cours") + LEGPT("done", "conforme") + LEGPT("cur", "à surveiller ou à compléter") + LEGPT("ko", "non conforme"),
};
// Établissements dépliés à la main ; tous sont repliés par défaut (une recherche les déplie)
const ouverts = new Set();
const estOuvert = (g, q) => !!q || ouverts.has(g.cle);
// recherche : établissement, formation, site, n° Parcoursup, code de suivi, contact (même règle à l'écran, dans le contrôle et dans le PDF)
const correspondRecherche = (etab, r, q) => [etab, r.Formation, r.Lieu, r.g_ta_cod, r.Code, r.Contact_nom, r.Contact_email].some(v => norm(v).includes(q));
// « 3 formations », ou « 2 formations sur 10 » quand le filtre ou la recherche en masquent
const nbFormations = (n, tot) => `${n} formation${n > 1 ? "s" : ""}${n < tot ? ` <span class="sur">sur ${tot}</span>` : ""}`;

function rendre() {
  const zone = document.getElementById("liste");
  if (!zone) return;
  GEN++;
  const maintenant = aujourdhui();
  const tousGroupes = construire(ROWS, maintenant);
  const toutes = tousGroupes.flatMap(g => g.formations);
  ANALYSES = new Map(toutes.map(f => [f.r.id, f])); GROUPES = tousGroupes;
  const dansOnglet = f => !!f.historique === (onglet === "ouvertes");
  // ordre des établissements : à faire d'abord, puis en attente, puis le reste (ordre alphabétique dans chaque niveau)
  const rang = g => onglet === "ouvertes"
    ? (g.formations.some(f => f.cat_ === "saio" || raisonsRevoir(f.r, f.cat).length) ? 0 : g.formations.some(f => f.cat_ === "nonpub") ? 1 : 2)
    : (g.formations.some(f => f.cat_ === "saio") ? 0 : g.formations.some(f => f.cat_ === "attente" || f.publiable) ? 1 : 2);
  const groupes = tousGroupes.map(g => ({ ...g, formations: g.formations.filter(dansOnglet) })).filter(g => g.formations.length)
    .sort((a, b) => onglet === "controle" ? 0 : rang(a) - rang(b) || a.nom.localeCompare(b.nom, "fr", { sensitivity: "base" }));
  const n = c => toutes.filter(f => dansOnglet(f) && f.cat_ === c).length;

  // sous-titre : état de l'export
  const st = document.getElementById("sous-titre");
  if (st) {
    const cleDate = d => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d || ""); return m ? m[3] + m[2] + m[1] : ""; };
    const dates = CATALOGUE.map(c => c.Date_MAJ).filter(d => cleDate(d)).sort((x, y) => cleDate(x).localeCompare(cleDate(y)));
    const der = dates.length ? dates[dates.length - 1] : "";
    const age = der ? Math.floor((aujourdhui() - Date.UTC(+der.slice(6), +der.slice(3, 5) - 1, +der.slice(0, 2)) / 1000) / JOUR) : null;
    st.innerHTML = CATALOGUE.length
      ? `Export Carif-Oref : ${CATALOGUE.length.toLocaleString("fr-FR")} formations${der ? ` · données du ${der} · <span class="${age > 7 ? "vieux" : ""}">${age === 0 ? "aujourd'hui" : age === 1 ? "il y a 1 jour" : "il y a " + age + " jours"}</span>` : ""}`
      : "Aucun export Carif-Oref importé";
  }
  const kpis = document.getElementById("kpis");
  const attentes = enAttente(groupes);
  if (kpis) {
    kpis.innerHTML = onglet === "controle" ? kpisControle() : onglet === "ouvertes"
      ? tuile("parcoursup", "okc", n("parcoursup"), "publiables") + tuile("nonpub", "", n("nonpub"), "bloquées · Rafael") + tuile("saio", "warn", n("saio"), "à retrouver")
        + (n("refus") ? tuile("refus", "", n("refus"), "non publiables") : "")
      : tuile("saio", "warn", n("saio"), "à faire au SAIO") + tuile("attente", "", n("attente"), "en attente")
        + tuile("publiable", "okc", toutes.filter(f => !f.historique && f.publiable).length, "publiables") + tuile("publie", "ok", n("publie"), "publiées")
        + (toutes.filter(f => !f.historique && f.cat_ === "refus").length ? tuile("refus", "", toutes.filter(f => !f.historique && f.cat_ === "refus").length, "non publiables") : "");
    kpis.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { filtre = filtre === b.dataset.f ? "tous" : b.dataset.f; rendre(); }));
  }
  const nouv = document.getElementById("nouveau");
  const ban = document.getElementById("bandeaux");
  if (ban) ban.innerHTML = (DEMO ? `<div class="demo">Mode démonstration : données fictives (le widget n'est pas ouvert dans Grist).</div>` : "") +
    (!DEMO && !PARAM.URL_formulaire ? `<div class="banner">Le formulaire de fiche n'est pas encore publié : page « Formulaire fiche » → Publier, puis collez son adresse dans la page « Paramètres ». Les liens à envoyer se créeront alors tout seuls.</div>` : "");

  panneaux(groupes, attentes);

  const cible = rentreeCible();
  const nDem = toutes.filter(f => !f.historique).length, nOuv = toutes.filter(f => f.historique).length;
  const aSaio = h => toutes.filter(f => !!f.historique === h && f.cat_ === "saio").length;
  const badges = h => h
    ? (aSaio(h) ? `<em class="b-warn">${aSaio(h)} à retrouver</em>` : "")
    : (aSaio(h) ? `<em class="b-warn">${aSaio(h)} à faire au SAIO</em>` : "");
  const ong = document.getElementById("onglets");
  if (ong) {
    ong.innerHTML = `<button class="onglet${onglet === "demandes" ? " on" : ""}" data-onglet="demandes">Nouvelles demandes <span>${nDem}</span>${badges(false)}</button>
      <button class="onglet${onglet === "ouvertes" ? " on" : ""}" data-onglet="ouvertes" title="Formations ouvertes sur Parcoursup lors des campagnes précédentes, revérifiées pour la rentrée ${cible}">Formations déjà ouvertes <span>${nOuv}</span>${badges(true)}</button>
      <button class="onglet${onglet === "controle" ? " on" : ""}" data-onglet="controle">Contrôle d'affichage${(() => { const n = aControler(); return n ? `<em class="b-warn">${n} à contrôler</em>` : ""; })()}</button>`;
    ong.querySelectorAll("[data-onglet]").forEach(b => b.addEventListener("click", () => {
      onglet = b.dataset.onglet; filtre = "tous"; RETOUR = null;
      try { localStorage.setItem("suivi-onglet", onglet); } catch (e) { /* stockage indisponible */ }
      rendre();
    }));
  }
  const chips = document.getElementById("chips");
  // filtres utiles selon l'onglet ; l'onglet « Contrôle d'affichage » n'en a pas (les chiffres clés suffisent)
  if (chips) {
    if (onglet === "controle") {
      chips.innerHTML = filtre !== "tous"
        ? `<span class="filtre-actif">Filtre : ${esc((CHIPS.controle.find(([k]) => k === filtre) || [, filtre])[1])} <button class="btn-lien" id="sans-filtre">✕ tout afficher</button></span>` : "";
      const sf = document.getElementById("sans-filtre"); if (sf) sf.addEventListener("click", () => { filtre = "tous"; rendre(); });
    } else {
      chips.innerHTML = (RETOUR ? `<button class="btn petit gris retour" id="revenir" title="Revenir à l'onglet, au filtre et à la recherche d'avant">← revenir à ${esc(NOMS_ONGLETS[RETOUR.onglet])}</button>` : "")
        + CHIPS[onglet].map(([k, l]) => `<button class="chip${filtre === k ? " on" : ""}" data-f="${k}">${l}</button>`).join("");
      chips.querySelectorAll(".chip").forEach(c => c.addEventListener("click", () => { filtre = c.dataset.f; rendre(); }));
      const rv = document.getElementById("revenir"); if (rv) rv.addEventListener("click", revenir);
    }
  }
  const leg = document.getElementById("legende");
  if (leg) leg.innerHTML = LEGENDES[onglet] || "";
  const q = norm(recherche);
  const tagF = g => tagFermetures(tousGroupes.find(t => t.cle === g.cle) || g);
  const garde = (g, f) => (filtre === "tous" || f.cat_ === filtre || (filtre === "publiable" && f.publiable) || (filtre === "revoir" && f.historique && raisonsRevoir(f.r, f.cat).length > 0)) && (!q || correspondRecherche(g.nom, f.r, q));
  let html;
  if (onglet === "controle") {
    html = htmlControle(q, filtre);
  } else if (onglet === "ouvertes") {
    html = groupes.map(g => {
      const fs = g.formations.filter(f => garde(g, f))
        .sort((a, b) => ordreFormations(a, b));
      if (!fs.length) return "";
      // pastilles et nombre : seulement les formations affichées (filtre et recherche), « sur N » quand une partie est masquée
      const tot = g.formations.length, c = k => fs.filter(f => f.cat_ === k).length, pl = k => k > 1 ? "s" : "";
      const ok = c("parcoursup"), np = c("nonpub"), ar = c("saio"), ref = c("refus"), rv = fs.filter(f => raisonsRevoir(f.r, f.cat).length).length;
      const tags = [rv ? `<span class="tag revoir" title="Rapprochements automatiques à vérifier">${rv} rapprochement${pl(rv)} à revoir</span>` : "", ar ? `<span class="tag warn">${ar} à retrouver</span>` : "", np ? `<span class="tag wait">${np} bloquée${pl(np)} · Rafael</span>` : "",
        ref ? `<span class="tag wait">${ref} non publiable${pl(ref)}</span>` : "",
        ok ? `<span class="tag ok">${ok} publiable${pl(ok)}</span>` : ""].join("");
      const ouvert = estOuvert(g, q, ar);
      return `<section class="etab${ouvert ? " open" : ""}" data-cle="${esc(g.cle)}">
        <div class="etab-head ligne"><span class="chev">▶</span>
          <div class="etab-name"><b>${esc(g.nom)}</b><span class="meta">${nbFormations(fs.length, tot)}</span></div>
          <div class="tags">${(n => n >= 2 ? `<button class="btn petit gris" data-rappro-etab="${esc(g.cle)}" title="Rapprocher en un seul écran les formations à retrouver">Rapprocher les ${n} formations</button>` : "")(aRetrouver(tousGroupes.find(t => t.cle === g.cle) || g).length)}${tagF(g)}${tags}</div><button class="menu-etab" data-menu-etab="${esc(g.nom)}" title="Renommer, contact…">⋯</button></div>
        <div class="forms"><table class="liste-ouvertes">
          <tr><th>Formation</th><th>Retrouvée dans l'export</th><th>Diplôme</th><th>Session rentrée ${cible}</th><th>Statut</th></tr>
          ${fs.map(f => ligneOuverte(g, f)).join("")}</table></div>
      </section>`;
    }).join("");
  } else {
    html = groupes.map(g => {
      const toutesG = g.formations.filter(f => !f.historique);
      const fs = toutesG.filter(f => garde(g, f));
      if (!fs.length) return "";
      // pastilles et nombre : seulement les formations affichées (filtre et recherche), « sur N » quand une partie est masquée
      const tot = toutesG.length, c = k => fs.filter(f => f.cat_ === k).length;
      const sai = c("saio"), att = c("attente"), fin = c("publie"), dbl = c("doublon"), ref = c("refus"), pub = fs.filter(f => f.publiable).length;
      const pl = k => k > 1 ? "s" : "";
      const tags = [sai ? `<span class="tag warn">${sai} à faire au SAIO</span>` : "",
        att ? `<span class="tag wait">${att} en attente</span>` : "", pub ? `<span class="tag okc">${pub} publiable${pl(pub)}</span>` : "", fin ? `<span class="tag ok">${fin} publiée${pl(fin)}</span>` : "",
        dbl ? `<span class="tag wait">${dbl} déjà ouverte${pl(dbl)}</span>` : "", ref ? `<span class="tag wait">${ref} non publiable${pl(ref)}</span>` : ""].join("");
      const ouvert = estOuvert(g, q, sai);
      const aEnvoyer = toutesG.filter(f => !f.r.Lien_envoye && !f.fiche && f.cat_ !== "publie" && !f.doublon && !f.refus).length;
      const aRenvoyer = toutesG.filter(f => !f.fiche && f.cat_ !== "publie" && !f.doublon && !f.refus).length;
      return `<section class="etab${ouvert ? " open" : ""}" data-cle="${esc(g.cle)}">
        <div class="etab-head ligne"><span class="chev">▶</span>
          <div class="etab-name"><b>${esc(g.nom)}</b><span class="meta">${nbFormations(fs.length, tot)}</span><span class="contact">${contactHtml(contactDe(g.nom), "")}</span></div>
          <div class="tags">${tagF(g)}${tags}</div><button class="menu-etab" data-menu-etab="${esc(g.nom)}" data-demandes="1" title="Renommer, contact, ajouter une formation…">⋯</button></div>
        <div class="forms"><table class="liste-demandes suivi-etapes">
          <tr><th>Formation</th><th class="etapes" title="${esc(ETAPES.map((et, i) => (i + 1) + ". " + et.nom).join(" · "))}">Étapes</th><th>Prochaine action</th></tr>
          ${fs.map(ligneFormation).join("")}</table>
          <div class="ajout-ligne">${aEnvoyer ? `<button class="btn petit" data-mail="${esc(g.nom)}">${ico("mail")} Envoyer ${aEnvoyer > 1 ? "les " + aEnvoyer + " fiches" : "la fiche"} par mail</button> &nbsp; `
            : aRenvoyer ? `<button class="btn petit gris" data-mail="${esc(g.nom)}">${ico("mail")} Renvoyer ${aRenvoyer > 1 ? "les fiches" : "la fiche"} par mail</button> &nbsp; ` : ""}
            <button class="btn-lien" data-ajout="${esc(g.nom)}">+ Ajouter une formation pour ${esc(g.nom)}</button></div></div>
      </section>`;
    }).join("");
  }
  zone.classList.toggle("controle", onglet === "controle");
  zone.innerHTML = html || `<div class="empty">${(onglet === "ouvertes" ? nOuv : nDem) ? "Aucune formation ne correspond."
    : onglet === "ouvertes" ? "Aucune formation ouverte les années précédentes." : "Aucune nouvelle demande. Cliquez sur « + Nouvelle demande »."}</div>`;
  brancher(zone);
  if (onglet === "controle") brancherControle(zone);
}

function enAttente(groupes) {
  const out = [];
  for (const g of groupes) {
    const ls = g.formations.filter(f => f.cat_ === "attente" && !f.historique);
    if (!ls.length) continue;
    out.push({ nom: g.nom, lignes: ls, depuis: Math.max(0, ...ls.map(f => f.depuis || 0)) });
  }
  return out.sort((a, b) => b.depuis - a.depuis || a.nom.localeCompare(b.nom));
}

let ATTENTES_TOUTES = false;
// Panneaux repliés (« attente », « saio ») : mémorisé d'une ouverture à l'autre
const PANNEAUX_FERMES = new Set();
try { JSON.parse(localStorage.getItem("suivi-panneaux") || "[]").forEach(k => PANNEAUX_FERMES.add(k)); } catch (e) { /* stockage indisponible */ }

function panneaux(groupes, attentes) {
  const pan = document.getElementById("panneaux");
  if (!pan) return;
  pan.style.display = onglet === "demandes" ? "" : "none";
  if (onglet !== "demandes") return;
  const act = attentes;
  const MAX = 6, vus = ATTENTES_TOUTES ? act : act.slice(0, MAX);
  const ligneAttente = e => {
    const types = new Map();
    e.lignes.forEach(f => types.set(f.motif, (types.get(f.motif) || 0) + 1));
    return `<tr><td><b>${esc(e.nom)}</b><small>${e.lignes.length} formation${e.lignes.length > 1 ? "s" : ""}</small></td>
      <td>${[...types].map(([k, v]) => `<span class="motif">${esc(k)}${e.lignes.length > 1 ? ` <b>${v}</b>` : ""}</span>`).join(" ")}</td>
      <td class="depuis">${e.depuis ? `depuis ${e.depuis} j` : "depuis aujourd'hui"}</td>
      <td class="actions"><button class="btn-lien" data-voir-etab="${esc(e.nom)}">détail</button></td></tr>`;
  };
  // à faire au SAIO : regroupé par action
  const taches = groupes.flatMap(g => g.formations.filter(f => f.cat_ === "saio").map(f => ({ etab: g.nom, f })));
  const parAction = new Map();
  for (const t of taches) {
    const k = t.f.next.txt.replace(/\s*\(voir la fiche\)/, "");
    if (!parAction.has(k)) parAction.set(k, []);
    parAction.get(k).push(t);
  }
  const ordreAct = [...parAction].sort((a, b) => b[1].length - a[1].length);
  // onglet « Nouvelles demandes » seulement ; « rien à faire » se réduit à une ligne
  const tete = (k, t, n, cls) => `<h2 class="replie-tete" data-panneau="${k}" title="${PANNEAUX_FERMES.has(k) ? "Déplier" : "Replier"}"><span class="chev">${PANNEAUX_FERMES.has(k) ? "▶" : "▼"}</span>${t} <span class="compte${cls ? " " + cls : ""}">${n}</span></h2>`;
  const secAttente = act.length ? `<section class="panneau${PANNEAUX_FERMES.has("attente") ? " replie" : ""}">${tete("attente", "En attente des établissements", act.length)}
      <table class="tab-panneau attente">${vus.map(ligneAttente).join("")}</table>
      ${act.length > MAX ? `<button class="btn-lien" id="attentes-toutes">${ATTENTES_TOUTES ? "Réduire" : `Afficher les ${act.length - MAX} autres établissements`}</button>` : ""}
    </section>` : "";
  const secSaio = taches.length ? `<section class="panneau${PANNEAUX_FERMES.has("saio") ? " replie" : ""}">${tete("saio", "À faire au SAIO", taches.length, "warn")}
      <table class="tab-panneau">${ordreAct.map(([k, ts]) => {
        const etabs = [...new Set(ts.map(t => t.etab))];
        return `<tr><td><b>${esc(k)}</b><small>${esc(etabs.slice(0, 4).join(", "))}${etabs.length > 4 ? ` et ${etabs.length - 4} autre${etabs.length > 5 ? "s" : ""}` : ""}</small></td>
          <td class="nb">${ts.length}</td>
          <td class="actions">${ts.length === 1 && ts[0].f.fiche ? `<button class="btn petit" data-fiche="${ts[0].f.r.id}">Voir la fiche</button>`
            : ts.length === 1 && ts[0].f.rappro ? `<button class="btn petit" data-rappro="${ts[0].f.r.id}">Retrouver</button>`
            : `<button class="btn petit gris" data-voir-saio="${esc(k)}" data-etabs="${esc(JSON.stringify(etabs.map(norm)))}">Afficher</button>`}</td></tr>`;
      }).join("")}</table></section>` : "";
  pan.classList.toggle("simple", !secAttente || !secSaio);
  pan.innerHTML = (secSaio ? "" : `<div class="ok-ligne">✓ Rien à faire au SAIO pour le moment.</div>`) + secAttente + secSaio;
  pan.querySelectorAll("[data-panneau]").forEach(h => h.addEventListener("click", () => {
    const k = h.dataset.panneau;
    if (PANNEAUX_FERMES.has(k)) PANNEAUX_FERMES.delete(k); else PANNEAUX_FERMES.add(k);
    try { localStorage.setItem("suivi-panneaux", JSON.stringify([...PANNEAUX_FERMES])); } catch (e) { /* stockage indisponible */ }
    rendre();
  }));
  const tout = document.getElementById("attentes-toutes");
  if (tout) tout.addEventListener("click", () => { ATTENTES_TOUTES = !ATTENTES_TOUTES; rendre(); });
  pan.querySelectorAll("[data-fiche]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); voirFiche(Number(b.dataset.fiche)); }));
  pan.querySelectorAll("[data-rappro]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); rapprocher(Number(b.dataset.rappro)); }));
  pan.querySelectorAll("[data-contact]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); editerContact(b.dataset.contact, b); }));
  const versListe = () => { rendre(); const l = document.getElementById("q"); if (l) l.scrollIntoView({ behavior: "smooth" }); };
  pan.querySelectorAll("[data-voir-filtre]").forEach(b => b.addEventListener("click", () => {
    filtre = b.dataset.voirFiltre; recherche = ""; const q = document.getElementById("q"); if (q) q.value = ""; versListe();
  }));
  pan.querySelectorAll("[data-voir-saio]").forEach(b => b.addEventListener("click", () => {
    // les établissements concernés par cette action se déplient (les autres restent repliés)
    try { JSON.parse(b.dataset.etabs || "[]").forEach(c => ouverts.add(c)); } catch (e) { /* liste illisible */ }
    filtre = "saio"; recherche = ""; const q = document.getElementById("q"); if (q) q.value = ""; versListe();
  }));
  pan.querySelectorAll("[data-voir-etab]").forEach(b => b.addEventListener("click", () => {
    recherche = b.dataset.voirEtab; filtre = "tous";
    const q = document.getElementById("q"); if (q) q.value = recherche;
    versListe();
  }));
}

function pastille(f) {
  const [cls, txt] = f.historique && f.cat_ === "saio" ? ["warn", "À retrouver"] : PASTILLE[f.cat_] || ["wait", ""];
  const aide = f.cat_ === "parcoursup" ? AIDE_AUTO : f.cat_ === "nonpub" ? f.next.txt : "";
  return `<span class="pill ${cls}"${aide ? ` title="${esc(aide)}"` : ""}>${txt}</span>${f.cat_ === "nonpub" || f.refus ? `<small class="rafael">${esc(f.next.txt.replace(/^À mettre à jour dans Rafael \(Cap Métiers\) : /, ""))}</small>` : ""}`;
}

// Onglet « Nouvelles demandes » : une ligne par formation, une frise de 7 points (cliquables), puis la prochaine action
const A_FAIRE = ["à saisir", "à envoyer", "attendue", "à vérifier", "à vérifier", "à vérifier", "à publier"];
const EN_COURS = ["Mail à saisir", "Lien à envoyer", "Fiche attendue", "UAI à vérifier", "RNCP à vérifier", "Carif-Oref à vérifier", "À publier"];
const prochaineEtape = f => f.verifie || f.refus ? -1 : ETAPES.findIndex((et, i) => f.e[i].s !== "done");   // décision prise : plus d'étape à suivre
// Frise : un point par étape (vert fait, rouge à corriger, orange en cours, gris à venir) et l'étape en cours en toutes lettres
function frise(f) {
  const r = f.r, prochaine = prochaineEtape(f), decision = f.verifie || f.refus;
  const pts = ETAPES.map((et, i) => {
    const st = f.e[i].s, ko = st === "ko" && !decision;
    const cls = st === "done" ? "done" : ko ? "ko" : i === prochaine ? "cur" : "";
    const etat = st === "done" ? "fait" + (f.e[i].t ? " le " + f.e[i].t : "") : ko ? "à corriger" : i === prochaine ? A_FAIRE[i] : decision ? "—" : "à venir";
    const corriger = et.col === "Lien_envoye" && r.Lien_envoye;
    return `<button class="point ${cls}" data-id="${r.id}" data-etape="${i}" title="${i + 1}. ${esc(et.nom)} : ${esc(etat)}${corriger ? " — cliquer pour corriger la date d'envoi" : ""}" aria-label="${i + 1}. ${esc(et.nom)} : ${esc(etat)}"></button>`;
  }).join("");
  const iko = decision ? -1 : f.e.findIndex(x => x.s === "ko");
  const lib = decision ? "" : iko >= 0 ? `<span class="ko">${iko + 1}/7 · ${esc(ETAPES[iko].nom)} à corriger</span>`
    : prochaine >= 0 ? `<span class="cur">${prochaine + 1}/7 · ${EN_COURS[prochaine]}</span>` : `<span class="ok">7/7 · publiée</span>`;
  return `<div class="frise">${pts}</div>${lib ? `<small class="frise-lib">${lib}</small>` : ""}`;
}
// Un seul bouton principal par ligne ; le reste dans le menu « ⋯ » de la ligne
function boutonPrincipal(f) {
  const r = f.r, t = f.next.txt || "";
  if (f.doublon && f.doublon.length && !f.verifie) return `<button class="btn petit vert" data-verifie="${r.id}" title="C'est bien la formation déjà ouverte : la demande sort des « à faire »">✓ Vérifiée</button>`;
  if (f.rappro) return `<button class="btn petit" data-rappro="${r.id}" title="Retrouver la formation dans l'export Carif-Oref">Retrouver</button>`;
  if (/^Envoyer le lien/.test(t)) return `<button class="btn petit" data-id="${r.id}" data-etape="1">${ico("mail")} Envoyer la fiche</button>`;
  if (f.publiable) return `<button class="btn petit vert" data-id="${r.id}" data-etape="6" title="À cocher après avoir publié au catalogue national">Publiée…</button>`;
  if (f.cat_ === "publie") return ""; // publiée : « Voir la fiche » est dans le menu ⋯
  if (f.fiche) return `<button class="btn petit${f.cat_ === "saio" ? "" : " gris"}" data-fiche="${r.id}">Voir la fiche</button>`;
  return "";
}
function ligneFormation(f) {
  const r = f.r;
  const sous = [];
  if (r.Lieu) sous.push(esc(r.Lieu));
  if (r.Lien_Parcoursup) sous.push(`<a href="${esc(r.Lien_Parcoursup)}" target="_blank" rel="noopener">fiche Parcoursup</a>`);
  const couleur = { saio: "warn", attente: "wait", publie: "ok" }[f.cat_] || "wait";
  const titre = f.cat_ === "saio" ? "À faire au SAIO" : f.next.titre;
  const publiee = f.cat_ === "publie" && !f.refus;
  const etiquette = f.publiable ? ` <span class="pill okc" title="Tous les contrôles sont bons : il reste à publier au catalogue national">Publiable</span>`
    : f.cat_ === "publie" ? ` <span class="pill ok">Publiée</span>` : "";
  return `<tr class="ligne-f" data-id="${r.id}">
    <td class="f-nom"><div class="f-tete"><b>${esc(r.Formation || "(sans intitulé)")}</b>${lienAjoutNote(r)}</div>${sous.length ? `<small>${sous.join(" · ")}</small>` : ""}${ligneDoublon(f)}${noteRefusAvant(r)}${noteFermeture(r)}${resumeNotes(r)}</td>
    <td class="etapes">${frise(f)}</td>
    <td class="action ${couleur}">${publiee ? `<div class="act"><span class="pill ok">Publiée</span>${r.Publiee_le ? `<small class="gris">le ${new Date(r.Publiee_le * 1000).toLocaleDateString("fr-FR", { timeZone: "UTC" })}</small>` : ""}`
      : `<b>${esc(titre)}</b>${etiquette}<span>${esc(f.next.txt)}</span>
      <div class="act">${boutonPrincipal(f)}`}<button class="menu-etab menu-f" data-menu-f="${r.id}" data-supprimable="1" title="Autres actions : fiche, décision, renommer, supprimer…">⋯</button></div></td></tr>`;
}

// Demande d'une formation déjà ouverte : laquelle, et les deux suites possibles
function ligneDoublon(f) {
  if (!f.doublon || !f.doublon.length) return "";
  const h = f.doublon[0];
  if (f.verifie) return `<div class="doublon-ligne gris" title="Déjà ouverte : ${esc(h.Formation)}">Déjà ouverte en ${anneeOuverture(h)}${h.g_ta_cod ? " (n° " + esc(h.g_ta_cod) + ")" : ""}, vérifiée :
    <button class="btn-lien" data-voir-ouverte="${esc(h.Etablissement)}">voir</button> · <button class="btn-lien gris" data-annuler-verif="${f.r.id}">annuler</button></div>`;
  return `<div class="doublon-ligne" title="Déjà ouverte : ${esc(h.Formation)}${f.doublonExport ? " — même formation de l'export" : " — intitulé correspondant"}">Déjà ouverte en ${anneeOuverture(h)}${h.g_ta_cod ? " (n° " + esc(h.g_ta_cod) + ")" : ""} :
    <button class="btn-lien" data-voir-ouverte="${esc(h.Etablissement)}">voir</button> · <button class="btn-lien" data-suppr-doublon="${f.r.id}">supprimer la demande</button>
    · <button class="btn-lien gris" data-pas-doublon="${f.r.id}">ce n'est pas la même</button></div>`;
}

// Onglet « Formations ouvertes » : ce qui compte pour la nouvelle campagne
function ligneOuverte(g, f) {
  const r = f.r, c = f.cat, ok = '<span class="ok">✓</span>', ko = '<span class="ko">✗</span>';
  const pub = r.Publiee_le ? "publiée le " + new Date(r.Publiee_le * 1000).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : "";
  const sous = [r.Lieu ? esc(r.Lieu) : "", r.Lien_Parcoursup ? `<a href="${esc(r.Lien_Parcoursup)}" target="_blank" rel="noopener">fiche Parcoursup${r.g_ta_cod ? " n° " + esc(r.g_ta_cod) : ""}</a>` : "",
    pub + (estBasculee(r) ? " (demande d'une campagne précédente)" : "")].filter(Boolean);
  let export_, dip = "—", ses = "—";
  if (!CATALOGUE.length) export_ = `<span class="gris">export non importé</span>`;
  else if (r.Cle_carif === "ABSENTE") export_ = `${ko} absente · <button class="btn-lien" data-rappro="${r.id}">Retrouver</button>`;
  else if (!c) export_ = `<button class="btn petit" data-rappro="${r.id}">Retrouver</button>`;
  else {
    export_ = `${ok} <button class="btn-lien noir org-export" data-rappro="${r.id}" title="Changer la formation rapprochée">${esc(c.Formateur_RS || c.Libelle_formation)}</button><small>${esc(c.Ville || "")}${c.UAI_validee ? " · " + esc(c.UAI_validee) : ""}</small>`;
    dip = /archiv/i.test(c.Etat_diplome || "") ? `${ko} archivé` : c.Etat_diplome ? `${ok} valide` : "?";
    const d = debutsSessions(c), rok = rentreeOk(c), [a, b] = fenetreRentree();
    const bonne = d.find(x => x.t >= a && x.t <= b);
    ses = rok === false ? `${ko} ${d.length ? "dernière : " + d[d.length - 1].txt : "aucune pour " + rentreeCible()}` : rok ? `${ok} ${bonne ? bonne.txt : rentreeCible()}` : "?";
  }
  if (c) export_ += `<button class="btn-lien" data-lignes="${esc(c.Cle_ME)}">ligne de l'export ▸</button>`;
  const revoir = raisonsRevoir(r, c);
  if (revoir.length) export_ += `<div class="mention-export" title="Rapprochement à revoir : cliquez sur la formation de l'export pour en choisir une autre">${ico("alerte")} ${esc(revoir.join(" · "))}</div>`;
  const dem = demandesSur(r);
  const mentionDemande = dem.length ? `<div class="mention-demande" title="${esc(dem.map(x => x.Formation).join(" · "))}">${ico("boucle")} Fait l'objet d'une demande en ${dem.map(x => x.Mail_recu ? new Date(x.Mail_recu * 1000).getUTCFullYear() : "").filter(Boolean).sort().pop() || new Date().getFullYear()}
    · <button class="btn-lien" data-voir-demande="${esc(r.Etablissement)}">voir la demande</button></div>` : "";
  return `<tr class="ligne-o">
    <td class="f-nom"><div class="f-tete"><b>${esc(r.Formation || "")}</b>${boutonMenuF(r, false)}${lienAjoutNote(r)}</div>${sous.length ? `<small>${sous.join(" · ")}</small>` : ""}${mentionDemande}${noteFermeture(r)}${resumeNotes(r)}</td>
    <td class="export">${export_}</td><td class="ck">${dip}</td><td class="ck">${ses}</td>
    <td class="statut">${pastille(f)}</td></tr>`;
}

async function renommerEtab(ancien) {
  const nouveau = ((await demander("Nouveau nom de l'établissement", ancien, "Renommer")) || "").trim();
  if (!nouveau || nouveau === ancien) return;
  const ids = ROWS.filter(r => norm(r.Etablissement) === norm(ancien)).map(r => r.id);
  if (ouverts.has(norm(ancien))) ouverts.add(norm(nouveau));
  await bulkMaj(ids, { Etablissement: nouveau });
}

// Petit menu « ⋯ » d'une formation (renommer, supprimer — supprimer seulement pour les nouvelles demandes)
function boutonMenuF(r, supprimable) {
  return `<button class="menu-etab menu-f" data-menu-f="${r.id}"${supprimable ? ' data-supprimable="1"' : ""} title="Renommer${supprimable ? ", supprimer" : ""}">⋯</button>`;
}
function menuFormation(id, ancre, supprimable) {
  const f = ANALYSES.get(id), r = ROWS.find(x => x.id === id);
  if (!r) return;
  const pop = nouvellePop("pop-menu"), princ = f && supprimable ? boutonPrincipal(f) : "";
  // actions secondaires d'une nouvelle demande (le bouton principal reste sur la ligne)
  const items = f && supprimable ? [
    f.fiche && !/data-fiche/.test(princ) ? ["m-fiche", "Voir la fiche", () => voirFiche(id)] : null,
    f.rappro && !/data-rappro/.test(princ) ? ["m-rappro", "Retrouver dans l'export", () => rapprocher(id)] : null,
    f.doublon && f.doublon.length && !f.verifie ? ["m-pas-doublon", "Ce n'est pas la formation déjà ouverte", () => maj(id, { Deja_ouverte: "NON" })] : null,
    f.verifie ? ["m-annul-verif", "Annuler « Vérifiée »", () => maj(id, { Deja_ouverte: null })] : null,
    f.refus ? ["m-annul-refus", "Annuler la décision « Non publiable »", () => maj(id, { Decision: null, Motif_decision: null, Decision_le: null })]
      : f.cat_ !== "publie" ? ["m-refus", "Non publiable…", () => jugerNonPubliable(id, ancre)] : null,
  ].filter(Boolean) : f && f.historique ? [
    ["m-rappro", f.cat ? "Changer la formation de l'export" : "Retrouver dans l'export", () => rapprocher(id)],
    f.refus ? ["m-annul-refus", "Annuler la décision « Non publiable »", () => maj(id, { Decision: null, Motif_decision: null, Decision_le: null })]
      : ["m-refus", "Non publiable…", () => jugerNonPubliable(id, ancre)],
  ] : [];
  pop.innerHTML = items.map(([k, l]) => `<button class="item" id="${k}">${esc(l)}</button>`).join("") + (items.length ? `<hr>` : "")
    + `<button class="item" id="m-renom-f">✎ Renommer la formation</button>
    ${supprimable ? `<button class="item rouge" id="m-suppr-f">${ico("corbeille")} Supprimer la formation</button>` : ""}`;
  placer(pop, ancre);
  const on = (bid, fn) => { const b = document.getElementById(bid); if (b) b.addEventListener("click", ev => { ev.stopPropagation(); fermerPop(); fn(); }); };
  items.forEach(([k, , fn]) => on(k, fn));
  on("m-renom-f", () => renommerFormation(id));
  on("m-suppr-f", () => supprimerFormation(id));
}
async function renommerFormation(id) {
  const r = ROWS.find(x => x.id === id); if (!r) return;
  const nouveau = ((await demander("Nouvel intitulé de la formation", r.Formation || "", "Renommer")) || "").trim();
  if (nouveau && nouveau !== r.Formation) await maj(id, { Formation: nouveau });
}
async function supprimerFormation(id) {
  const r = ROWS.find(x => x.id === id); if (!r) return;
  if (!(await confirmer("Supprimer « " + (r.Formation || "") + " » du suivi ?", "Ses notes et son contrôle d'affichage seront aussi supprimés.", "Supprimer", true))) return;
  await supprimerSuivi([id]);
}
// Supprime des formations du suivi, avec leurs notes et leur contrôle d'affichage (sinon ils resteraient orphelins dans Grist)
async function supprimerSuivi(ids) {
  const set = new Set(ids);
  const notes = NOTES.filter(n => set.has(Number(n.Formation))).map(n => n.id);
  const aff = AFFICHAGE.filter(a => set.has(Number(a.Formation))).map(a => a.id);
  if (DEMO) { ROWS = ROWS.filter(x => !set.has(x.id)); NOTES = NOTES.filter(n => !notes.includes(n.id)); rendre(); return; }
  await actions([["BulkRemoveRecord", "Suivi", ids],
    ...(notes.length ? [["BulkRemoveRecord", "Notes", notes]] : []),
    ...(aff.length ? [["BulkRemoveRecord", "Affichage", aff]] : [])]);
  await charger();
}
// Supprimer un établissement : seulement ses nouvelles demandes (les formations déjà ouvertes ne sont jamais touchées)
async function supprimerEtab(etab) {
  const g = construire(ROWS, aujourdhui()).find(x => norm(x.nom) === norm(etab));
  const fs = g ? g.formations.filter(f => !f.historique).map(f => f.r) : [];
  if (!fs.length) return;
  const autres = g.formations.length - fs.length;
  const liste = fs.slice(0, 8).map(r => "  • " + (r.Formation || "(sans intitulé)")).join("\n") + (fs.length > 8 ? `\n  … et ${fs.length - 8} autres` : "");
  if (!(await confirmer(`Supprimer « ${etab} » et ${fs.length > 1 ? `ses ${fs.length} demandes` : "sa demande"} du suivi ?`, `${liste}\n\nLeurs notes et contrôles d'affichage seront aussi supprimés. Action définitive.`
    + (autres ? `\n\n(Ses ${autres} formation${autres > 1 ? "s" : ""} déjà ouverte${autres > 1 ? "s" : ""} sur Parcoursup ne ${autres > 1 ? "sont" : "est"} pas touchée${autres > 1 ? "s" : ""}.)` : ""), "Supprimer", true))) return;
  ouverts.delete(norm(etab));
  await supprimerSuivi(fs.map(r => r.id));
}

// Petit menu « ⋯ » d'un établissement
function menuEtab(etab, ancre, demandes) {
  const pop = nouvellePop("pop-menu");
  pop.innerHTML = `<button class="item" id="m-renom">✎ Renommer l'établissement</button>
    <button class="item" id="m-contact">${ico("user")} ${contactDe(etab).nom || contactDe(etab).email ? "Modifier" : "Ajouter"} le contact</button>
    ${demandes ? `<button class="item" id="m-ajout">+ Ajouter une formation</button>
    <button class="item rouge" id="m-suppr-etab">${ico("corbeille")} Supprimer l'établissement et ses demandes</button>` : ""}`;
  placer(pop, ancre);
  const on = (id, f) => { const b = document.getElementById(id); if (b) b.addEventListener("click", ev => { ev.stopPropagation(); f(); }); };
  on("m-renom", () => { fermerPop(); renommerEtab(etab); });
  on("m-contact", () => editerContact(etab, ancre));
  on("m-ajout", () => ouvrirAjout(etab));
  on("m-suppr-etab", () => { fermerPop(); supprimerEtab(etab); });
}

function brancher(zone) {
  zone.querySelectorAll(".etab-head").forEach(h => h.addEventListener("click", () => {
    const s = h.parentElement; s.classList.toggle("open");
    if (s.classList.contains("open")) { ouverts.add(s.dataset.cle); } else { ouverts.delete(s.dataset.cle); }
  }));
  zone.querySelectorAll("[data-etape]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); ouvrirEtape(b, Number(b.dataset.id), Number(b.dataset.etape)); }));
  zone.querySelectorAll("[data-com]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); ouvrirNotes(Number(b.dataset.com)); }));
  zone.querySelectorAll("[data-menu-f]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); menuFormation(Number(b.dataset.menuF), b, !!b.dataset.supprimable); }));
  zone.querySelectorAll("[data-ajout]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); ouvrirAjout(b.dataset.ajout); }));
  zone.querySelectorAll("[data-contact]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); editerContact(b.dataset.contact, b); }));
  zone.querySelectorAll(".contact a").forEach(a => a.addEventListener("click", ev => ev.stopPropagation()));
  zone.querySelectorAll("[data-renom-etab]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); renommerEtab(b.dataset.renomEtab); }));
  zone.querySelectorAll("[data-menu-etab]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); menuEtab(b.dataset.menuEtab, b, !!b.dataset.demandes); }));
  zone.querySelectorAll("[data-mail]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); preparerMail(b.dataset.mail, null, b); }));
  zone.querySelectorAll("[data-fiche]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); voirFiche(Number(b.dataset.fiche)); }));
  zone.querySelectorAll("[data-rappro]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); rapprocher(Number(b.dataset.rappro)); }));
  zone.querySelectorAll("[data-lignes]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); basculerLignes(b); }));
  zone.querySelectorAll("[data-voir-demande]").forEach(b => b.addEventListener("click", ev => {
    ev.stopPropagation();
    allerVers("demandes", b.dataset.voirDemande);
  }));
  zone.querySelectorAll("[data-rappro-etab]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); rapprocherEtab(b.dataset.rapproEtab); }));
  zone.querySelectorAll("[data-suppr-doublon]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); supprimerFormation(Number(b.dataset.supprDoublon)); }));
  zone.querySelectorAll("[data-refus]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); jugerNonPubliable(Number(b.dataset.refus), b); }));
  zone.querySelectorAll("[data-annuler-refus]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); maj(Number(b.dataset.annulerRefus), { Decision: null, Motif_decision: null, Decision_le: null }); }));
  zone.querySelectorAll("[data-verifie]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); maj(Number(b.dataset.verifie), { Deja_ouverte: "OUI" }); }));
  zone.querySelectorAll("[data-annuler-verif]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); maj(Number(b.dataset.annulerVerif), { Deja_ouverte: null }); }));
  zone.querySelectorAll("[data-pas-doublon]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); maj(Number(b.dataset.pasDoublon), { Deja_ouverte: "NON" }); }));
  zone.querySelectorAll("[data-voir-ouverte]").forEach(b => b.addEventListener("click", ev => {
    ev.stopPropagation();
    allerVers("ouvertes", b.dataset.voirOuverte);
  }));
  zone.querySelectorAll("[data-fermetures]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); ouvrirFermetures(b.dataset.fermetures, b); }));
}

// ------------------------------------------------------------------ fenêtres

// fermerPop, placer, nouvellePop : ui.js

function ouvrirEtape(bouton, id, i) {
  const r = ROWS.find(x => x.id === id), et = ETAPES[i];
  if (!r) return;
  const pop = nouvellePop();
  if (et.type === "auto") {
    const f = construire([r])[0].formations[0];
    if (f.historique) { rapprocher(id); return; }
    pop.innerHTML = `<b>${esc(r.Formation)} — Carif-Oref</b><p class="rien">Cette étape se vérifie automatiquement : elle est validée quand la formation de la fiche
      est trouvée dans l'export Carif-Oref (même organisme + même RNCP ou code diplôme).</p>
      <p>${f.cat ? "✓ Trouvée dans l'export : <b>" + esc(f.cat.Libelle_formation) + "</b> (" + esc(f.cat.Formateur_RS) + ")"
        : r.Cle_carif === "ABSENTE" ? "✗ Indiquée comme absente de l'export." : CATALOGUE.length ? "Pas encore retrouvée dans l'export." : "Aucun export importé."}</p>
      ${f.cat ? `<ul class="controles" style="columns:1">
        <li>${/archiv/i.test(f.cat.Etat_diplome || "") ? '<span class="ko">✗</span>' : f.cat.Etat_diplome ? '<span class="ok">✓</span>' : "?"} Diplôme : ${esc(f.cat.Etat_diplome || "état inconnu (réimporter l'export)")}</li>
        <li>${rentreeOk(f.cat) === false ? '<span class="ko">✗</span>' : rentreeOk(f.cat) ? '<span class="ok">✓</span>' : "?"} Sessions — ${esc(texteRentree(f.cat))} (attendu : un début ${texteFenetre()})</li></ul>` : ""}
      ${CATALOGUE.length ? `<div class="pop-btns"><button class="btn petit" id="pop-rappro">${f.cat || r.Cle_carif ? "Changer la formation de l'export" : "Retrouver"}</button></div>` : ""}`;
    placer(pop, bouton);
    const br = document.getElementById("pop-rappro");
    if (br) br.addEventListener("click", ev => { ev.stopPropagation(); rapprocher(id); });
    return;
  }
  if (et.col === "Lien_envoye" && !r.Lien_envoye) { preparerMail(r.Etablissement, [id], bouton); return; }
  // la fiche arrive par le formulaire en ligne : la case ouvre la fiche ; la saisie d'une date n'est qu'un recours (fiche reçue autrement)
  if (et.col === "Fiche_recue" && !r.Fiche_recue) {
    if (ficheDe(r)) { voirFiche(id); return; }
    const p0 = nouvellePop();
    p0.innerHTML = `<b>${esc(r.Formation || "")} — Fiche reçue</b>
      <p class="rien">Cette étape se valide toute seule quand l'établissement remplit le formulaire en ligne.</p>
      <details><summary class="rien" style="cursor:pointer">Fiche reçue autrement (mail, papier) ?</summary>
        <label>Reçue le <input type="date" id="pop-date" value="${versInput(aujourdhui())}"></label>
        <div class="pop-btns"><button class="btn gris" id="pop-fiche-ok">Noter la date</button></div></details>`;
    placer(p0, bouton);
    const okb = document.getElementById("pop-fiche-ok");
    if (okb) okb.addEventListener("click", async () => { const d = document.getElementById("pop-date"); fermerPop(); await maj(id, { Fiche_recue: (d && depuisInput(d.value)) || aujourdhui() }); });
    return;
  }
  const effacer = r[et.col] ? `<button class="btn gris" data-v="vide">Effacer</button>` : "";
  let corps;
  if (et.type === "date") {
    corps = (et.col === "Lien_envoye" ? `<p class="rien">Date à laquelle l'établissement a reçu le lien : le mail part d'abord pour validation interne,
      corrigez-la s'il a été transmis plus tard. Le délai « fiche à remplir » compte à partir de cette date.</p>` : "") + `<label>${et.nom} le <input type="date" id="pop-date" value="${versInput(r[et.col]) || versInput(aujourdhui())}"></label>
      <div class="pop-btns"><button class="btn" data-v="ok">Valider</button>${effacer}</div>`;
  } else if (et.type === "verif") {
    corps = `<div class="pop-btns"><button class="btn vert" data-v="Conforme">Conforme</button><button class="btn rouge" data-v="À corriger">À corriger</button>${effacer}</div>`;
  } else {
    corps = `<p class="rien">À cocher après avoir cliqué « Publier » dans le catalogue national.</p>
      <label>Publiée le <input type="date" id="pop-date" value="${versInput(r.Publiee_le) || versInput(aujourdhui())}"></label>
      <div class="pop-btns"><button class="btn vert" data-v="Publiée">${r.Publiee === "Publiée" ? "Enregistrer la date" : "Publiée au catalogue national"}</button>${effacer}
        ${!estHistorique(r) && r.Publiee !== "Publiée" && !estRefusee(r) ? `<button class="btn gris" id="pop-refus">Non publiable…</button>` : ""}</div>`;
  }
  pop.innerHTML = `<b>${esc(r.Formation || "")} — ${et.nom}</b>${corps}`;
  placer(pop, bouton);
  const pr = document.getElementById("pop-refus"); if (pr) pr.addEventListener("click", ev => { ev.stopPropagation(); jugerNonPubliable(id, bouton); });
  pop.querySelectorAll("[data-v]").forEach(b => b.addEventListener("click", async () => {
    const v = b.dataset.v, champs = {};
    if (v === "vide") { champs[et.col] = null; if (et.type === "pub") champs.Publiee_le = null; }
    else if (et.type === "date") { const d = document.getElementById("pop-date"); champs[et.col] = (d && depuisInput(d.value)) || aujourdhui(); }
    else { champs[et.col] = v; if (et.type === "pub") { const d = document.getElementById("pop-date"); champs.Publiee_le = (d && depuisInput(d.value)) || aujourdhui(); } }
    fermerPop();
    await maj(id, champs);
  }));
}

// Choix de la formation de l'export qui correspond à une formation historique
// Formations de l'export proposées pour une formation du suivi, les plus probables d'abord (8 au plus) :
// même organisme que la fiche (SIRET, UAI) puis même UAI / organisme que les formations sœurs déjà rapprochées, puis par le nom
// Indices tirés de tout l'établissement : SIRET, UAI et codes RNCP des fiches reçues pour ses demandes,
// et organismes de l'export déjà retrouvés pour ses autres formations (rattachement choisi ou retrouvé depuis une fiche)
function indicesEtab(r) {
  const k = norm(r.Etablissement), sirets = new Set(), uais = new Set(), rncps = new Set();
  for (const x of ROWS) {
    if (x.id === r.id || norm(x.Etablissement) !== k) continue;
    const fi = ficheDe(x);
    if (fi) {
      const s_ = siret14(fi.Siret); if (s_) sirets.add(s_);
      [fi.UAI_lieu, fi.UAI_formateur, fi.UAI_gestionnaire].map(code).filter(Boolean).forEach(u => uais.add(u));
      if (chiffres(fi.Code_RNCP)) rncps.add(chiffres(fi.Code_RNCP));
    }
    const ce = cleExportDe(x), c = ce && CATALOGUE.find(y => y.Cle_ME === ce);
    if (c) { if (c._sf) sirets.add(c._sf); if (c._uai) uais.add(c._uai); }
  }
  return { sirets, uais, rncps };
}
const parIndicesEtab = (c, ie) => (c._sf && ie.sirets.has(c._sf)) || (c._sg && ie.sirets.has(c._sg)) || (c._uai && ie.uais.has(c._uai));

// Indices d'une proposition, affichés en pastilles : ce qui concorde (✓), ce qui diffère (✗), ce qui ressemble (≈)
function indices(r, c, ie) {
  const out = [], q = jetonsIntitule(r), pi = part(q, c._tform), te = typeExport(c), si = memeSite(r, c), rok = rentreeOk(c);
  if (te) out.push([memeType(r, c) === false ? "ko" : memeType(r, c) ? "ok" : "neutre", te]);
  if (si !== null) out.push([si ? "ok" : "ko", c.Ville || "site"]);
  if (q.size) out.push([pi >= 0.99 ? "ok" : pi >= 0.5 ? "moyen" : "ko", pi >= 0.99 ? "intitulé" : `intitulé ${Math.round(pi * q.size)}/${q.size} mots`]);
  if (ie && parIndicesEtab(c, ie)) out.push(["ok", ie.uais.has(c._uai) ? "même UAI qu'une demande" : "même SIRET qu'une demande",
    "Le même organisme (UAI ou SIRET) figure sur la fiche d'une nouvelle demande de cet établissement, ou sur sa formation de l'export"]);
  else if (!memeNomColle(r.Etablissement, c) && !colle(c.Formateur_RS || "").includes(colle(r.Etablissement || "")) && !colle(r.Etablissement || "").includes(colle(c.Formateur_RS || "") || "-")) out.push(["neutre", "autre organisme", "Le nom de l'organisme dans l'export ne correspond pas à celui de l'établissement"]);
  if (ie && c._rncp && ie.rncps.has(c._rncp)) out.push(["neutre", "même RNCP qu'une demande", "Même certification qu'une nouvelle demande de cet établissement : simple information, ce n'est pas forcément la même formation"]);   // information, pas une preuve
  if (rok !== null) out.push([rok ? "ok" : "ko", rok ? "session " + rentreeCible() : "pas de session " + rentreeCible()]);
  return out;
}
const pastillesIndices = l => l.map(([k, t, aide]) => `<span class="ind ${k}"${aide ? ` title="${esc(aide)}"` : ""}>${k === "ok" ? "✓" : k === "ko" ? "✗" : k === "moyen" ? "≈" : "·"} ${esc(t)}</span>`).join("");
const forceIndices = l => l.reduce((n, [k]) => n + (k === "ok" ? 2 : k === "moyen" ? 1 : k === "ko" ? -2 : 0), 0);

function propositions(r) {
  if (!INDEX) indexer();
  let liste;
  const fi = ficheDe(r);
  liste = candidatsHistorique(r).liste;
  if (fi) {
    const siret = siret14(fi.Siret), uais = [fi.UAI_formateur, fi.UAI_lieu, fi.UAI_gestionnaire].map(code).filter(Boolean);
    const meme = [...new Set([...(INDEX.siret.get(siret) || []), ...uais.flatMap(u => INDEX.uai.get(u) || [])])];
    const form = jetons(r.Formation, fi.Libelle_formation || "");
    const rncp = chiffres(fi.Code_RNCP), cfd = fi.Code_diplome ? code(fi.Code_diplome).padStart(8, "0") : "";
    const sc = c => (rncp && c._rncp === rncp ? 2 : 0) + (cfd && c._cfd === cfd ? 2 : 0) + part(form, c._tform);
    const parFiche = meme.map(c => ({ c, score: 10 + sc(c) })).sort((a, b) => b.score - a.score);
    const vus = new Set(parFiche.map(x => x.c.Cle_ME));
    liste = [...parFiche, ...liste.filter(x => !vus.has(x.c.Cle_ME))];
  }
  // organisme identifié par les fiches de l'établissement (SIRET, UAI) : ses formations passent avant le reste
  const ie = indicesEtab(r);
  if (ie.sirets.size || ie.uais.size) {
    const titre0 = jetonsIntitule(r);
    const parFiches = CATALOGUE.filter(c => parIndicesEtab(c, ie) && !autresRattaches(c.Cle_ME, r.id).length)
      .map(c => ({ c, score: 9 + part(titre0, c._tform) + (memeSite(r, c) ? 1 : 0) })).sort((a, b) => b.score - a.score);
    const vus0 = new Set(parFiches.map(x => x.c.Cle_ME));
    liste = [...parFiches, ...liste.filter(x => !vus0.has(x.c.Cle_ME))];
  }
  // formations de l'export du même UAI / organisme que les autres formations déjà rapprochées de cet établissement
  // (rattachement choisi, ou retrouvé depuis la fiche d'une demande)
  const voisins = ROWS.filter(x => x.id !== r.id && norm(x.Etablissement) === norm(r.Etablissement))
    .map(x => { const k = cleExportDe(x); return k ? CATALOGUE.find(c => c.Cle_ME === k) : null; }).filter(Boolean);
  if (voisins.length) {
    const pris = new Set(voisins.map(c => c.Cle_ME));
    const uais = new Set(voisins.map(c => c._uai).filter(Boolean)), orgs = new Set(voisins.map(c => norm(c.Formateur_RS)).filter(Boolean));
    const intitule = jetons(String(r.Formation || "").replace(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i, ""));
    // précision de site : lieu, ou parenthèse finale de l'intitulé (« … (AFTRAL Périgueux) »)
    const lieu = jetons(r.Lieu || "", (String(r.Formation || "").match(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i) || [])[1] || "");
    const parVoisins = CATALOGUE.filter(c => !pris.has(c.Cle_ME) && (uais.has(c._uai) || orgs.has(norm(c.Formateur_RS))))
      .map(c => ({ c, score: 8 + part(intitule, c._tform) + (lieu.size ? part(lieu, c._tlieu) : 0) })).sort((a, b) => b.score - a.score);
    const vus = new Set(parVoisins.map(x => x.c.Cle_ME));
    liste = [...parVoisins, ...liste.filter(x => !vus.has(x.c.Cle_ME))];
  }
  // intitulés très différents de ceux de l'export (écoles d'ingénieurs…) : formations du même organisme et du même type de diplôme
  const etab = jetons(r.Etablissement), colleTrouve = CATALOGUE.some(c => memeNomColle(r.Etablissement, c));
  const memeOrg = c => colleTrouve ? memeNomColle(r.Etablissement, c) : part(etab, c._torg) >= 0.5;
  const vus2 = new Set(liste.map(x => x.c.Cle_ME)), titre = jetonsIntitule(r);
  const parOrganisme = CATALOGUE.filter(c => !vus2.has(c.Cle_ME) && memeOrg(c) && memeType(r, c) === true)
    .map(c => ({ c, score: 5 + part(titre, c._tform) + (memeSite(r, c) ? 1 : 0) })).sort((a, b) => b.score - a.score);
  liste = [...liste, ...parOrganisme];
  // autre site ou autre type de diplôme : gardées en fin de liste (pour pouvoir corriger), jamais en tête
  // ordre : par indices concordants (les pastilles affichées), à égalité dans l'ordre de calcul
  const rang = new Map(liste.map((x, i) => [x, i])), force = new Map(liste.map(x => [x, forceIndices(indices(r, x.c, ie))]));
  const ok = liste.filter(x => compatible(r, x.c)).sort((a, b) => force.get(b) - force.get(a) || rang.get(a) - rang.get(b)), ecartees = liste.filter(x => !compatible(r, x.c));
  return [...ok.slice(0, 8), ...ecartees.slice(0, 4)];
}

// Mots utiles de l'intitulé (sans la précision de site finale)
const jetonsIntitule = r => jetons(String(r.Formation || "").replace(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i, ""));
// « Le plus probable » : la seule proposition dont l'intitulé contient tous les mots utiles de la formation (abréviations comprises)
function plusProbable(r, liste) {
  const q = jetonsIntitule(r);
  if (!q.size) return null;
  const complets = liste.filter(x => part(q, x.c._tform) >= 0.99 && compatible(r, x.c) && !x.proche);
  if (complets.length === 1) return complets[0].c;
  // plusieurs intitulés complets (sites différents) : le mieux classé s'il se détache (même UAI, même site)
  const tri = complets.filter(x => typeof x.score === "number").sort((a, b) => b.score - a.score);
  return tri.length > 1 && tri[0].score > tri[1].score + 0.25 ? tri[0].c : null;
}
// Intitulé de l'export avec les mots qui correspondent en gras
function surligner(texte, q) {
  return String(texte || "").split(/([^A-Za-zÀ-ÿ0-9]+)/).map(m => [...jetons(m)].some(t => q.has(t)) ? `<b>${esc(m)}</b>` : esc(m)).join("");
}

// Rapprocher en un seul écran toutes les formations « à retrouver » d'un établissement : la proposition la plus probable
// est présélectionnée (★), les autres restent « à voir plus tard » ; on corrige ce qui est faux, puis on valide tout d'un coup.
const aRetrouver = g => g.formations.filter(f => f.historique && f.rappro);
function rapprocherEtab(cle) {
  const g = construire(ROWS).find(x => x.cle === cle);
  if (!g || !CATALOGUE.length) return;
  if (!INDEX) indexer();
  const fs = aRetrouver(g);
  if (!fs.length) return;
  const parCle = new Map(CATALOGUE.map(c => [c.Cle_ME, c]));
  const etat = c => { const pb = problemesCarif(c);
    return pb.length ? `<span class="ko">✗</span> ${esc(pb.map(x => /archiv/.test(x) ? "diplôme archivé" : "pas de session à la rentrée").join(" · "))}` : '<span class="ok">✓</span> publiable'; };
  // une proposition sûre n'est présélectionnée que si elle ne sert qu'à une seule ligne et n'est rattachée à rien d'autre
  const calc = fs.map(f => { const liste = propositions(f.r); return { f, liste, prob: plusProbable(f.r, liste) }; });
  const nbParProb = new Map(); calc.forEach(x => x.prob && nbParProb.set(x.prob, (nbParProb.get(x.prob) || 0) + 1));
  let nbProbables = 0, nbDepartager = 0;
  const lignesHtml = calc.map(({ f, liste, prob }) => {
    const r = f.r, opts = [...(prob ? [prob] : []), ...liste.map(x => x.c).filter(c => c !== prob)];
    const ambigu = prob && (nbParProb.get(prob) > 1 || autresRattaches(prob.Cle_ME, r.id).length > 0);
    if (prob && !ambigu) nbProbables++;
    if (ambigu) nbDepartager++;
    const choisi = ambigu ? null : prob;
    const num = r.g_ta_cod ? (r.Lien_Parcoursup ? `<a href="${esc(r.Lien_Parcoursup)}" target="_blank" rel="noopener">Parcoursup n° ${esc(r.g_ta_cod)} ↗</a>` : `Parcoursup n° ${esc(r.g_ta_cod)}`) : "";
    return `<tr><td><b>${esc(r.Formation)}</b><div class="rien">${[r.Lieu ? esc(r.Lieu) : "", num].filter(Boolean).join(" · ")}</div>
      ${ambigu ? `<span class="pastille-vig" title="La même proposition (★) sert aussi à une autre ligne : comparez le site et la fiche Parcoursup avant de choisir.">à départager</span>` : ""}</td>
      <td><select data-choix-r="${r.id}"><option value="">— à voir plus tard${opts.length ? ` (${opts.length} proposition${opts.length > 1 ? "s" : ""})` : ""} —</option>
        ${optionsGroupees(r, opts, prob, choisi)}
        <option value="ABSENTE">Elle n'est pas dans l'export</option></select>
        <div class="rien etat-choix"></div><button class="btn-lien" data-lignes-de="${r.id}" hidden>ligne de l'export ▸</button>
        ${opts.length ? `<button class="btn-lien" data-comparer="${r.id}">comparer les propositions ▸</button>` : ""}</td>
      <td><button class="btn-lien" data-detail="${r.id}" title="Ouvrir la fenêtre Retrouver de cette formation">détail</button></td></tr>`;
  }).join("");
  const pop = nouvellePop("pop-fiche");
  pop.innerHTML = `<div class="fiche-tete"><b>Rapprocher les formations de ${esc(g.nom)} avec l'export Carif-Oref</b><button class="btn gris petit" id="pop-fermer">Fermer</button></div>
    <p class="rien">${fs.length} formations à retrouver · ${nbProbables ? `${nbProbables} proposition${nbProbables > 1 ? "s" : ""} sûre${nbProbables > 1 ? "s" : ""} présélectionnée${nbProbables > 1 ? "s" : ""} (★)` : "aucune proposition sûre"}${nbDepartager ? ` · ${nbDepartager} à départager` : ""}.
      Vérifiez chaque ligne, corrigez si besoin, puis validez. « À voir plus tard » laisse la formation à retrouver.</p>
    <table class="comp rappro-etab"><tr><th>Formation déjà ouverte</th><th>Formation de l'export</th><th></th></tr>${lignesHtml}</table>
    <div class="pop-btns"><button class="btn" id="re-valider"></button><button class="btn gris" id="re-annuler">Annuler</button></div>`;
  placer(pop, null);
  const selects = [...pop.querySelectorAll("[data-choix-r]")], bv = document.getElementById("re-valider");
  const maj_ = () => {
    for (const sel of selects) {
      const id = Number(sel.dataset.choixR), r = ROWS.find(x => x.id === id), c = parCle.get(sel.value), z = sel.parentElement.querySelector(".etat-choix");
      // autres lignes qui pointent vers la même formation : choisies sur cet écran, ou déjà rattachées ailleurs
      const autres = c ? [...selects.filter(x => x !== sel && x.value === sel.value).map(x => ROWS.find(y => y.id === Number(x.dataset.choixR))),
        ...autresRattaches(c.Cle_ME, id)].filter(Boolean) : [];
      z.innerHTML = c ? `${esc(c.Formateur_RS || "")} · ${etat(c)}${autres.length ? ` <span class="pastille-vig" title="${esc(conseilMemeExport(r, autres))}">${ico("alerte")} aussi choisie pour ${esc(autres.map(x => x.g_ta_cod ? "le n° " + x.g_ta_cod : "« " + x.Formation + " »").join(", "))}</span>` : ""}`
        : sel.value === "ABSENTE" ? "Sera marquée « non publiable : absente de l'export »." : "";
      // lien vers la ligne de l'export de la proposition choisie (replie la ligne affichée si le choix change)
      const bl = sel.closest("td").querySelector("[data-lignes-de]"), tr = sel.closest("tr"), suiv = tr.nextElementSibling;
      if (suiv && suiv.dataset.lignesDe && suiv.dataset.lignesDe !== sel.value) { suiv.remove(); bl.textContent = "ligne de l'export ▸"; }
      bl.hidden = !c; bl.dataset.lignes = c ? c.Cle_ME : "";
    }
    const n = selects.filter(x => x.value).length;
    bv.textContent = n ? `Valider ${n > 1 ? "les " + n + " rapprochements" : "le rapprochement"}` : "Rien à valider";
    bv.disabled = !n;
  };
  selects.forEach(x => x.addEventListener("change", maj_));
  maj_();
  const fer = () => fermerPop();
  document.getElementById("pop-fermer").addEventListener("click", fer);
  document.getElementById("re-annuler").addEventListener("click", fer);
  pop.querySelectorAll("[data-detail]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); rapprocher(Number(b.dataset.detail)); }));
  // comparer : les propositions d'une ligne, triées par indices concordants, avec un bouton « choisir »
  const parId = new Map(calc.map(x => [x.f.r.id, x]));
  pop.querySelectorAll("[data-comparer]").forEach(b => b.addEventListener("click", ev => {
    ev.stopPropagation();
    const tr = b.closest("tr"), suiv = tr.nextElementSibling;
    if (suiv && suiv.classList.contains("comparaison")) { suiv.remove(); b.textContent = "comparer les propositions ▸"; return; }
    const { f, liste, prob } = parId.get(Number(b.dataset.comparer)), r = f.r, ie = indicesEtab(r);
    const cs = [...new Set([...(prob ? [prob] : []), ...liste.map(x => x.c)])].map(c => ({ c, ind: indices(r, c, ie) }))
      .sort((a, c2) => forceIndices(c2.ind) - forceIndices(a.ind));
    const z = document.createElement("tr"); z.className = "comparaison";
    z.innerHTML = `<td colspan="3"><table class="comp comparer">${cs.map(({ c, ind }) => `<tr><td><b>${esc(String(c.Ville || "").toUpperCase())}</b> · ${surligner(c.Libelle_formation, jetonsIntitule(r))}
      <div class="rien">${esc(c.Formateur_RS || "")} · ${esc(c.UAI_validee || "")}</div><div class="indices">${pastillesIndices(ind)}</div></td>
      <td><button class="btn petit vert" data-prendre="${esc(c.Cle_ME)}">choisir</button></td></tr>`).join("")}</table></td>`;
    tr.after(z); b.textContent = "comparer les propositions ▾";
    z.querySelectorAll("[data-prendre]").forEach(x => x.addEventListener("click", e2 => {
      e2.stopPropagation();
      const sel = tr.querySelector("select"); sel.value = x.dataset.prendre; sel.dispatchEvent(new Event("change"));
      z.remove(); b.textContent = "comparer les propositions ▸";
    }));
  }));
  pop.querySelectorAll("[data-lignes-de]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); if (b.dataset.lignes) basculerLignes(b); }));
  bv.addEventListener("click", async () => {
    const choix = selects.filter(x => x.value).map(x => ({ id: Number(x.dataset.choixR), cle: x.value }));
    const cles = choix.map(x => x.cle).filter(k => k !== "ABSENTE");
    const paires = [...new Set(cles)].filter(k => cles.filter(x => x === k).length > 1)
      .map(k => `${choix.filter(x => x.cle === k).map(x => "n° " + (ROWS.find(y => y.id === x.id).g_ta_cod || x.id)).join(" et ")} → ${parCle.get(k).Libelle_formation} (${parCle.get(k).Ville || ""})`);
    if (paires.length && !(await confirmer("Même formation de l'export pour plusieurs lignes", `${paires.join("\n")}\n\nValider quand même ?`, "Valider quand même"))) return;
    fermerPop();
    if (DEMO) { for (const x of choix) ROWS.find(r => r.id === x.id).Cle_carif = x.cle; rendre(); return; }
    await actions([["BulkUpdateRecord", "Suivi", choix.map(x => x.id), { Cle_carif: choix.map(x => x.cle) }]]);
    await charger();
  });
}

function rapprocher(id, recherche) {
  const r = ROWS.find(x => x.id === id);
  if (!r) return;
  if (!CATALOGUE.length) { const pop = nouvellePop(); pop.innerHTML = `<b>${esc(r.Formation)}</b><p class="rien">Importez d'abord l'export Carif-Oref.</p>`; placer(pop, null); return; }
  if (!INDEX) indexer();
  const lie = catalogueLie(r);
  let liste;
  if (recherche && recherche.trim().length >= 3) {
    const q = jetons(recherche);
    const qc = colle(recherche), parNom = qc.length >= 4 ? CATALOGUE.filter(c => c._corg.includes(qc)) : [];
    liste = parNom.length ? parNom.map(c => ({ c, score: 1 }))
      : CATALOGUE.map(c => ({ c, score: part(q, new Set([...c._torg, ...c._tform, ...c._tlieu])) })).filter(x => x.score >= 0.99 || (q.size > 1 && x.score >= 0.6))
      .sort((a, b) => b.score - a.score).slice(0, 25);
  } else {
    liste = propositions(r);
  }
  if (lie && !liste.some(x => x.c === lie)) liste = [...liste, { c: lie }];
  const probable = liste.length ? plusProbable(r, liste) : null;
  if (probable) liste = [{ c: probable }, ...liste.filter(x => x.c !== probable)];
  const qIntitule = jetonsIntitule(r), ieR = indicesEtab(r);
  // une carte par proposition : ville et intitulé, « C'est celle-ci » à droite, indices d'abord, puis organisme, UAI, catalogue
  const ligne = c => {
    const pb = problemesCarif(c);
    const ec = ecart(r, c);
    const ville = `${memeSite(r, c) === true ? `<b>${esc(c.Ville)}</b>` : esc(c.Ville)} ${esc(String(c.CP || "").slice(0, 2))}`;
    return `<div class="carte-p${lie && lie.Cle_ME === c.Cle_ME ? " choisi" : ""}${c === probable ? " probable" : ""}${ec ? " ecartee" : ""}">
      <div class="cp-tete"><div>${c === probable ? '<span class="tag ok badge-probable">le plus probable</span> ' : ""}${ec ? `<span class="tag wait">${esc(ec)}</span> ` : ""}${lie && lie.Cle_ME === c.Cle_ME ? '<span class="tag okc">choix actuel</span> ' : ""}
        <span class="cp-ville">${ville}</span> · <span class="libelle-export">${surligner(c.Libelle_formation, qIntitule)}</span></div>
        <button class="btn petit vert" data-choix="${esc(c.Cle_ME)}">C'est celle-ci</button></div>
      <div class="indices">${pastillesIndices(indices(r, c, ieR))}</div>
      <div class="rien">${esc(c.Formateur_RS)}${c.Gestionnaire_RS && c.Gestionnaire_RS !== c.Formateur_RS ? " · gest. " + esc(c.Gestionnaire_RS) : ""}${c.UAI_validee ? " · " + esc(c.UAI_validee) : ""}${c.Statut_catalogue ? " · catalogue : " + esc(c.Statut_catalogue) : ""}
        · ${pb.length ? '<span class="ko">✗</span> ' + esc(pb.map(x => /archiv/.test(x) ? "diplôme archivé" : "pas de session à la rentrée").join(" · ")) + " (" + esc(texteRentree(c)) + ")" : `<span class="ok">✓</span> publiable pour ${rentreeCible()}`}
        · <button class="btn-lien" data-lignes="${esc(c.Cle_ME)}">Lignes de l'export ▸</button></div>
      ${(a => a.length ? `<div class="mention-export" title="${esc(conseilMemeExport(r, a))}">${ico("alerte")} Aussi rattachée à : ${esc(a.map(decrireCourt).join(", "))}</div>` : "")(autresRattaches(c.Cle_ME, r.id))}</div>`;
  };
  const pop = nouvellePop("pop-fiche");
  pop.innerHTML = `<div class="fiche-tete"><b>Retrouver dans l'export Carif-Oref — ${esc(r.Etablissement)} · ${esc(r.Formation)}</b><button class="btn gris petit" id="pop-fermer">Fermer</button></div>
    <p class="rien">${estHistorique(r) ? `Formation déjà ouverte sur Parcoursup${r.g_ta_cod ? ` (<a href="${esc(r.Lien_Parcoursup || "#")}" target="_blank" rel="noopener">fiche n° ${esc(r.g_ta_cod)}</a>)` : ""}`
      : "Formation non retrouvée automatiquement à partir de la fiche (SIRET, UAI, RNCP, code diplôme). Les formations du même organisme sont proposées en premier"} :
      indiquez une fois pour toutes la formation de l'export qui lui correspond (même site). Elle sera ensuite contrôlée à chaque import.
      ${(v => v.length ? `<b>Site de la formation : ${esc(v.map(x => (CATALOGUE.find(c => colle(c.Ville) === x) || {}).Ville || x).join(", "))}</b>` : "")(villesDuSite(r))}${typeSuivi(r) ? ` · <b>${esc(typeSuivi(r))}</b>` : ""}</p>
    ${lie ? `<p>Actuellement rapprochée de : <b>${esc(lie.Libelle_formation)}</b> — ${esc(lie.Formateur_RS)} (${esc(lie.Ville)}) <button class="btn-lien" data-lignes="${esc(lie.Cle_ME)}">Lignes de l'export ▸</button></p>` : ""}
    <div class="ligne-recherche"><input id="rappro-q" placeholder="Chercher dans l'export : organisme, ville, intitulé…" value="${esc(recherche || "")}">
      <button class="btn petit" id="rappro-chercher">Chercher</button></div>
    ${liste.length ? `<div class="cartes-p">${liste.map((x, i) => ligne(x.c) + (probable && i === 0 && liste.length > 1 ? `<div class="separateur-p">Autres formations proposées</div>` : "")).join("")}</div>`
      : `<p class="rien">Aucune formation proposée : cherchez par nom d'organisme ou de ville.</p>`}
    <div class="pop-btns"><button class="btn rouge" data-choix="ABSENTE">Elle n'est pas dans l'export</button>${r.Cle_carif ? `<button class="btn gris" data-choix="">Annuler le rapprochement</button>` : ""}
      ${liste.length ? `<button class="btn gris" id="rappro-xlsx">${ico("telecharger")} Lignes de l'export (.xlsx)</button>` : ""}</div>`;
  placer(pop, null);
  const fer = document.getElementById("pop-fermer"); if (fer) fer.addEventListener("click", fermerPop);
  const q = document.getElementById("rappro-q"), go = () => rapprocher(id, q ? q.value : "");
  const bq = document.getElementById("rappro-chercher"); if (bq) bq.addEventListener("click", go);
  if (q) { q.addEventListener("keydown", ev => { if (ev.key === "Enter") go(); }); if (recherche) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  pop.querySelectorAll("[data-choix]").forEach(b => b.addEventListener("click", async () => {
    fermerPop();
    await maj(id, { Cle_carif: b.dataset.choix || null });
  }));
  pop.querySelectorAll("[data-lignes]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); basculerLignes(b); }));
  const bx = document.getElementById("rappro-xlsx");
  if (bx) bx.addEventListener("click", async ev => {
    ev.stopPropagation();
    const cles = [...new Set([...(lie ? [lie.Cle_ME] : []), ...liste.map(x => x.c.Cle_ME)])];
    try { await telechargerLignes(cles, `export-apprentissage-${String(r.Etablissement || "formation").replace(/[^\p{L}\p{N}]+/gu, "-")}.xlsx`); }
    catch (e) { bx.textContent = "Échec : " + (e && e.message || e); }
  });
}

function ouvrirAjout(etab) {
  const noms = [...new Set(ROWS.map(r => (r.Etablissement || "").trim()).filter(Boolean))].sort();
  const pop = nouvellePop("pop-large");
  pop.innerHTML = `<b>${etab ? "Ajouter des formations pour " + esc(etab) : "Nouvelle demande de référencement"}</b>
    <label>Établissement <input id="aj-etab" list="aj-liste" value="${esc(etab || "")}" placeholder="Nom de l'établissement"></label>
    <div class="ferm-ligne" id="aj-ferm" hidden></div>
    <datalist id="aj-liste">${noms.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <label>Formations demandées <small>(une par ligne)</small><textarea id="aj-forms" rows="4" placeholder="BTS NDRC&#10;BTS MCO"></textarea></label>
    <div class="doublon-ligne" id="aj-doublon" hidden></div>
    <label>Lieu / campus <small>(facultatif)</small><input id="aj-lieu"></label>
    <label>Mail reçu le <input type="date" id="aj-date" value="${versInput(aujourdhui())}"></label>
    <fieldset class="contact-saisie"><legend>Contact de l'établissement <small>(repris automatiquement s'il est déjà connu)</small></legend>
      <label>Nom (et fonction) <input id="aj-cnom" placeholder="M. Dupont, directeur"></label>
      <label>Téléphone <input id="aj-ctel"></label>
      <label>Mail <input id="aj-cmail" type="email"></label></fieldset>
    <div class="pop-btns"><button class="btn" id="aj-ok">Ajouter</button><button class="btn gris" id="aj-annul">Annuler</button></div>`;
  placer(pop, null);
  const champ = document.getElementById(etab ? "aj-forms" : "aj-etab"); if (champ) champ.focus();
  const remplirContact = () => {
    const el = document.getElementById("aj-etab"), c = contactDe(el ? el.value : "");
    for (const [id, v] of [["aj-cnom", c.nom], ["aj-ctel", c.tel], ["aj-cmail", c.email]]) {
      const f = document.getElementById(id); if (f && !f.value) f.value = v;
    }
  };
  remplirContact();
  // avertissement « formations fermées sur Parcoursup », mis à jour pendant la saisie du nom
  const avert = () => {
    const el = document.getElementById("aj-etab"), z = document.getElementById("aj-ferm");
    if (!el || !z) return;
    const t = avertissementFermetures(el.value);
    z.innerHTML = t ? ico("alerte") + " " + esc(t) : ""; z.hidden = !t;
  };
  // formations saisies déjà ouvertes pour cet établissement
  const avertDoublon = () => {
    const el = document.getElementById("aj-etab"), fo = document.getElementById("aj-forms"), z = document.getElementById("aj-doublon");
    if (!el || !fo || !z) return;
    const dejaSuivies = new Set(ROWS.filter(r => norm(r.Etablissement) === norm(el.value)).map(r => norm(r.Formation)));
    const saisies = fo.value.split(/\n|;/).map(x => x.trim()).filter(Boolean);
    const suivies = saisies.filter(x => dejaSuivies.has(norm(x)));
    const deja = saisies.filter(x => !dejaSuivies.has(norm(x))).map(x => [x, dejaOuvertes(el.value, x)[0]]).filter(([, h]) => h);
    const refusees = saisies.filter(x => !dejaSuivies.has(norm(x))).map(x => [x, refuseesAvant({ id: -1, Etablissement: el.value, Formation: x })[0]]).filter(([, y]) => y);
    const annees = [...new Set(deja.map(([, h]) => anneeOuverture(h)))].join(", ");
    z.textContent = [suivies.length ? `Déjà dans le suivi, ne ${suivies.length > 1 ? "seront pas ajoutées" : "sera pas ajoutée"} : ${[...new Set(suivies)].join(" · ")}.` : "",
      deja.length ? `Déjà ouverte${deja.length > 1 ? "s" : ""} en ${annees} pour cet établissement (onglet « Formations déjà ouvertes ») : ${deja.map(([x]) => x).join(" · ")}` : "",
      ...refusees.map(([x, y]) => `« ${x} » : jugée non publiable${y.Decision_le ? " en " + new Date(y.Decision_le * 1000).getUTCFullYear() : ""}${y.Motif_decision ? " (" + y.Motif_decision + ")" : ""}.`)].filter(Boolean).join(" ");
    z.hidden = !z.textContent;
  };
  avert();
  const etEl = document.getElementById("aj-etab"); if (etEl) { etEl.addEventListener("change", remplirContact); etEl.addEventListener("input", avert); etEl.addEventListener("input", avertDoublon); }
  const foEl = document.getElementById("aj-forms"); if (foEl) foEl.addEventListener("input", avertDoublon);
  const annul = document.getElementById("aj-annul"); if (annul) annul.addEventListener("click", fermerPop);
  const ok = document.getElementById("aj-ok");
  if (ok) ok.addEventListener("click", async () => {
    const v = id => { const el = document.getElementById(id); return el ? el.value : ""; };
    const e = v("aj-etab").trim(), saisies = v("aj-forms").split(/\n|;/).map(x => x.trim()).filter(Boolean);
    // une formation déjà suivie pour cet établissement (même intitulé) n'est pas ajoutée une seconde fois
    const dejaSuivies = new Set(ROWS.filter(r => norm(r.Etablissement) === norm(e)).map(r => norm(r.Formation)));
    const forms = saisies.filter((f, i) => !dejaSuivies.has(norm(f)) && saisies.findIndex(x => norm(x) === norm(f)) === i);
    if (e && saisies.length && !forms.length) { avertir("Déjà suivies", "Ces formations sont déjà dans le suivi pour cet établissement."); return; }
    if (!e || !forms.length) { avertir("Il manque une information", "Indiquez l'établissement et au moins une formation."); return; }
    const lieu = v("aj-lieu").trim(), date = depuisInput(v("aj-date")) || aujourdhui();
    const contact = { Contact_nom: v("aj-cnom").trim() || null, Contact_tel: v("aj-ctel").trim() || null, Contact_email: nettoyerMail(v("aj-cmail")) || null };
    fermerPop(); ouverts.add(norm(e));
    const existants = ROWS.filter(r => norm(r.Etablissement) === norm(e)).map(r => r.id);
    if (existants.length && (contact.Contact_nom || contact.Contact_tel || contact.Contact_email)) await bulkMaj(existants, contact);
    await ajouter(forms.map(f => ({ Etablissement: e, Formation: f, Lieu: lieu || null, Mail_recu: date, ...contact })));
  });
}

// Contact d'un établissement (repris de n'importe laquelle de ses lignes)
// « Nom <adresse> », « <adresse> » ou « mailto:adresse » : on garde l'adresse seule
const nettoyerMail = v => { const t = String(v || "").trim(), m = /[^\s<>"';,:]+@[^\s<>"';,]+/.exec(t); return m ? m[0] : t; };
function contactDe(etab) {
  const k = norm(etab), c = { nom: "", tel: "", email: "" };
  for (const r of ROWS) {
    if (norm(r.Etablissement) !== k) continue;
    c.nom = c.nom || r.Contact_nom || ""; c.tel = c.tel || r.Contact_tel || ""; c.email = c.email || nettoyerMail(r.Contact_email);
  }
  return c;
}
function contactHtml(c, vide) {
  const p = [];
  if (c.nom) p.push(ico("user") + " " + esc(c.nom));
  if (c.tel) p.push(`${ico("tel")} <a href="tel:${esc(c.tel.replace(/\s/g, ""))}">${esc(c.tel)}</a>`);
  if (c.email) p.push(`${ico("mail")} <a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`);
  return p.length ? p.join(" · ") : (vide || "");
}

function editerContact(etab, ancre) {
  const c = contactDe(etab);
  const pop = nouvellePop("pop-large");
  pop.innerHTML = `<b>Contact — ${esc(etab)}</b>
    <label>Nom (et fonction) <input id="c-nom" value="${esc(c.nom)}" placeholder="M. Dupont, directeur"></label>
    <label>Téléphone <input id="c-tel" value="${esc(c.tel)}" placeholder="05 56 00 00 00"></label>
    <label>Mail <input id="c-mail" type="email" value="${esc(c.email)}" placeholder="contact@etablissement.fr"></label>
    <div class="pop-btns"><button class="btn" id="c-ok">Enregistrer</button><button class="btn gris" id="c-annul">Annuler</button></div>`;
  placer(pop, ancre);
  const an = document.getElementById("c-annul"); if (an) an.addEventListener("click", fermerPop);
  const ok = document.getElementById("c-ok");
  if (ok) ok.addEventListener("click", async () => {
    const v = id => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
    const ids = ROWS.filter(r => norm(r.Etablissement) === norm(etab)).map(r => r.id);
    const champs = { Contact_nom: v("c-nom") || null, Contact_tel: v("c-tel") || null, Contact_email: nettoyerMail(v("c-mail")) || null };
    fermerPop();
    await bulkMaj(ids, champs);
  });
}

// Prépare dans la messagerie (Thunderbird…) le mail avec les liens des fiches, puis coche « Lien envoyé »
// Mail aux établissements : informations sur le référencement Parcoursup en apprentissage + liens vers la fiche en ligne
// (texte du SRAIO ; formule d'appel d'après le contact, année de rentrée calculée).
// Une seule source, deux rendus : texte simple pour le lien mailto (adresses en clair, « libellé <adresse> »)
// et HTML à copier-coller, où les liens sont posés sur les mots comme dans le texte d'origine.
// Blocs : ["p", texte] paragraphe · ["t", texte] rubrique « • » · ["li", texte] condition « – » · ["fiches"] liens des fiches ;
// liens dans le texte au format [libellé](adresse).
function formuleAppel(contactNom) {
  const c = String(contactNom || "").trim();
  return /^(mme|madame)\b/i.test(c) ? "Madame," : /^(m\.|mr\.?|monsieur)(\s|$)/i.test(c) ? "Monsieur," : "Madame, Monsieur,";
}
// Signature commune à tous les mails aux établissements
const SIGNATURE_SRAIO = [
  ["p", "Cordialement,"],
  ["p", "LE SERVICE REGIONAL ACADEMIQUE DE L’INFORMATION, DE L’ORIENTATION ET DE LA LUTTE CONTRE LE DECROCHAGE SCOLAIRE"],
  ["p", "5, rue Joseph de Carayon-Latour, CS 81499, 33060 BORDEAUX Cedex\nTél : 05 40 54 71 55\n[www.ac-bordeaux.fr](https://www.ac-bordeaux.fr)"],
];
function blocsMailFiche(contactNom) {
  const an = rentreeCible();
  return [
    ["p", formuleAppel(contactNom)],
    ["p", "Nous avons pris connaissance de votre courriel relatif à une demande de référencement sur la plateforme Parcoursup."],
    ["p", "Vous trouverez ci-dessous les éléments d'information qui seront nécessaires à ce référencement :"],
    ["t", "Les formations concernées :"],
    ["p", "Tout d'abord, sachez que l’affichage sur la plateforme Parcoursup des formations en apprentissage, directement accessibles après le baccalauréat, est cadré par le ministère de l’Enseignement supérieur et de la recherche."],
    ["p", "Les formations référencées sur Parcoursup s’engagent à respecter la Charte de la procédure nationale Parcoursup. Elle a pour objet de définir les règles de fonctionnement communes à l’ensemble des établissements de formation qui participent à la procédure nationale de préinscription Parcoursup. Ces règles de fonctionnement visent à garantir la liberté d’accès, la transparence, la non-discrimination, l’égalité de traitement des candidats et l’équité de la procédure de préinscription Parcoursup."],
    ["p", "Ceci implique notamment que les candidatures doivent être faites obligatoirement et exclusivement par Parcoursup, qu'il ne peut y avoir en aucun cas de tests de sélection ni d'exigences autres. Seul un entretien d’accompagnement à la recherche d’entreprise est envisageable, en sus du baccalauréat."],
    ["p", "Par ailleurs, seules les formations en apprentissage sont éligibles à Parcoursup, c’est-à-dire que les contrats de professionnalisation, la formation continue, la VAE, etc. ne peuvent pas être affichés sur Parcoursup."],
    ["t", "La demande de référencement :"],
    ["p", "Si vous proposez des formations en apprentissage et que vous souhaitez qu'elles soient référencées sur Parcoursup, certaines conditions sont nécessaires :"],
    ["li", "D’une part, c’est l’établissement où seront physiquement présents les apprentis qui doit être référencé afin qu’il n’y ait aucune ambiguïté."],
    ["li", "D’autre part, vos formations d’une durée de 2 ans pour les formations de niveau 5 et de 3 ans pour celles de niveau 6 doivent être affichées sur le catalogue national apprentissage, par le biais de Cap Métiers Nouvelle Aquitaine ([Carif-Oref](https://www.intercariforef.org/referencer-son-offre-de-formation)) selon le [process](https://catalogue-apprentissage.intercariforef.org/vademecum.pdf) indiqué sur le [catalogue des offres de formations en apprentissage](https://catalogue-apprentissage.intercariforef.org/)."],
    ["t", "Les règles de référencement :"],
    ["p", `Il faut également que les « dates de formations » soient à jour, c’est-à-dire que le démarrage des formations doit être calé sur le calendrier scolaire et démarrer en septembre et/ou octobre de l’année scolaire concernée. Pour une entrée en ${an} la formation doit donc débuter en septembre et/ou octobre ${an}. Cela suppose donc, si nécessaire, de mettre à jour ces informations via le catalogue du Carif-Oref.`],
    ["p", "En cas d’affichage, votre site Internet devra très clairement indiquer que pour les formations concernées par cet affichage, le recrutement par la voie de l’apprentissage se fait obligatoirement par Parcoursup car il ne peut en aucun cas y avoir de recrutement en parallèle, et ce quel que soit le profil du candidat car Parcoursup est ouvert à tous les profils (lycéens, en réorientation, non scolarisé, etc…)."],
    ["p", "Si vos formations concernent l'apprentissage et que les étapes préalables ont été réalisées, vous pouvez compléter la fiche de renseignement en ligne (une par formation) afin que nous puissions expertiser votre demande. Le nom de l'établissement et la formation y sont déjà renseignés :"],
    ["fiches"],
    ["p", "Nous vous souhaitons bonne réception de ces éléments."],
    ...SIGNATURE_SRAIO,
  ];
}
const LIEN_MD = /\[([^\]]+)\]\(([^)\s]+)\)/g;

function texteMailFiche(rows, contactNom, lien) { return texteBlocs(blocsMailFiche(contactNom), rows, lien); }
function htmlMailFiche(rows, contactNom, lien) { return htmlBlocs(blocsMailFiche(contactNom), rows, lien); }
function texteBlocs(blocs, rows, lien) {
  const t = x => x.replace(LIEN_MD, (m, l, u) => l === u.replace(/^https?:\/\//, "") ? l : `${l} <${u}>`);
  return blocs.map(([k, x]) =>
    k === "fiches" ? rows.map(r => "- " + r.Formation + " :\n  " + lien(r)).join("\n\n")
    : k === "t" ? "•  " + t(x) : k === "li" ? "   –  " + t(x) : t(x)).join("\n\n");
}

function htmlBlocs(blocs, rows, lien) {
  const h = x => esc(x).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, l, u) => `<a href="${u}">${l}</a>`).replace(/\n/g, "<br>");
  const out = [];
  for (const [k, x] of blocs) {
    if (k === "li") { if (out.length && out[out.length - 1].startsWith("<ul")) out[out.length - 1] = out[out.length - 1].replace("</ul>", `<li>${h(x)}</li></ul>`); else out.push(`<ul style="list-style-type:'–  '"><li>${h(x)}</li></ul>`); }
    else if (k === "fiches") out.push(`<ul>${rows.map(r => `<li>${esc(r.Formation)} : <a href="${esc(lien(r))}">compléter la fiche de renseignement</a></li>`).join("")}</ul>`);
    else out.push(`<p>${k === "t" ? "•&nbsp; " : ""}${h(x)}</p>`);
  }
  return `<div style="font-family:Arial,sans-serif;font-size:10pt">${out.join("\n")}</div>`;
}

// Copie le mail mis en forme (HTML + texte simple) : presse-papiers moderne si permis, sinon sélection d'une copie invisible
async function copierMailRiche(html, texte) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([texte], { type: "text/plain" }) })]);
    return true;
  } catch (e) { /* presse-papiers refusé dans le cadre Grist : on passe par une sélection */ }
  const div = Object.assign(document.createElement("div"), { innerHTML: html, contentEditable: "true" });
  Object.assign(div.style, { position: "fixed", left: "-9999px", top: "0" });
  document.body.appendChild(div);
  const sel = window.getSelection(), r = document.createRange();
  r.selectNodeContents(div); sel.removeAllRanges(); sel.addRange(r);
  let ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  sel.removeAllRanges(); div.remove();
  return ok;
}

// Circuit de validation interne : le mail préparé part d'abord vers l'adresse de validation, des agents en copie ;
// il est transmis à l'établissement une fois validé (son adresse est gardée dans le contact de l'établissement).
// Adresses enregistrées dans la table Parametres (colonnes Mail_validation, Mail_copie), pas dans le code (dépôt public).
const MAIL_VALIDATION = "saio@ac-bordeaux.fr";
// « Nom <a@b.fr>, c@d.fr; … » → « a@b.fr,c@d.fr » (sans doublon)
const listeAdresses = v => [...new Map((String(v || "").match(/[^\s<>,;"']+@[^\s<>,;"']+/g) || []).map(a => [a.toLowerCase(), a])).values()].join(",");
async function enregistrerAdressesMail(validation, copie) {
  const champs = {};
  if (validation !== (PARAM.Mail_validation || MAIL_VALIDATION)) champs.Mail_validation = validation;
  if (copie !== listeAdresses(PARAM.Mail_copie)) champs.Mail_copie = copie;
  if (!Object.keys(champs).length) return;
  Object.assign(PARAM, champs);
  if (DEMO) return;
  if (PARAM.id) await actions([["UpdateRecord", "Parametres", PARAM.id, champs]]);
  else await actions([["AddRecord", "Parametres", null, champs]]);
}

// Champs du circuit de validation, communs aux mails de fiche et de contrôle d'affichage
function champsValidation(email) {
  return `<label>Envoyer pour validation à <input id="m-valid" type="email" value="${esc(PARAM.Mail_validation || MAIL_VALIDATION)}"></label>
    <label>En copie <small>(adresses séparées par des virgules, gardées pour les envois suivants)</small>
      <input id="m-copie" value="${esc(listeAdresses(PARAM.Mail_copie).replace(/,/g, ", "))}" placeholder="prenom.nom@ac-bordeaux.fr, …"></label>
    <label>Adresse de l'établissement <small>(destinataire après validation, gardée comme contact)</small>
      <input id="m-email" type="email" value="${esc(email || "")}" placeholder="contact@etablissement.fr"></label>`;
}
// Ouvre le mail dans la messagerie, adressé pour validation (agents en copie), puis montre le mail mis en forme à copier.
// Rend l'adresse de l'établissement saisie.
async function ouvrirMailValidation(pop, titre, objet, corps, html) {
  const el = document.getElementById("m-email"), adr = el ? el.value.trim() : "";
  const valid = listeAdresses(document.getElementById("m-valid").value) || MAIL_VALIDATION, copie = listeAdresses(document.getElementById("m-copie").value);
  try { await enregistrerAdressesMail(valid, copie); } catch (e) { /* adresses non enregistrées : le mail part quand même */ }
  const a = document.createElement("a");
  a.href = "mailto:" + valid.split(",").map(encodeURIComponent).join(",") + "?" + (copie ? "cc=" + copie.split(",").map(encodeURIComponent).join(",") + "&" : "") +
    "subject=" + encodeURIComponent(objet) + "&body=" + encodeURIComponent(corps);
  a.target = "_blank"; a.rel = "noopener";
  document.body.appendChild(a); a.click(); a.remove();
  // le lien mailto ne transporte que du texte simple : le mail mis en forme (liens sur les mots) se copie ici et se colle dans le mail
  pop.innerHTML = `<b>Mail préparé — ${esc(titre)}</b>
    <p class="rien">Le mail s'est ouvert dans votre messagerie (pour validation à ${esc(valid)}${copie ? ", copie : " + esc(copie.replace(/,/g, ", ")) : ""}), avec les adresses des liens en clair. Pour avoir les liens cliquables sur les mots,
      copiez le mail mis en forme, puis dans le mail sélectionnez tout le texte (Ctrl+A) et collez (Ctrl+V).
      C'est aussi la solution si le mail est arrivé coupé.</p>
    <div class="apercu-mail">${html}</div>
    <div class="pop-btns"><button class="btn" id="m-copier">Copier le mail mis en forme</button><button class="btn gris" id="m-fermer">Fermer</button></div>`;
  const cp = document.getElementById("m-copier"), fe = document.getElementById("m-fermer");
  if (cp) cp.addEventListener("click", async () => { cp.textContent = (await copierMailRiche(html, corps)) ? "Copié ✓ — collez-le dans le mail" : "Copie impossible : sélectionnez l'aperçu et copiez-le"; });
  if (fe) fe.addEventListener("click", fermerPop);
  return adr;
}

function preparerMail(etab, idsChoisis, ancre) {
  const k = norm(etab);
  const candidats = ROWS.filter(r => norm(r.Etablissement) === k && !ficheDe(r) && !(r.Origine && !r.Mail_recu) && r.Publiee !== "Publiée" && !doublonDe(r).length && !estRefusee(r));
  const jamais = candidats.filter(r => !r.Lien_envoye);
  const choisis = new Set(idsChoisis && idsChoisis.length ? idsChoisis : (jamais.length ? jamais : candidats).map(r => r.id));
  const email = contactDe(etab).email;
  const pop = nouvellePop("pop-large");
  if (!DEMO && !PARAM.URL_formulaire) {
    pop.innerHTML = `<b>Envoyer la fiche — ${esc(etab)}</b><p class="rien">Le formulaire n'est pas encore publié : page « Formulaire fiche » → Publier,
      puis collez son adresse dans la page « Paramètres ». Les liens pré-remplis pourront alors être envoyés.</p>
      <div class="pop-btns"><button class="btn gris" id="m-date">J'ai déjà envoyé le lien autrement : noter la date</button></div>`;
    placer(pop, ancre);
    const d = document.getElementById("m-date");
    if (d) d.addEventListener("click", async () => { fermerPop(); await bulkMaj([...choisis], { Lien_envoye: aujourdhui() }); });
    return;
  }
  pop.innerHTML = `<b>Envoyer la fiche de renseignement — ${esc(etab)}</b>
    <p class="rien">Le mail part d'abord pour validation interne ; il est transmis à l'établissement une fois validé.</p>
    ${champsValidation(email)}
    <div><span class="rien">Formations à inclure (une fiche par formation, déjà pré-remplie) :</span>
      ${candidats.map(r => `<label class="case"><input type="checkbox" value="${r.id}" ${choisis.has(r.id) ? "checked" : ""}> ${esc(r.Formation)}${r.Lien_envoye ? ` <span class="rien">(déjà envoyée le ${dateCourte(r.Lien_envoye)})</span>` : ""}</label>`).join("")}</div>
    <div class="pop-btns"><button class="btn" id="m-ok">${ico("mail")} Préparer le mail</button><button class="btn gris" id="m-date">Déjà envoyé autrement : noter la date</button></div>
    <p class="rien">Le mail s'ouvre dans votre messagerie, prêt à partir : relisez-le et cliquez « Envoyer ». L'étape « Lien envoyé » est cochée à aujourd'hui ;
      si le mail est transmis à l'établissement plus tard (après validation), cliquez sur la case pour corriger la date.</p>`;
  placer(pop, ancre);
  const ids = () => [...pop.querySelectorAll("input[type=checkbox]:checked")].map(x => Number(x.value));
  const ok = document.getElementById("m-ok"), dt = document.getElementById("m-date");
  if (dt) dt.addEventListener("click", async () => { const l = ids(); fermerPop(); if (l.length) await bulkMaj(l, { Lien_envoye: aujourdhui() }); });
  if (ok) ok.addEventListener("click", async () => {
    const l = ids();
    if (!l.length) { avertir("Aucune formation cochée", "Cochez au moins une formation."); return; }
    const rows = l.map(id => ROWS.find(r => r.id === id));
    const lien = r => r.Lien_fiche || (PARAM.URL_formulaire || "") + "?Code=" + encodeURIComponent(r.Code || "");
    const objet = `Référencement Parcoursup en apprentissage - fiche de renseignement - ${etab}`;
    const adr = await ouvrirMailValidation(pop, etab, objet, texteMailFiche(rows, contactDe(etab).nom, lien), htmlMailFiche(rows, contactDe(etab).nom, lien));
    await bulkMaj(l, { Lien_envoye: aujourdhui(), ...(adr ? { Contact_email: nettoyerMail(adr) } : {}) });
  });
}

async function bulkMaj(ids, champs) {
  if (DEMO) { ROWS.forEach(r => { if (ids.includes(r.id)) Object.assign(r, champs); }); rendre(); return; }
  const cols = {};
  for (const k of Object.keys(champs)) cols[k] = ids.map(() => champs[k]);
  await actions([["BulkUpdateRecord", "Suivi", ids, cols]]);
  await charger();
}

// ------------------------------------------------------------------ consultation de la fiche

function voirFiche(id) {
  const r = ROWS.find(x => x.id === id);
  if (!r) return;
  const f = construire([r])[0].formations[0];
  const fi = f.fiche, c = f.cat;
  if (!fi) return;
  const ok = b => b ? `<span class="ok">✓</span>` : `<span class="ko">✗</span>`;
  const fermF = fermeturesPour({ noms: [fi.Organisme, r.Etablissement].filter(Boolean), uais: [fi.UAI_lieu, fi.UAI_formateur, fi.UAI_gestionnaire, c && c.UAI_validee], codes: [r.g_ta_cod] });
  const controles = [
    ["SIRET valide", siretValide(fi.Siret)],
    ["UAI lieu valide", uaiValide(fi.UAI_lieu)], ...(fi.UAI_formateur ? [["UAI formateur valide", uaiValide(fi.UAI_formateur)]] : []),
    ...(fi.UAI_gestionnaire ? [["UAI du siège valide", uaiValide(fi.UAI_gestionnaire)]] : []),
    ["Code postal dans l'académie (24, 33, 40, 47, 64)", ["24", "33", "40", "47", "64"].includes(String(fi.Code_postal || "").slice(0, 2))],
    ["Certifié Qualiopi (avec n°)", (fi.Certification || []).includes("Qualiopi") && !!fi.Num_Qualiopi],
    ["Référencée Carif-Oref (déclaré)", fi.Referencee_Carif_Oref === "Oui"],
    ["Attestation cochée", !!fi.Attestation],
    ...("Charte" in fi ? [["Charte Parcoursup lue (case cochée)", !!fi.Charte]] : []),
    ...(fi.Date_debut ? [[`Début de formation ${texteFenetre()}`, fi.Date_debut * 1000 >= fenetreRentree()[0] && fi.Date_debut * 1000 <= fenetreRentree()[1]]] : []),
    ...(fi.Date_debut && fi.Date_fin ? [["Date de fin après la date de début", fi.Date_fin > fi.Date_debut]] : []),
    ...(FERMETURES.length ? [["Aucune formation de cet organisme fermée sur Parcoursup", !fermF.length]] : []),
    ...("Fonction_signataire" in fi ? [["Signée par le chef d'établissement", /chef/i.test(String(fi.Fonction_signataire || ""))]] : []),
  ];
  const comp = c ? [
    ["SIRET", fi.Siret, c.Siret_formateur + (c._sg !== c._sf ? " / gest. " + c.Siret_gestionnaire : ""), !!siret14(fi.Siret) && [c._sf, c._sg].includes(siret14(fi.Siret))],
    // l'UAI formateur (InserJeunes) n'est plus demandé : on compare tous les UAI saisis à l'UAI validé de l'export
    ["UAI", [fi.UAI_lieu, fi.UAI_gestionnaire, fi.UAI_formateur].map(code).filter(Boolean).filter((u, i, t) => t.indexOf(u) === i).join(" / "), c.UAI_validee,
      [fi.UAI_lieu, fi.UAI_gestionnaire, fi.UAI_formateur].map(code).includes(c._uai)],
    ["Code RNCP", fi.Code_RNCP, c.Code_RNCP, chiffres(fi.Code_RNCP) === c._rncp],
    ["Code diplôme", fi.Code_diplome, c.Code_scolarite, code(fi.Code_diplome).padStart(8, "0") === c._cfd],
    ["Code postal", fi.Code_postal, c.CP, String(fi.Code_postal || "").slice(0, 5) === String(c.CP || "").slice(0, 5)],
    ["État du diplôme", "", c.Etat_diplome || "inconnu (réimporter l'export)", !/archiv/i.test(c.Etat_diplome || "")],
    ["Début de session", "début attendu " + texteFenetre(), texteRentree(c), rentreeOk(c) !== false],
  ] : null;
  const champ = (l, v) => `<div class="champ"><span>${esc(l)}</span><b>${esc(Array.isArray(v) ? v.filter(x => x !== "L").join(", ") : v === true ? "Oui" : v === false ? "Non" : v ?? "")}</b></div>`;
  const pop = nouvellePop("pop-fiche");
  pop.innerHTML = `<div class="fiche-tete"><b>Fiche de renseignement — ${esc(r.Formation)}</b><button class="btn gris petit" id="pop-fermer">Fermer</button></div>
    <p class="rien">${esc(fi.Organisme)} · reçue le ${fi.Recu_le ? new Date(fi.Recu_le * 1000).toLocaleString("fr-FR") : "?"} · code ${esc(fi.Code)}</p>
    <div class="fiche-grille">
      <div><h3>Organisme</h3>${champ("Nom", fi.Organisme)}${fi.Appellation ? champ("Appellation", fi.Appellation) : ""}${champ("SIRET", fi.Siret)}
        ${champ("Certification", fi.Certification)}${champ("N° Qualiopi", fi.Num_Qualiopi)}${champ("Autre certification", fi.Certification_autre)}</div>
      <div><h3>Formation</h3>${champ("Libellé", fi.Libelle_formation)}${champ("Référencée Carif-Oref", fi.Referencee_Carif_Oref)}
        ${champ("Statut", fi.Statut)}${champ("Nombre de places", fi.Places_mixite)}${champ("Durée", fi.Duree)}${champ("Précision durée", fi.Duree_precision)}${"Date_debut" in fi ? champ("Début", dateFiche(fi.Date_debut)) + champ("Fin", dateFiche(fi.Date_fin)) : ""}
        ${champ("Code diplôme", fi.Code_diplome)}${champ("Code RNCP", fi.Code_RNCP)}</div>
      <div><h3>Lieu et UAI</h3>${champ("UAI du lieu de formation", fi.UAI_lieu)}${fi.UAI_formateur ? champ("UAI formateur", fi.UAI_formateur) : ""}${fi.UAI_gestionnaire ? champ("UAI du siège", fi.UAI_gestionnaire) : ""}
        ${champ("Adresse", fi.Lieu_adresse)}${champ("Commune", fi.Commune)}${champ("Code postal", fi.Code_postal)}${champ("Demandeur (nom, tél., fonction)", fi.Signataire)}${"Fonction_signataire" in fi ? champ("Fonction", fi.Fonction_signataire) : ""}</div>
    </div>
    <h3>Contrôles automatiques</h3><ul class="controles">${controles.map(([l, b]) => `<li>${ok(b)} ${esc(l)}</li>`).join("")}</ul>
    ${fermF.length ? `<h3>Fermetures sur Parcoursup — vigilance</h3>${tableFermetures(fermF, true)}` : ""}
    <h3>Comparaison avec l'export Carif-Oref</h3>
    ${comp ? `<table class="comp"><tr><th></th><th>Fiche</th><th>Export Carif-Oref</th><th></th></tr>
      ${comp.map(([l, a, b, eg]) => `<tr><td>${esc(l)}</td><td>${esc(a)}</td><td>${esc(b)}</td><td>${ok(eg)}</td></tr>`).join("")}</table>
      <p class="rien">Formation trouvée : ${esc(c.Libelle_formation)} — ${esc(c.Formateur_RS)} (${esc(c.Ville)}) · catalogue général : ${esc(c.Statut_catalogue)}
        · <button class="btn-lien" data-lignes="${esc(c.Cle_ME)}">Lignes de l'export ▸</button>
        · <button class="btn-lien" id="fiche-rappro" title="Si la formation retrouvée n'est pas la bonne">changer la formation de l'export</button></p>
      ${(a => a.length ? `<p class="mention-export" title="${esc(conseilMemeExport(r, a))}">${ico("alerte")} Aussi rattachée à : ${esc(a.map(decrireCourt).join(", "))}</p>` : "")(autresRattaches(c.Cle_ME, r.id))}`
      : `<p class="rien">${CATALOGUE.length ? `Formation non trouvée dans l'export : vérifier les codes (SIRET, UAI, RNCP, code diplôme) ou la déclaration au Carif-Oref.
        <button class="btn-lien" id="fiche-rappro">Retrouver</button>` : "Aucun export Carif-Oref importé."}</p>`}
    <h3>Ma vérification</h3>
    <p class="rien">${c ? "UAI et RNCP sont cochés automatiquement à partir de l'export Carif-Oref ; cliquez ci-dessous seulement pour modifier." : "Formation non retrouvée dans l'export : vérification manuelle."}
      ${fi.UAI_lieu || fi.UAI_formateur ? `<button class="btn-lien" id="acce">Vérifier l'UAI ${esc(code(fi.UAI_lieu || fi.UAI_formateur))} dans ACCE ↗</button>` : ""}</p>
    <div class="pop-btns">
      <button class="btn ${r.UAI === "Conforme" ? "vert" : "gris"}" data-v="UAI|Conforme">UAI conforme</button>
      <button class="btn ${r.UAI === "À corriger" ? "rouge" : "gris"}" data-v="UAI|À corriger">UAI à corriger</button>
      <button class="btn ${r.RNCP === "Conforme" ? "vert" : "gris"}" data-v="RNCP|Conforme">RNCP conforme</button>
      <button class="btn ${r.RNCP === "À corriger" ? "rouge" : "gris"}" data-v="RNCP|À corriger">RNCP à corriger</button>
    </div>`;
  placer(pop, null);
  const fer = document.getElementById("pop-fermer"); if (fer) fer.addEventListener("click", fermerPop);
  const ba = document.getElementById("acce");
  if (ba) ba.addEventListener("click", async () => {
    const u = code(fi.UAI_lieu || fi.UAI_formateur);
    try { await navigator.clipboard.writeText(u); ba.textContent = `UAI ${u} copié : collez-le (Ctrl+V) dans la recherche ACCE ↗`; }
    catch (e) { ba.textContent = `Recherchez ${u} dans ACCE ↗`; }
    window.open("https://acce.depp.education.fr/acce_public/", "_blank", "noopener");
  });
  pop.querySelectorAll("[data-v]").forEach(b => b.addEventListener("click", async () => {
    const [col, v] = b.dataset.v.split("|"), champs = { [col]: v };
    await maj(id, champs);
    voirFiche(id);
  }));
  // lignes du fichier Excel de la formation retrouvée, et choix d'une autre formation de l'export
  pop.querySelectorAll("[data-lignes]").forEach(b => b.addEventListener("click", ev => { ev.stopPropagation(); basculerLignes(b); }));
  const fr = document.getElementById("fiche-rappro");
  if (fr) fr.addEventListener("click", ev => { ev.stopPropagation(); rapprocher(id); });
}

// ------------------------------------------------------------------ import de l'export Carif-Oref

const COLS_EXPORT = { "CLE MINISTERES EDUCATIFS": "Cle_ME", "Catalogue Général National": "Statut_catalogue", "Libelle_formation": "Libelle_formation",
  "Gestionnaire_RS": "Gestionnaire_RS", "Siret_gestionnaire": "Siret_gestionnaire", "Formateur_RS": "Formateur_RS", "Siret_formateur": "Siret_formateur",
  "UAI validée référentiel": "UAI_validee", "Code_RNCP": "Code_RNCP", "Code_scolarite": "Code_scolarite", "Annee_de_rentree": "Annee_de_rentree",
  "Adresse_de_formation": "Adresse_de_formation", "CP": "CP", "Ville": "Ville", "Ref_formation_Carif": "Ref_formation_Carif", "Date_MAJ": "Date_MAJ", "Etat_diplome": "Etat_diplome", "Diplome": "Diplome" };

function texteCellule(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  const s = String(v).trim();
  return s === "NULL" ? "" : s.replace(/^(\d+)\.0$/, "$1");
}

// Date de l'export (nombre Excel, jj/mm/aaaa ou aaaa-mm-jj) → « jj/mm/aaaa »
function dateExport(v) {
  if (typeof v === "number" && v > 20000) {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + d.getUTCFullYear();
  }
  const s = texteCellule(v), m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s), f = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  if (f) return f[1].padStart(2, "0") + "/" + f[2].padStart(2, "0") + "/" + f[3];
  return "";
}

// Clé d'une ligne de l'export : clé ministères éducatifs, sinon référence Carif
function cleExport(l) {
  const cle = texteCellule(l["CLE MINISTERES EDUCATIFS"]);
  return cle.includes("#") ? cle : "CARIF-" + texteCellule(l["Ref_formation_Carif"]);
}

function preparerExport(lignesBrutes) {
  const best = new Map(), annees = new Map(), debuts = new Map();
  for (const l of lignesBrutes) {
    if (texteCellule(l["Académie"]) !== ACADEMIE) continue;
    const cle = cleExport(l);
    const an = texteCellule(l["Annee_de_rentree"]);
    if (!annees.has(cle)) annees.set(cle, new Set());
    if (an) annees.get(cle).add(an);
    if (!debuts.has(cle)) debuts.set(cle, new Set());
    const dd = dateExport(l["Date_debut"]);
    if (dd) debuts.get(cle).add(dd);
    if (!best.has(cle) || an > texteCellule(best.get(cle)["Annee_de_rentree"])) best.set(cle, { ...l, "CLE MINISTERES EDUCATIFS": cle });
  }
  return [...best.entries()].map(([cle, l]) => {
    const o = {};
    for (const [src, dst] of Object.entries(COLS_EXPORT)) o[dst] = texteCellule(l[src]);
    if (typeof l["Date_MAJ"] === "number") o.Date_MAJ = dateExport(l["Date_MAJ"]);
    for (const k of ["Siret_gestionnaire", "Siret_formateur"]) if (/^\d+$/.test(o[k])) o[k] = o[k].padStart(14, "0");
    if (/^\d+$/.test(o.Code_scolarite)) o.Code_scolarite = o.Code_scolarite.padStart(8, "0");
    o.Annee_de_rentree = [...annees.get(cle)].sort().join(", ");
    const cleD = x => x.slice(6) + x.slice(3, 5) + x.slice(0, 2);
    o.Debuts_sessions = [...debuts.get(cle)].sort((a, b) => cleD(a).localeCompare(cleD(b))).join(", ");
    return o;
  });
}

// ------------------------------------------------------------------ lignes de l'export telles que dans le fichier Excel
// Le catalogue ne garde qu'une ligne résumée par formation. Toutes les lignes de l'académie (une par session, toutes colonnes)
// sont enregistrées à chaque import dans la table « Export_lignes » (une ligne par formation, lignes en JSON),
// lue seulement à la demande (bouton « Lignes de l'export »), jamais au chargement du widget.
const TABLE_LIGNES = "Export_lignes";
let LIGNES_EXPORT = new Map();   // Cle_ME → [{ colonne: valeur }] déjà lues

// Cellule de l'export en texte ; les dates (nombre Excel dans une colonne « Date… ») en jj/mm/aaaa
function valeurBrute(col, v) {
  if (typeof v === "number" && /date/i.test(col)) return dateExport(v) || texteCellule(v);
  return texteCellule(v);
}

// Lignes de l'académie regroupées par formation, cellules vides retirées, colonnes dans l'ordre du fichier
function lignesParCle(lignesBrutes) {
  const m = new Map();
  for (const l of lignesBrutes) {
    if (texteCellule(l["Académie"]) !== ACADEMIE) continue;
    const o = {};
    for (const [k, v] of Object.entries(l)) { const t = valeurBrute(k, v); if (t !== "") o[k] = t; }
    const cle = cleExport(l);
    if (!m.has(cle)) m.set(cle, []);
    m.get(cle).push(o);
  }
  return m;
}

// Remplace le contenu de la table Export_lignes (créée au premier import), par paquets d'environ 500 Ko
async function enregistrerLignes(m, info) {
  const tables = await grist.docApi.listTables();
  const acts = tables.includes(TABLE_LIGNES) ? [["RemoveTable", TABLE_LIGNES]] : [];
  acts.push(["AddTable", TABLE_LIGNES, [{ id: "Cle_ME", type: "Text" }, { id: "Lignes", type: "Text" }]]);
  await actions(acts);
  const e = [...m.entries()].map(([k, v]) => [k, JSON.stringify(v)]);
  let i = 0;
  while (i < e.length) {
    const p = [];
    for (let taille = 0; i < e.length && (!p.length || taille + e[i][1].length < 500000); i++) { p.push(e[i]); taille += e[i][1].length; }
    info(`Enregistrement des lignes de l'export… ${i} / ${e.length}`);
    await actions([["BulkAddRecord", TABLE_LIGNES, p.map(() => null), { Cle_ME: p.map(x => x[0]), Lignes: p.map(x => x[1]) }]]);
  }
}

// Lignes des formations demandées (dans l'ordre des clés) : mémoire, sinon lecture filtrée de la table par l'API Grist
async function lignesExport(cles) {
  const manque = cles.filter(k => !LIGNES_EXPORT.has(k));
  if (manque.length && !DEMO) {
    const tk = await grist.docApi.getAccessToken({ readOnly: true });
    const rep = await fetch(`${tk.baseUrl}/tables/${TABLE_LIGNES}/records?filter=${encodeURIComponent(JSON.stringify({ Cle_ME: manque }))}&auth=${encodeURIComponent(tk.token)}`);
    if (rep.status === 404) throw new Error("les lignes ne sont pas encore enregistrées : importez l'export une fois de plus");
    if (!rep.ok) throw new Error("lecture refusée (" + rep.status + ")");
    for (const x of (await rep.json()).records) { try { LIGNES_EXPORT.set(x.fields.Cle_ME, JSON.parse(x.fields.Lignes || "[]")); } catch (e) { /* ligne illisible */ } }
  }
  for (const k of manque) if (!LIGNES_EXPORT.has(k)) LIGNES_EXPORT.set(k, []);
  return cles.map(k => LIGNES_EXPORT.get(k));
}

// Lignes d'une formation, une colonne par ligne du fichier ; colonnes dont la valeur change d'une ligne à l'autre surlignées
function tableLignes(lignes) {
  if (!lignes.length) return `<p class="rien">Aucune ligne de l'export enregistrée pour cette formation : réimportez l'export.</p>`;
  const cols = [...new Set(lignes.flatMap(Object.keys))];
  const tete = (l, i) => `Ligne ${i + 1}` + (l.Date_debut ? ` · début ${esc(l.Date_debut)}` : l.Annee_de_rentree ? ` · rentrée ${esc(l.Annee_de_rentree)}` : "");
  return `<div class="lignes-export"><table class="comp lignes"><tr><th>Colonne de l'export</th>${lignes.map((l, i) => `<th>${tete(l, i)}</th>`).join("")}</tr>
    ${cols.map(k => `<tr class="${lignes.length > 1 && new Set(lignes.map(l => l[k] || "")).size > 1 ? "diff" : ""}"><td class="col">${esc(k)}</td>${lignes.map(l => `<td>${esc(l[k] || "")}</td>`).join("")}</tr>`).join("")}</table></div>`;
}

// Bouton « Lignes de l'export » : affiche ou masque les lignes sous la formation (ligne de tableau ou paragraphe)
async function basculerLignes(bouton) {
  const cle = bouton.dataset.lignes, hote = bouton.closest("tr") || bouton.closest(".carte-p") || bouton.closest("p");
  if (!hote) return;
  const suivant = hote.nextElementSibling;
  if (suivant && suivant.dataset.lignesDe === cle) { suivant.remove(); bouton.textContent = bouton.textContent.replace(/[▸▾]\s*$/, "▸"); return; }
  const zone = document.createElement(hote.tagName === "TR" ? "tr" : "div");
  zone.dataset.lignesDe = cle;
  const remplir = html => { zone.innerHTML = hote.tagName === "TR" ? `<td colspan="${hote.children.length}">${html}</td>` : html; };
  remplir(`<p class="rien">Lecture des lignes de l'export…</p>`);
  hote.after(zone);
  bouton.textContent = bouton.textContent.replace(/[▸▾]\s*$/, "▾");
  try { remplir(tableLignes((await lignesExport([cle]))[0])); }
  catch (e) { remplir(`<p class="rien">Lignes indisponibles : ${esc(e && e.message || e)}</p>`); }
}

// Télécharge en .xlsx les lignes de l'export des formations proposées, avec les colonnes du fichier d'origine
async function telechargerLignes(cles, nom) {
  const ls = (await lignesExport(cles)).flat();
  if (!ls.length) throw new Error("aucune ligne enregistrée : réimportez l'export");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ls), "Export");
  // lien de téléchargement fait main : celui de XLSX.writeFile remonte le clic jusqu'à la page, qui fermerait la fenêtre
  const url = URL.createObjectURL(new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const lien = Object.assign(document.createElement("a"), { href: url, download: nom });
  lien.addEventListener("click", ev => ev.stopPropagation());
  document.body.appendChild(lien); lien.click(); lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Page de partage CAP Métiers où l'export Apprentissage est toujours déposé (modifiable dans Paramètres : colonne URL_export)
const URL_EXPORT = "https://cirrus.cap-metiers.pro/s/fTkMqHbXYGertCs";
function urlExport() { return String(PARAM.URL_export || URL_EXPORT).replace(/\/+$/, ""); }

// Bouton « Importer l'export » : on tente de récupérer le fichier directement sur la page CAP Métiers ;
// si le navigateur ou le réseau le bloque, on propose d'ouvrir la page puis de choisir le fichier téléchargé.
// Le navigateur ne peut pas lire directement la page CAP Métiers : on l'ouvre dans un nouvel onglet,
// l'utilisateur y télécharge le dernier export puis le choisit (ou le glisse) dans l'outil.
function importerDepuisCapMetiers() {
  window.open(urlExport(), "_blank", "noopener");
  const ban = document.getElementById("bandeaux");
  if (ban) ban.innerHTML = `<div class="banner import-guide">La page CAP Métiers s'est ouverte dans un nouvel onglet : téléchargez le dernier export,
    puis <button class="btn petit" id="choisir-export">Choisir le fichier téléchargé</button> ou glissez-le sur cette page.
    <button class="btn-lien gris" id="annuler-import">annuler</button></div>`;
  const b = document.getElementById("choisir-export"), fic = document.getElementById("fichier-export"), an = document.getElementById("annuler-import");
  if (b && fic) b.addEventListener("click", ev => { ev.stopPropagation(); fic.click(); });
  if (an) an.addEventListener("click", ev => { ev.stopPropagation(); if (ban) ban.innerHTML = ""; rendre(); });
}

// fichier : File (choisi à la main) ou ArrayBuffer (téléchargé). silencieux : renvoie false sans message si ce n'est pas un export lisible.
async function importerExport(fichier, silencieux) {
  const ban = document.getElementById("bandeaux");
  const info = t => { if (ban) ban.innerHTML = `<div class="banner">${esc(t)}</div>`; };
  try {
    info("Lecture de l'export…");
    const wb = XLSX.read(fichier instanceof ArrayBuffer ? fichier : await fichier.arrayBuffer(), { type: "array" });
    // le même bouton (ou le glisser-déposer) accepte aussi le fichier des formations fermées sur Parcoursup
    const ferm = enteteFermetures(wb.Sheets[wb.SheetNames[0]]);
    if (ferm) return await importerFermetures(ferm, info);
    const brut = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
    const rows = preparerExport(brut);
    if (!rows.length) { if (silencieux) return false; info("Aucune formation de l'académie de " + ACADEMIE + " dans ce fichier : est-ce bien l'export Apprentissage ?"); return false; }
    LIGNES_EXPORT = lignesParCle(brut);
    if (DEMO) { RAPPRO_FAIT = false; CATALOGUE = rows; INDEX = null; await rapprocherAuto(); rendre(); return true; }
    info(`Import de ${rows.length} formations…`);
    // pendant l'import, aucun rechargement : le rapprochement automatique ne doit jamais voir un export à moitié importé
    IMPORT_EN_COURS = true;
    try {
      const anciens = CATALOGUE.map(c => c.id), nouveaux = [];
      // le nouvel export est ajouté d'abord, par paquets (un seul envoi de 3 000 lignes peut dépasser la taille admise) ;
      // l'ancien n'est retiré qu'une fois tout ajouté : en cas d'échec, on retire ce qui a été ajouté et l'ancien reste
      try {
        for (let i = 0; i < rows.length; i += 500) {
          const paquet = rows.slice(i, i + 500), cols = {};
          for (const k of Object.keys(paquet[0])) cols[k] = paquet.map(x => x[k]);
          info(`Import de ${rows.length} formations… ${Math.min(i + 500, rows.length)}`);
          const rep = await actions([["BulkAddRecord", "Catalogue", paquet.map(() => null), cols]]);
          nouveaux.push(...((rep && rep.retValues && rep.retValues[0]) || []));
        }
      } catch (e) {
        if (nouveaux.length) await actions([["BulkRemoveRecord", "Catalogue", nouveaux]]).catch(() => null);
        throw new Error("import interrompu, l'export précédent est conservé (" + (e && e.message || e) + ")");
      }
      if (anciens.length) await actions([["BulkRemoveRecord", "Catalogue", anciens]]);
      RAPPRO_FAIT = false;
      try { await enregistrerLignes(LIGNES_EXPORT, info); }
      catch (e) { console.warn("lignes de l'export non enregistrées", e); }   // le catalogue reste utilisable
    } finally { IMPORT_EN_COURS = false; }
    await charger();
    return true;
  } catch (e) {
    if (silencieux) return false;
    info("Échec de l'import : " + (e && e.message || e));
    return false;
  }
}

// ------------------------------------------------------------------ chargement

// Un seul chargement à la fois (une demande pendant un chargement le relance une fois à la fin), aucun pendant un import
let CHARGEMENT = null, RELANCE = false, IMPORT_EN_COURS = false;
async function charger() {
  if (IMPORT_EN_COURS) return;
  if (CHARGEMENT) { RELANCE = true; return CHARGEMENT; }
  CHARGEMENT = chargerUneFois();
  try { await CHARGEMENT; } finally { CHARGEMENT = null; }
  if (RELANCE) { RELANCE = false; return charger(); }
}
async function chargerUneFois() {
  try {
    const [s, f, c, p, af, nt0, fe] = await Promise.all(["Suivi", "Fiches", "Catalogue", "Parametres", "Affichage", "Notes", TABLE_FERMETURES].map(t => grist.docApi.fetchTable(t).catch(() => null)));
    const nt = await preparerNotes(nt0).catch(() => null);
    if (!s) throw new Error("table « Suivi » introuvable ou accès refusé");
    const manquantes = [["Contact_nom", "Contact (nom)"], ["Contact_tel", "Contact (téléphone)"], ["Contact_email", "Contact (mail)"],
      ["Motif_UAI", "Correction UAI demandée"], ["Motif_RNCP", "Correction RNCP demandée"], ["Cle_carif", "Formation de l'export (clé)"], ["Lien_site", "Site de la formation"],
      ["Deja_ouverte", "Déjà ouverte : OUI = vérifiée, NON = ce n'est pas la même"], ["Decision", "Décision du SAIO (Non publiable)"], ["Motif_decision", "Motif de la décision"]]
      .filter(([c]) => !(c in s));
    if (manquantes.length) {
      await grist.docApi.applyUserActions(manquantes.map(([c, l]) => ["AddColumn", "Suivi", c, { type: "Text", label: l, isFormula: false }]));
      for (const [c] of manquantes) s[c] = s.id.map(() => null);
    }
    if (!("Decision_le" in s)) {
      await grist.docApi.applyUserActions([["AddColumn", "Suivi", "Decision_le", { type: "Date", label: "Décision le", isFormula: false }]]);
      s.Decision_le = s.id.map(() => null);
    }
    const manquantesC = c ? ["Etat_diplome", "Debuts_sessions", "Diplome"].filter(k => !(k in c)) : [];
    if (manquantesC.length) {
      await grist.docApi.applyUserActions(manquantesC.map(k => ["AddColumn", "Catalogue", k, { type: "Text", label: k, isFormula: false }]));
      for (const k of manquantesC) c[k] = c.id.map(() => null);
    }
    const manquantesP = p ? [["Mail_validation", "Mail : envoi pour validation à"], ["Mail_copie", "Mail : en copie"]].filter(([k]) => !(k in p)) : [];
    if (manquantesP.length) {
      await grist.docApi.applyUserActions(manquantesP.map(([k, l]) => ["AddColumn", "Parametres", k, { type: "Text", label: l, isFormula: false }]));
      for (const [k] of manquantesP) p[k] = p.id.map(() => null);
    }
    if (fe && !("Campagne" in fe)) {
      await grist.docApi.applyUserActions([["AddColumn", TABLE_FERMETURES, "Campagne", { type: "Text", label: "Campagne", isFormula: false }]]);
      fe.Campagne = fe.id.map(() => null);
    }
    if (af && !("Mail_envoye_le" in af)) {
      await grist.docApi.applyUserActions([["AddColumn", "Affichage", "Mail_envoye_le", { type: "Date", label: "Mail envoyé le", isFormula: false }]]);
      af.Mail_envoye_le = af.id.map(() => null);
    }
    ROWS = lignes(s); FICHES = lignes(f); CATALOGUE = lignes(c); PARAM = lignes(p)[0] || {}; AFFICHAGE = lignes(af); NOTES = lignes(nt); FERMETURES = lignes(fe); INDEX = null; DEMO = false; GEN++;
  } catch (e) {
    const ban = document.getElementById("bandeaux");
    if (ban) ban.innerHTML = `<div class="banner" style="background:var(--red-bg);color:var(--red)">Impossible de lire le document (${esc(e && e.message || e)}).
      Vérifiez que le widget a l'« Accès complet au document » (panneau de droite, onglet « Personnalisée »).</div>`;
    return;
  }
  try { if (await rapprocherAuto()) { RELANCE = true; return; } } catch (e) { /* rapprochement automatique non bloquant */ }
  if (!LIENS_FAITS) { LIENS_FAITS = true; if (await completerLiensSites()) { RELANCE = true; return; } }
  if (!REPRISE_FAITE) { REPRISE_FAITE = true; try { if (await reprendreCommentaires()) { RELANCE = true; return; } } catch (e) { /* reprise non bloquante */ } }
  rendre();
}

function demo() {
  DEMO = true;
  const j = s => Date.UTC(2026, Number(s.slice(3, 5)) - 1, Number(s.slice(0, 2))) / 1000;
  ROWS = [
    { id: 1, Code: "F-0001", Etablissement: "TALIS", Contact_nom: "Mme Martin, directrice", Contact_tel: "05 56 00 00 00", Contact_email: "s.martin@talis.fr", Formation: "BTS MCO", Lieu: "TALIS Bordeaux", Mail_recu: j("10/10"), Lien_envoye: j("12/10"), UAI: "Conforme", RNCP: "Conforme", Publiee: "Publiée", Publiee_le: j("28/10") },
    { id: 2, Code: "F-0002", Etablissement: "TALIS", Formation: "BTS Communication", Lieu: "TALIS Bordeaux", Mail_recu: j("10/10"), Lien_envoye: j("12/10") },
    { id: 3, Code: "F-0003", Etablissement: "TALIS", Formation: "BTS NDRC", Lieu: "TALIS Bordeaux", Mail_recu: j("10/10"), Lien_envoye: j("12/10") },
    { id: 4, Code: "F-0004", Etablissement: "CAMPUS DU LAC", Formation: "BTS GPME", Mail_recu: j("29/10") },
    // exemple à montrer : établissement dont une formation a été fermée sur Parcoursup l'an dernier, qui demande une nouvelle ouverture
    { id: 6, Code: "F-0006", Etablissement: "CFA EXEMPLE DES METIERS", Contact_nom: "M. Durand, directeur", Contact_tel: "05 57 00 00 00", Contact_email: "contact@cfa-exemple.fr",
      Formation: "BTS Gestion des transports et logistique associée - en apprentissage", Lieu: "CFA Exemple Mérignac", Mail_recu: j("03/11"), Lien_envoye: j("04/11") },
    { id: 7, Code: "F-0007", Etablissement: "TALIS", Formation: "BTS Communication - en apprentissage", Lieu: "TALIS Bordeaux", Publiee: "Publiée", Origine: "Tableau initial", g_ta_cod: "34501" },
    { id: 5, Code: "F-0005", Etablissement: "PIGIER", Formation: "BTS GPME - en apprentissage", Lieu: "PIGIER BORDEAUX (33)", Publiee: "Publiée", Origine: "Tableau initial", g_ta_cod: "34388" },
  ];
  FICHES = [
    { id: 3, Code: "F-0006", Organisme: "CFA EXEMPLE DES METIERS", Siret: "99999900000014", Libelle_formation: "BTS Gestion des transports et logistique associée", Code_RNCP: "RNCP00001", Code_diplome: "32031100",
      UAI_lieu: "0339871A", UAI_gestionnaire: "0339871A", Code_postal: "33700", Commune: "Mérignac", Certification: ["L", "Qualiopi"], Num_Qualiopi: "Q-6", Referencee_Carif_Oref: "Oui",
      Statut: "Groupe autonome", Duree: "2 ans", Attestation: true, Charte: true, Places_mixite: "15", Date_debut: Date.UTC(2027, 8, 13) / 1000, Date_fin: Date.UTC(2029, 5, 29) / 1000,
      Signataire: "P. Durand, 05 57 00 00 00, directeur", Recu_le: j("12/11") },
    { id: 1, Code: "F-0001", Organisme: "TALIS", Siret: "33851631300099", Libelle_formation: "BTS MCO", Code_RNCP: "RNCP38362", Code_diplome: "32031213", UAI_lieu: "0333460G", UAI_formateur: "0333460G", UAI_gestionnaire: "0333460G", Code_postal: "33000", Commune: "Bordeaux", Certification: ["L", "Qualiopi"], Num_Qualiopi: "Q-1", Referencee_Carif_Oref: "Oui", Statut: "Groupe autonome", Duree: "2 ans", Attestation: true, Charte: true, Places_mixite: "24", Date_debut: Date.UTC(2027, 8, 6) / 1000, Date_fin: Date.UTC(2029, 5, 30) / 1000, Signataire: "S. Martin, 05 56 00 00 00, directrice", Recu_le: j("15/10") },
    { id: 2, Code: "F-0003", Organisme: "TALIS", Siret: "33851631300099", Libelle_formation: "BTS NDRC", Code_RNCP: "38368", Code_diplome: "32031212", UAI_lieu: "0333460G", UAI_formateur: "0333233K", UAI_gestionnaire: "0333460G", Code_postal: "33000", Commune: "Bordeaux", Certification: ["L", "Qualiopi"], Num_Qualiopi: "", Referencee_Carif_Oref: "Oui", Statut: "Groupe autonome", Duree: "2 ans", Attestation: true, Charte: false, Places_mixite: "12", Date_debut: Date.UTC(2027, 0, 11) / 1000, Date_fin: Date.UTC(2026, 11, 18) / 1000, Signataire: "S. Martin, 05 56 00 00 00, directrice", Recu_le: j("16/10") },
  ];
  CATALOGUE = [
    { Cle_ME: "x3", Statut_catalogue: "Publiée", Libelle_formation: "BTS Gestion des transports et logistique associée", Formateur_RS: "CFA EXEMPLE DES METIERS", Siret_formateur: "99999900000014", Siret_gestionnaire: "99999900000014", UAI_validee: "0339871A", Code_RNCP: "00001", Code_scolarite: "32031100", CP: "33700", Ville: "Mérignac", Date_MAJ: "02/11/2026", Etat_diplome: "Diplôme en cours de validité", Annee_de_rentree: "2027", Debuts_sessions: "13/09/2027" },
    { Cle_ME: "x1", Statut_catalogue: "Publiée", Libelle_formation: "BTS Management Commercial Opérationnel", Formateur_RS: "TALIS BORDEAUX", Siret_formateur: "33851631300099", Siret_gestionnaire: "33851631300099", UAI_validee: "0333460G", Code_RNCP: "38362", Code_scolarite: "32031213", CP: "33000", Ville: "Bordeaux", Date_MAJ: "02/11/2026", Etat_diplome: "Diplôme en cours de validité", Annee_de_rentree: "2026, 2027", Debuts_sessions: "01/09/2026, 06/09/2027" },
    { Cle_ME: "x2", Statut_catalogue: "Publiée", Libelle_formation: "BTS Négociation et digitalisation de la relation client", Formateur_RS: "TALIS BORDEAUX", Siret_formateur: "33851631300099", Siret_gestionnaire: "33851631300099", UAI_validee: "0333460G", Code_RNCP: "38368", Code_scolarite: "32031212", CP: "33000", Ville: "Bordeaux", Date_MAJ: "02/11/2026", Etat_diplome: "Diplôme en état archivé", Annee_de_rentree: "2025, 2026", Debuts_sessions: "02/09/2025, 07/09/2026" },
  ];
  // lignes de l'export fictives : une par session, avec les colonnes d'origine du fichier
  const inverse = Object.fromEntries(Object.entries(COLS_EXPORT).map(([a, b]) => [b, a]));
  LIGNES_EXPORT = new Map(CATALOGUE.map(c => [c.Cle_ME, debutsSessions(c).map(d => {
    const o = { "Académie": ACADEMIE };
    for (const [k, v] of Object.entries(c)) if (inverse[k] && k !== "Annee_de_rentree" && v) o[inverse[k]] = v;
    return { ...o, Annee_de_rentree: d.txt.slice(6), Date_debut: d.txt, Date_fin: "30/06/" + (Number(d.txt.slice(6)) + 2), Duree: "24 mois", Rythme: "2 jours en centre / 3 jours en entreprise" };
  })]));
  FERMETURES = [
    { id: 1, UAI: "0333460G", Etablissement: "TALIS BORDEAUX", Formation: "BTS Support à l'action managériale - en apprentissage", Code_formation: "40001", Remarque: "Paramétrage non validé", Campagne: "2025" },
    { id: 3, UAI: "0339871A", Etablissement: "CFA EXEMPLE DES METIERS (Mérignac - 33)", Formation: "BTS Commerce international - en apprentissage", Code_formation: "99001",
      Remarque: "Paramétrage non validé, signalements de candidats", Campagne: "2026" },
    { id: 2, UAI: "0331234A", Etablissement: "PIGIER BORDEAUX", Formation: "BTS GPME - en apprentissage", Code_formation: "34388", Remarque: "Signalement candidat via la rubrique contact", Campagne: "2026" },
  ];
  PARAM = { URL_formulaire: "https://exemple/forms/abc" };
  ROWS.forEach(r => { r.Lien_fiche = PARAM.URL_formulaire + "?Code=" + r.Code; });
  ROWS.filter(r => r.Publiee === "Publiée" || r.Origine).forEach(r => { r.Lien_site = r.Lien_site || "https://www.exemple-etablissement.fr/formations"; });
  AFFICHAGE = [{ id: 1, Formation: 1, Mention_exclusivite_PS: "Oui", Mention_hors_PS: "Non", Pieces_non_necessaires: "Non", Entretien_admission: "Oui",
    Formation_identique_initiale: "Non", Commentaire: "", Date_controle: j("21/10") }];
  NOTES = [{ id: 1, Formation: 2, Date: j("25/10"), Texte: "Appel de Mme Martin : la fiche sera remplie après les vacances.", Auteur: "B. Mauneau" },
    { id: 2, Formation: 6, Date: j("12/11"), Texte: "Vigilance : leur BTS Commerce international a été fermé sur Parcoursup l'an dernier. Vérifier le paramétrage avec M. Durand avant de publier.", Auteur: "B. Mauneau" }];
  INDEX = null;
  rendre();
}

if (typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => {
    const q = document.getElementById("q");
    if (q) q.addEventListener("input", e => { recherche = e.target.value; rendre(); });
    const nouv = document.getElementById("nouveau");
    if (nouv) nouv.addEventListener("click", ev => { ev.stopPropagation(); ouvrirAjout(""); });
    const pdf = document.getElementById("export-pdf");
    if (pdf) pdf.addEventListener("click", ev => { ev.stopPropagation(); exporterPdf(); });
    const bf = document.getElementById("voir-fermetures");
    if (bf) bf.addEventListener("click", ev => { ev.stopPropagation(); ouvrirToutesFermetures(bf); });
    const imp = document.getElementById("importer"), fic = document.getElementById("fichier-export");
    if (imp && fic) {
      imp.addEventListener("click", ev => { ev.stopPropagation(); importerDepuisCapMetiers(); });
      fic.addEventListener("change", () => { if (fic.files && fic.files[0]) importerExport(fic.files[0]); fic.value = ""; });
    }
    // glisser-déposer l'export n'importe où sur la page
    document.addEventListener("dragover", ev => { if (ev.dataTransfer && [...ev.dataTransfer.types].includes("Files")) { ev.preventDefault(); document.body.classList.add("depot"); } });
    document.addEventListener("dragleave", ev => { if (!ev.relatedTarget) document.body.classList.remove("depot"); });
    document.addEventListener("drop", ev => {
      document.body.classList.remove("depot");
      const f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (!f) return;
      ev.preventDefault();
      if (/\.(xlsb|xlsx|xls|csv)$/i.test(f.name)) importerExport(f);
    });
    // un clic à côté ferme les menus ; les fenêtres (fond assombri) se ferment par leur bouton, ✕ ou Échap (ui.js)
    document.addEventListener("click", () => { if (!fenetreOuverte()) fermerPop(); });

    if (window.grist && window.self !== window.top) {
      grist.ready({ requiredAccess: "full" });
      let t = null;
      // changement signalé par Grist : ignoré juste après une écriture du widget (qui recharge déjà de lui-même)
      grist.onRecords(() => { if (Date.now() - DERNIERE_ECRITURE < 2000) return; clearTimeout(t); t = setTimeout(charger, 200); });
      charger();
      // relecture régulière (modifications faites par les collègues), sauf pendant une saisie : le champ serait redessiné
      const occupe = () => { const a = document.activeElement; return !!a && a.id !== "q" && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName); };
      setInterval(() => { if (!occupe()) charger(); }, 60000);
    } else {
      demo();
    }
  });
}

if (typeof module !== "undefined") module.exports = { construire, analyser, preparerExport, trouverCatalogue };
