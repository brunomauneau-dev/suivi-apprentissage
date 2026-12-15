// Éléments d'interface communs : pictogrammes dessinés, fenêtres (centrées sur fond assombri) et petits dialogues
// intégrés à l'outil (à la place des boîtes prompt / confirm / alert du navigateur).

// ------------------------------------------------------------------ pictogrammes
// Mêmes traits partout, rendu identique sur tous les postes (les émojis varient d'un système à l'autre)
const ICO_TRAITS = {
  user: '<circle cx="8" cy="5.3" r="2.6"/><path d="M2.9 14c.6-2.8 2.6-4.3 5.1-4.3s4.5 1.5 5.1 4.3"/>',
  tel: '<path d="M4.3 2.3l2 .3.8 2.5-1.4 1.2a8 8 0 0 0 4 4l1.2-1.4 2.5.8.3 2c-.1.8-.8 1.4-1.6 1.4C6.8 13.1 2.9 9.2 2.9 4c0-.9.6-1.6 1.4-1.7z"/>',
  mail: '<rect x="1.8" y="3.3" width="12.4" height="9.4" rx="1.3"/><path d="M2.3 4.1L8 8.5l5.7-4.4"/>',
  alerte: '<path d="M8 2.3l6.1 10.9H1.9z"/><path d="M8 6.6v3M8 11.3v.1"/>',
  boucle: '<path d="M2.8 7.2a5.2 5.2 0 0 1 9-3.2l1.3 1.4"/><path d="M13.2 2.2v3.2H10"/><path d="M13.2 8.8a5.2 5.2 0 0 1-9 3.2l-1.3-1.4"/><path d="M2.8 13.8v-3.2H6"/>',
  corbeille: '<path d="M2.5 4.3h11M6.2 4.1V2.6h3.6v1.5M3.9 4.3l.7 9.1h6.8l.7-9.1"/><path d="M6.6 6.7v4.5M9.4 6.7v4.5"/>',
  telecharger: '<path d="M8 2.2v8M4.9 7.2L8 10.3l3.1-3.1M2.6 13.4h10.8"/>',
  recharger: '<path d="M13.1 8.3A5.1 5.1 0 1 1 11.6 4.6"/><path d="M13.1 2.3v3h-3"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  points: '<circle cx="3.5" cy="8" r=".9"/><circle cx="8" cy="8" r=".9"/><circle cx="12.5" cy="8" r=".9"/>',
};
const ico = (n, cls) => `<svg class="ico${cls ? " " + cls : ""}" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${ICO_TRAITS[n] || ""}</svg>`;

// ------------------------------------------------------------------ fenêtres
// Une seule fenêtre à la fois (#pop). Les menus « ⋯ » restent accrochés à leur bouton et se ferment d'un clic à côté ;
// les autres fenêtres s'ouvrent au centre, sur fond assombri, et ne se ferment que par leur bouton, ✕ ou Échap
// (un clic à côté ne fait plus perdre une saisie).
function fermerPop() {
  for (const id of ["pop", "pop-cadre", "pop-voile"]) { const x = document.getElementById(id); if (x) x.remove(); }
}
const fenetreOuverte = () => !!document.getElementById("pop-voile");
function placer(pop, ancre) {
  if (pop.classList.contains("pop-menu")) {
    document.body.appendChild(pop);
    if (ancre) {
      const rect = ancre.getBoundingClientRect();
      pop.style.top = (window.scrollY + rect.bottom + 6) + "px";
      pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, window.scrollX + rect.left - 60)) + "px";
    } else {
      pop.style.top = (window.scrollY + 40) + "px";
      pop.style.left = Math.max(8, (window.innerWidth - pop.offsetWidth) / 2) + "px";
    }
    return;
  }
  const voile = document.createElement("div");
  voile.id = "pop-voile"; voile.className = "voile";
  voile.addEventListener("click", ev => ev.stopPropagation());
  const cadre = document.createElement("div");
  cadre.id = "pop-cadre"; cadre.className = "cadre";
  cadre.setAttribute("role", "dialog"); cadre.setAttribute("aria-modal", "true");
  cadre.addEventListener("click", ev => ev.stopPropagation());
  const x = document.createElement("button");
  x.className = "cadre-x"; x.type = "button"; x.title = "Fermer (Échap)"; x.setAttribute("aria-label", "Fermer"); x.textContent = "✕";
  x.addEventListener("click", fermerPop);
  pop.classList.add("modale");
  cadre.append(x, pop);
  document.body.append(voile, cadre);
  const champ = pop.querySelector("input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea");
  if (champ) setTimeout(() => { try { champ.focus(); } catch (e) { /* champ masqué */ } }, 0);
}
function nouvellePop(classe) {
  fermerPop();
  const pop = document.createElement("div");
  pop.id = "pop"; pop.className = "pop " + (classe || "");
  pop.addEventListener("click", ev => ev.stopPropagation());
  return pop;
}

// ------------------------------------------------------------------ dialogues
// Par-dessus la fenêtre éventuellement ouverte, sans la fermer. Rend une promesse :
// demander → texte saisi (null si annulé), confirmer → vrai / faux, avertir → quand on a lu.
let DIALOGUE = null;
function dialogue({ titre, texte = "", valeur = null, ok = "OK", annuler = "Annuler", danger = false, seul = false }) {
  fermerDialogue(null);
  return new Promise(resolve => {
    const voile = document.createElement("div");
    voile.className = "voile dlg-voile";
    const d = document.createElement("div");
    d.className = "dlg"; d.setAttribute("role", "alertdialog"); d.setAttribute("aria-modal", "true");
    d.innerHTML = `<b>${esc(titre)}</b>${texte ? `<p>${esc(texte).replace(/\n/g, "<br>")}</p>` : ""}
      ${valeur !== null ? `<input class="dlg-champ" value="${esc(valeur)}">` : ""}
      <div class="pop-btns"><button class="btn${danger ? " rouge" : ""}" data-r="ok">${esc(ok)}</button>${seul ? "" : `<button class="btn gris" data-r="non">${esc(annuler)}</button>`}</div>`;
    [voile, d].forEach(x => x.addEventListener("click", ev => ev.stopPropagation()));
    document.body.append(voile, d);
    const champ = d.querySelector(".dlg-champ");
    DIALOGUE = { d, voile, resolve, valeur: () => champ ? champ.value : true };
    d.querySelector("[data-r=ok]").addEventListener("click", () => fermerDialogue(DIALOGUE.valeur()));
    const non = d.querySelector("[data-r=non]"); if (non) non.addEventListener("click", () => fermerDialogue(null));
    if (champ) {
      champ.addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); fermerDialogue(champ.value); } });
      setTimeout(() => { champ.focus(); champ.select(); }, 0);
    } else setTimeout(() => d.querySelector("[data-r=ok]").focus(), 0);
  });
}
function fermerDialogue(v) {
  if (!DIALOGUE) return false;
  const { d, voile, resolve } = DIALOGUE;
  DIALOGUE = null; d.remove(); voile.remove(); resolve(v);
  return true;
}
const demander = (titre, valeur, ok) => dialogue({ titre, valeur: valeur || "", ok: ok || "Valider" });
const confirmer = (titre, texte, ok, danger) => dialogue({ titre, texte, ok: ok || "Confirmer", danger }).then(v => v !== null);
const avertir = (titre, texte) => dialogue({ titre, texte, ok: "J'ai compris", seul: true });

// Échap : ferme d'abord le dialogue, puis la fenêtre
if (typeof document !== "undefined") document.addEventListener("keydown", ev => {
  if (ev.key !== "Escape") return;
  if (!fermerDialogue(null)) fermerPop();
});
