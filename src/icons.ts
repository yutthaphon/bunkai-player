const base = (body: string, cls = "bp-ico") =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const fill = (body: string, cls = "bp-ico") =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  play: fill(`<path d="M7.5 5.2v13.6a1 1 0 0 0 1.52.85l10.6-6.8a1 1 0 0 0 0-1.7L9.02 4.35A1 1 0 0 0 7.5 5.2z"/>`),
  pause: fill(`<rect x="6" y="4.5" width="4.4" height="15" rx="1.4"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4"/>`),
  replay: base(`<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>`),
  back10: base(`<path d="M11 19 4 12l7-7"/><path d="M4 12h16" opacity="0.25"/><text x="12.8" y="16" font-size="8.2" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle" font-family="system-ui,sans-serif">10</text>`),
  fwd10: base(`<path d="m13 5 7 7-7 7"/><path d="M4 12h16" opacity="0.25"/><text x="11.2" y="16" font-size="8.2" font-weight="700" fill="currentColor" stroke="none" text-anchor="middle" font-family="system-ui,sans-serif">10</text>`),
  volHigh: base(`<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/>`),
  volLow: base(`<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>`),
  volMute: base(`<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>`),
  headphones: base(`<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>`),
  cc: base(`<rect x="2.5" y="4.5" width="19" height="15" rx="3"/><path d="M10.2 10.2a2.2 2.2 0 1 0 0 3.6"/><path d="M17.2 10.2a2.2 2.2 0 1 0 0 3.6"/>`),
  chapters: base(`<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><circle cx="4" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="18" r="1.2" fill="currentColor" stroke="none"/>`),
  gear: base(`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.42 1.09H21a2 2 0 1 1 0 4h-.09c-.65.07-1.16.49-1.51 1z"/>`),
  pip: base(`<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><rect x="12" y="11" width="7" height="5.5" rx="1.2" fill="currentColor" stroke="none"/>`),
  fsEnter: base(`<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>`),
  fsExit: base(`<path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/>`),
  skipFwd: fill(`<path d="M4.5 5.6v12.8a.9.9 0 0 0 1.38.76l9.6-6.4a.9.9 0 0 0 0-1.52l-9.6-6.4A.9.9 0 0 0 4.5 5.6z"/><rect x="17.2" y="5" width="2.4" height="14" rx="1"/>`),
  check: base(`<path d="m5 12.5 4.2 4.2L19 7"/>`),
  chevronRight: base(`<path d="m9 6 6 6-6 6"/>`),
  chevronLeft: base(`<path d="m15 18-6-6 6-6"/>`),
  close: base(`<path d="m18 6-12 12"/><path d="m6 6 12 12"/>`),
  copy: base(`<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`),
  code: base(`<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>`),
  external: base(`<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/>`),
  camera: base(`<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>`),
  theater: base(`<rect x="2" y="5" width="20" height="14" rx="2"/>`),
  theaterExit: base(`<rect x="5" y="6" width="14" height="12" rx="2"/><path d="M2 8v8M22 8v8" opacity="0.5"/>`),
  cast: base(`<path d="M2 16.1A5 5 0 0 1 5.9 20M2 12.05A9 9 0 0 1 9.95 20M2 8V6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6"/><line x1="2" y1="20" x2="2.01" y2="20"/>`),
  share: base(`<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>`),
  upload: base(`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>`),
  loop: base(`<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>`),
  bolt: fill(`<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>`),
  stepBack: base(`<line x1="6" y1="5" x2="6" y2="19"/><polygon points="18 5 8 12 18 19 18 5" fill="currentColor" stroke="none"/>`),
  stepFwd: base(`<line x1="18" y1="5" x2="18" y2="19"/><polygon points="6 5 16 12 6 19 6 5" fill="currentColor" stroke="none"/>`),
};
