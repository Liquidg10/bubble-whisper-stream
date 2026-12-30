const ID = 'mind-manual-garden-fonts';

/** The looks have their own letters. Without a connection the device's own font is used. */
export function loadGardenFonts(document: Document): void {
  if (document.getElementById(ID)) return;
  const link = document.createElement('link');
  link.id = ID;
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Figtree:wght@500;700&family=Outfit:wght@500;700&family=Zen+Kaku+Gothic+New:wght@500;700&display=swap';
  document.head.appendChild(link);
}
