// Règles de comparaison communes au widget (index.html) et au module Thunderbird (thunderbird/, copié dans le paquet
// par thunderbird/construire.sh) : une correction faite ici vaut pour les deux.
// Mots d'un intitulé, abréviations, nom « collé » d'un organisme, « déjà ouverte », année de campagne.

// Campagne Parcoursup en cours : de septembre N à août N+1 on prépare la rentrée N+1
function rentreeCible() { const d = new Date(); return d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear(); }

const MOTS_VIDES = new Set("de du des la le les et en a l d au aux pour par sur dans bts formation formations professionnelle professionnel services production agricole titre apprentissage alternance contrat bac specialite option campus diplome niveau ecole ecoles management commerce cfa site".split(" "));
// Abréviations courantes des intitulés, remplacées par leurs mots : « BTS GTLA » retrouve « Gestion des transports et logistique associée »
const ABREVIATIONS = { mco: "management commercial operationnel", ndrc: "negociation digitalisation relation client", gpme: "gestion pme",
  pme: "petite moyenne entreprise", sam: "support action manageriale", gtla: "gestion transports logistique associee", cg: "comptabilite gestion",
  sio: "services informatiques organisations", ci: "commerce international", ciel: "cybersecurite informatique reseaux electronique",
  mhr: "management hotellerie restauration", esf: "economie sociale familiale", sp3s: "services prestations secteurs sanitaire social",
  muc: "management unites commerciales", tp: "titre professionnel", crsa: "conception realisation systemes automatiques",
  cira: "controle industriel regulation automatique", mspc: "maintenance systemes production connectes", pim: "professions immobilieres" };
const developper = m => ABREVIATIONS[m] ? ABREVIATIONS[m].split(" ").flatMap(developper) : [m];
const sansAccents = t => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Mots utiles (3 lettres et plus, sans mots vides, abréviations développées)
function jetons(...txt) {
  return new Set(sansAccents(txt.join(" ")).split(/[^a-z0-9]+/).flatMap(developper).filter(t => t.length > 2 && !MOTS_VIDES.has(t)));
}
// nom « collé » : « NO SCHOOL » et « NOSCHOOL » donnent tous deux « noschool »
const colle = s => sansAccents(s).replace(/[^a-z0-9]+/g, "");
// part des mots de a présents dans b
const part = (a, b) => { if (!a.size) return 0; let n = 0; for (const t of a) if (b.has(t)) n++; return n / a.size; };
// intitulé sans la précision de site finale (« … (AFTRAL Périgueux) - en apprentissage »)
const titreSansSite = t => String(t || "").replace(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i, "");
// même organisme : noms collés de 4 lettres au moins, l'un contenant l'autre
const memeOrganisme = (a, b) => { const x = colle(a), y = colle(b); return x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x)); };
// même formation : tous les mots utiles demandés dans l'intitulé, et au moins la moitié des siens dans la demande
const memeIntitule = (demande, autre) => { const q = jetons(titreSansSite(demande)), t = jetons(titreSansSite(autre)); return q.size > 0 && part(q, t) === 1 && part(t, q) >= 0.5; };
// Année scolaire de la campagne où la formation a été ouverte : d'après sa date de publication, sinon la campagne précédente
// (pour la rentrée 2027, les formations déjà ouvertes l'ont été en 2025-2026)
function anneeOuverture(h) {
  if (h && h.Publiee_le) { const d = new Date(h.Publiee_le * 1000), a = d.getUTCFullYear() - (d.getUTCMonth() >= 8 ? 0 : 1); return `${a}-${a + 1}`; }
  return `${rentreeCible() - 2}-${rentreeCible() - 1}`;
}

if (typeof module !== "undefined") module.exports = { rentreeCible, jetons, colle, part, titreSansSite, memeOrganisme, memeIntitule, anneeOuverture };
