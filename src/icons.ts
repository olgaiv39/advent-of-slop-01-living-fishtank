const paths={
  draw:'M3 17.5V21h3.5L19 8.5 15.5 5 3 17.5zM14 6.5 17.5 10M17 3.5l1-1 3.5 3.5-1 1',
  explore:'M12 22A10 10 0 1 0 12 2a10 10 0 0 0 0 20zM16 8l-2 6-6 2 2-6 6-2z',
  residents:'M3 12s4-6 9-6c2.6 0 4.5 1.8 6 3.3L22 7v10l-4-2.3C16.5 16.2 14.6 18 12 18c-5 0-9-6-9-6zM9 10h.01',
  lab:'M9 3h6M10 3v7L5 19a1.2 1.2 0 0 0 1 2h12a1.2 1.2 0 0 0 1-2l-5-9V3M8 15h8',
  fullscreen:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6',
  close:'m5 5 14 14m0-14L5 19',
  feed:'M12 3v5m-2.5-2.5h5M5 11h.01M19 11h.01M8 16h.01M16 16h.01m-4 4h.01',
  exports:'M3 5h18v14H3zM3 7l9 6 9-6',
  hide:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9v.01m0 3v.01m0 3v.01',
  undo:'M3 10h10a6 6 0 0 1 0 12M3 10l5-5m-5 5 5 5',
  redo:'M21 10H11a6 6 0 0 0 0 12M21 10l-5-5m5 5-5 5',
  pause:'M9 5v14m6-14v14',
  resume:'M8 5l11 7-11 7V5z',
} as const;
export type Icon=keyof typeof paths;
export const icon=(name:Icon)=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
