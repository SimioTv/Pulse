/** Pile des éléments superposés (lecteur plein écran, file, menus) pour le bouton Retour Android. */
const stack: Array<() => void> = [];

export function pushOverlay(close: () => void) {
  stack.push(close);
  return () => {
    const i = stack.lastIndexOf(close);
    if (i >= 0) stack.splice(i, 1);
  };
}

/** Ferme l'élément le plus haut ; renvoie false s'il n'y en avait aucun. */
export function closeTopOverlay() {
  const close = stack[stack.length - 1];
  if (!close) return false;
  close();
  return true;
}
