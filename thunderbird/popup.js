// Fenêtre du bouton « Ajouter au suivi » (fenêtre séparée, qui reste ouverte quand on clique dans le mail) : lit le mail affiché, pré-remplit la demande, l'envoie dans la table Suivi de Grist.

const zone = document.getElementById("zone");
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const GENERIQUES = /^(gmail|yahoo|hotmail|outlook|orange|free|wanadoo|laposte|sfr|live|icloud|ac-[a-z-]+)\./;
const msg = (classe, html) => `<div class="msg ${classe}">${html}</div>`;

function texteDuMail(partie) {
  let plain = "", html = "";
  (function parcourir(p) {
    if (!p) return;
    const t = String(p.contentType || "").toLowerCase();
    if (t === "text/plain" && p.body && !plain) plain = p.body;
    else if (t === "text/html" && p.body && !html) html = p.body;
    (p.parts || []).forEach(parcourir);
  })(partie);
  return { plain, html };
}

async function mailAffiche() {
  // fenêtre séparée : le mail est désigné par son identifiant, transmis par le bouton (background.js)
  const id = Number(new URLSearchParams(location.search).get("message"));
  if (id) {
    const [entete, complet] = await Promise.all([browser.messages.get(id), browser.messages.getFull(id)]);
    return { entete, ...texteDuMail(complet) };
  }
  const [onglet] = await browser.tabs.query({ active: true, currentWindow: true });
  let m = null;
  if (browser.messageDisplay.getDisplayedMessages) {
    const r = await browser.messageDisplay.getDisplayedMessages(onglet.id);
    m = Array.isArray(r) ? r[0] : (r && r.messages ? r.messages[0] : null);
  }
  if (!m && browser.messageDisplay.getDisplayedMessage) m = await browser.messageDisplay.getDisplayedMessage(onglet.id);
  if (!m) throw new Error("aucun mail affiché");
  const complet = await browser.messages.getFull(m.id);
  return { entete: m, ...texteDuMail(complet) };
}

function dateIso(d) {
  const x = new Date(d || Date.now());
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

// Retrouve l'établissement déjà suivi : même mail de contact, sinon même domaine, sinon même nom
function etablissementConnu(lignes, mail, devine) {
  const avec = lignes.filter(l => l.Etablissement);
  if (mail) {
    const exact = avec.find(l => String(l.Contact_email || "").toLowerCase() === mail);
    if (exact) return exact.Etablissement;
    const dom = mail.split("@")[1] || "";
    if (dom && !GENERIQUES.test(dom)) {
      const meme = avec.find(l => String(l.Contact_email || "").toLowerCase().endsWith("@" + dom));
      if (meme) return meme.Etablissement;
    }
  }
  const n = norm(devine);
  if (n.length >= 4) {
    const m = avec.find(l => norm(l.Etablissement) === n) || avec.find(l => norm(l.Etablissement).includes(n) || n.includes(norm(l.Etablissement)));
    if (m) return m.Etablissement;
  }
  return "";
}

// Mêmes signalements que la fenêtre « + Nouvelle demande » de l'outil (mêmes règles que suivi.js et fermetures.js) :
// formation déjà ouverte pour cet établissement (lignes « Origine » sans mail reçu) et fermetures passées sur Parcoursup.
const MOTS_VIDES = new Set("de du des la le les et en a l d au aux pour par sur dans bts formation formations professionnelle professionnel services production agricole titre apprentissage alternance contrat bac specialite option campus diplome niveau ecole ecoles management commerce cfa site".split(" "));
const sansAccents = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ABREVIATIONS = { mco: "management commercial operationnel", ndrc: "negociation digitalisation relation client", gpme: "gestion pme",
  pme: "petite moyenne entreprise", sam: "support action manageriale", gtla: "gestion transports logistique associee", cg: "comptabilite gestion",
  sio: "services informatiques organisations", ci: "commerce international", ciel: "cybersecurite informatique reseaux electronique",
  mhr: "management hotellerie restauration", esf: "economie sociale familiale", sp3s: "services prestations secteurs sanitaire social",
  muc: "management unites commerciales", tp: "titre professionnel", crsa: "conception realisation systemes automatiques",
  cira: "controle industriel regulation automatique", mspc: "maintenance systemes production connectes", pim: "professions immobilieres" };
const developper = m => ABREVIATIONS[m] ? ABREVIATIONS[m].split(" ").flatMap(developper) : [m];
const jetons = t => new Set(sansAccents(t).split(/[^a-z0-9]+/).flatMap(developper).filter(x => x.length > 2 && !MOTS_VIDES.has(x)));
const colle = t => sansAccents(t).replace(/[^a-z0-9]+/g, "");
const titreSansSite = t => String(t || "").replace(/\(([^)]*)\)\s*(- en apprentissage)?\s*$/i, "");
const part = (a, b) => { if (!a.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / a.size; };
const memeOrganisme = (a, b) => { const x = colle(a), y = colle(b); return x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x)); };
function dejaOuverte(lignes, etab, formation) {
  const q = jetons(titreSansSite(formation));
  if (!q.size) return null;
  return lignes.find(l => l.Origine && !l.Mail_recu && memeOrganisme(l.Etablissement, etab)
    && (t => part(q, t) === 1 && part(t, q) >= 0.5)(jetons(titreSansSite(l.Formation)))) || null;
}
// demande du même établissement déjà jugée non publiable, intitulé correspondant (même règle que l'outil)
function dejaRefusee(lignes, etab, formation) {
  const q = jetons(titreSansSite(formation));
  if (!q.size) return null;
  return lignes.find(l => l.Decision === "Non publiable" && memeOrganisme(l.Etablissement, etab)
    && (t => part(q, t) === 1 && part(t, q) >= 0.5)(jetons(titreSansSite(l.Formation)))) || null;
}
function anneeOuverture(l) {
  if (l && l.Publiee_le) { const d = new Date(l.Publiee_le * 1000), a = d.getUTCFullYear() - (d.getUTCMonth() >= 8 ? 0 : 1); return `${a}-${a + 1}`; }
  const m = new Date(), cible = m.getMonth() >= 8 ? m.getFullYear() + 1 : m.getFullYear();
  return `${cible - 2}-${cible - 1}`;
}

async function demarrer() {
  const r = await reglages();
  if (!r.document || !r.cle) {
    zone.innerHTML = msg("info", "Le module n'est pas encore relié au document Grist.") +
      `<button class="btn" id="regler">Ouvrir les réglages</button>`;
    document.getElementById("regler").onclick = () => browser.runtime.openOptionsPage();
    return;
  }
  let mail, lignes, fermetures = [];
  try {
    mail = await mailAffiche();
  } catch (e) {
    zone.innerHTML = msg("ko", "Impossible de lire le mail affiché (" + esc(e.message) + ").");
    return;
  }
  try {
    lignes = (await appelGrist(r, "GET", "/tables/Suivi/records")).records.map(x => ({ id: x.id, ...x.fields }));
    // table des fermetures : facultative (absente tant que le fichier n'a pas été importé dans l'outil)
    fermetures = await appelGrist(r, "GET", "/tables/Fermetures/records").then(x => x.records.map(y => y.fields)).catch(() => []);
  } catch (e) {
    zone.innerHTML = msg("ko", esc(e.message)) + `<button class="btn" id="regler">Ouvrir les réglages</button>`;
    document.getElementById("regler").onclick = () => browser.runtime.openOptionsPage();
    return;
  }
  const a = analyserMail({ author: mail.entete.author, texte: mail.plain, html: mail.html, sujet: mail.entete.subject });
  // l'établissement écrit dans le mail (signature) prime ; l'adresse de l'expéditeur ne sert que s'il n'y en a pas
  const parMail = etablissementConnu(lignes, a.contact_email, "");
  const connu = a.etablissement_signe ? etablissementConnu(lignes, "", a.etablissement) : (parMail || etablissementConnu(lignes, "", a.etablissement));
  const etab = connu || a.etablissement;
  const autreEtab = parMail && norm(parMail) !== norm(etab) ? parMail : "";
  const deja = connu ? lignes.find(l => l.Etablissement === connu && (l.Contact_nom || l.Contact_tel || l.Contact_email)) || {} : {};
  const noms = [...new Set(lignes.map(l => l.Etablissement).filter(Boolean))].sort((x, y) => x.localeCompare(y, "fr"));

  zone.innerHTML = `
    <label for="etab">Établissement</label>
    <input id="etab" list="etabs" value="${esc(etab)}" placeholder="Nom de l'établissement">
    <datalist id="etabs">${noms.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <div id="etat-etab" class="connu"></div>
    ${autreEtab ? `<div class="aide">Cette adresse est aussi celle du contact de <a href="#" id="autre-etab">${esc(autreEtab)}</a>.</div>` : ""}
    <div class="ligne">
      <div><label for="cnom">Contact (nom, fonction)</label><input id="cnom" value="${esc(a.contact_nom || deja.Contact_nom || "")}"></div>
      <div><label for="ctel">Téléphone</label><input id="ctel" value="${esc(a.contact_tel || deja.Contact_tel || "")}"></div>
    </div>
    <div class="ligne">
      <div><label for="cmail">Mail du contact</label><input id="cmail" value="${esc(a.contact_email || deja.Contact_email || "")}"></div>
      <div><label for="date">Mail reçu le</label><input id="date" type="date" value="${dateIso(mail.entete.date)}"></div>
    </div>
    <label for="forms">Formations demandées (une par ligne)</label>
    <textarea id="forms" placeholder="BTS MCO&#10;CAP Cuisine">${esc(a.formations.join("\n"))}</textarea>
    <div class="aide" id="aide-forms"></div>
    <div class="vigilance" id="vigilance" hidden></div>
    <button class="btn" id="ajouter">Ajouter au suivi</button>
    <div id="resultat"></div>`;

  const $ = id => document.getElementById(id);
  const formations = () => $("forms").value.split("\n").map(s => s.trim()).filter(Boolean);
  const existantes = () => new Set(lignes.filter(l => norm(l.Etablissement) === norm($("etab").value)).map(l => norm(l.Formation)));
  const majAide = () => {
    const ex = existantes(), fs = formations(), doublons = fs.filter(f => ex.has(norm(f)));
    const nouvelles = fs.length - doublons.length;
    $("etat-etab").textContent = noms.some(n => norm(n) === norm($("etab").value))
      ? `✓ Établissement déjà suivi (${ex.size} formation${ex.size > 1 ? "s" : ""})` : ($("etab").value ? "Nouvel établissement" : "");
    $("aide-forms").textContent = (fs.length ? "" : "Aucune formation repérée dans le mail : saisissez-les. ")
      + (doublons.length ? (doublons.length > 1 ? "Déjà suivies, ne seront pas ajoutées : " : "Déjà suivie, ne sera pas ajoutée : ") + doublons.join(", ") + "." : "");
    // vigilance : formations déjà ouvertes, fermetures passées de l'organisme
    const nom = $("etab").value, ouvertes = fs.filter(f => !ex.has(norm(f))).map(f => [f, dejaOuverte(lignes, nom, f)]).filter(([, l]) => l);
    const ferm = fermetures.filter(x => memeOrganisme(x.Etablissement, nom));
    const camp = [...new Set(ferm.map(x => x.Campagne).filter(Boolean))].sort().reverse().join(", ");
    const vig = [ferm.length ? `⚠ ${ferm.length} formation${ferm.length > 1 ? "s" : ""} de cet organisme fermée${ferm.length > 1 ? "s" : ""} sur Parcoursup${camp ? " (campagne " + camp + ")" : ""} : vérifier avant d'ouvrir.` : "",
      ...ouvertes.map(([f, l]) => `⚠ « ${f} » : déjà ouverte en ${anneeOuverture(l)}${l.g_ta_cod ? " (n° " + l.g_ta_cod + ")" : ""}. Elle sera signalée « à vérifier » dans le suivi.`),
      ...fs.filter(f => !ex.has(norm(f))).map(f => [f, dejaRefusee(lignes, nom, f)]).filter(([, l]) => l)
        .map(([f, l]) => `⚠ « ${f} » : jugée non publiable${l.Decision_le ? " en " + new Date(l.Decision_le * 1000).getUTCFullYear() : ""}${l.Motif_decision ? " (" + l.Motif_decision + ")" : ""}.`)].filter(Boolean);
    $("vigilance").innerHTML = vig.map(esc).join("<br>"); $("vigilance").hidden = !vig.length;
    $("ajouter").textContent = nouvelles > 1 ? `Ajouter ${nouvelles} formations au suivi` : nouvelles === 1 ? "Ajouter 1 formation au suivi" : "Ajouter au suivi";
    $("ajouter").disabled = !$("etab").value.trim() || nouvelles < 1;
  };
  ["etab", "forms"].forEach(id => $(id).addEventListener("input", majAide));
  const ae = $("autre-etab");
  if (ae) ae.onclick = ev => { ev.preventDefault(); $("etab").value = autreEtab; majAide(); };
  majAide();

  $("ajouter").onclick = async () => {
    const b = $("ajouter");
    b.disabled = true; b.textContent = "Envoi…";
    const etabNom = $("etab").value.trim();
    const ex = existantes();
    const nouvelles = formations().filter(f => !ex.has(norm(f)));
    const [an, mo, jo] = $("date").value.split("-").map(Number);
    const recu = an ? Date.UTC(an, mo - 1, jo) / 1000 : null;
    const contact = { Contact_nom: $("cnom").value.trim(), Contact_tel: $("ctel").value.trim(), Contact_email: $("cmail").value.trim() };
    try {
      const champs = f => ({ Etablissement: etabNom, Formation: f, Mail_recu: recu, ...contact });
      try {
        await appelGrist(r, "POST", "/tables/Suivi/records", { records: nouvelles.map(f => ({ fields: champs(f) })) });
      } catch (e) {
        if (!/column|colonne|400/i.test(e.message)) throw e;
        // document sans colonnes de contact : on les crée (comme le fait le widget), sinon on ajoute sans le contact
        await appelGrist(r, "POST", "/tables/Suivi/columns", { columns: [["Contact_nom", "Contact (nom)"], ["Contact_tel", "Contact (téléphone)"], ["Contact_email", "Contact (mail)"]]
          .map(([id, label]) => ({ id, fields: { label, type: "Text" } })) }).catch(() => null);
        await appelGrist(r, "POST", "/tables/Suivi/records", { records: nouvelles.map(f => ({ fields: champs(f) })) })
          .catch(() => appelGrist(r, "POST", "/tables/Suivi/records", { records: nouvelles.map(f => ({ fields: { Etablissement: etabNom, Formation: f, Mail_recu: recu } })) }));
      }
      // le contact est commun à toutes les formations de l'établissement
      const autres = lignes.filter(l => norm(l.Etablissement) === norm(etabNom));
      const aJour = Object.fromEntries(Object.entries(contact).filter(([, v]) => v));
      if (autres.length && Object.keys(aJour).length) {
        await appelGrist(r, "PATCH", "/tables/Suivi/records", { records: autres.map(l => ({ id: l.id, fields: aJour })) }).catch(() => null);
      }
      zone.innerHTML = msg("ok", `✓ ${nouvelles.length} formation${nouvelles.length > 1 ? "s ajoutées" : " ajoutée"} au suivi pour <b>${esc(etabNom)}</b>.<br>
        Prochaine étape dans l'outil : « ✉ Envoyer les fiches par mail ».`) +
        `<button class="btn" id="ouvrir">Ouvrir le suivi dans Grist</button>`;
      $("ouvrir").onclick = () => { browser.windows.openDefaultBrowser(`${r.serveur}/doc/${encodeURIComponent(r.document)}`); window.close(); };
    } catch (e) {
      $("resultat").innerHTML = msg("ko", "Échec : " + esc(e.message));
      b.disabled = false; majAide();
    }
  };
}

demarrer().catch(e => { zone.innerHTML = msg("ko", "Erreur : " + esc(e.message)); });
