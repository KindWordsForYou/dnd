// Drawn stand-ins for pictures nobody has chosen, in the colours --art1 (light) to --art5 (dark) of style.css
const FACES = [
  '<path fill="var(--art1)" d="M0 0h90v120H0z"/><circle cx="62" cy="34" r="24" fill="var(--art2)" opacity=".6"/><path fill="var(--art5)" d="M4 120c2-28 14-38 26-42-8-10-9-30-2-42 5-9 12-14 17-20 5 6 12 11 17 20 7 12 6 32-2 42 12 4 24 14 26 42z"/><path fill="var(--art3)" d="M45 34c9 0 13 9 13 19s-6 21-13 21-13-11-13-21 4-19 13-19z"/>',
  '<path fill="var(--art2)" d="M0 0h90v120H0z"/><path fill="var(--art1)" d="M0 70l30-20 25 12 35-26v84H0z" opacity=".5"/><path fill="var(--art4)" d="M2 120c0-24 10-34 30-38V70h26v12c20 4 30 14 30 38z"/><path fill="var(--art5)" d="M28 74V46c0-14 8-22 17-22s17 8 17 22v28l-10 8H38z"/><path fill="var(--art1)" d="M33 50h24v5H48v20h-6V55h-9z"/><path fill="var(--art4)" d="M43 8h4v18h-4z"/>',
  '<path fill="var(--art3)" d="M0 0h90v120H0z"/><circle cx="24" cy="26" r="12" fill="var(--art1)"/><path fill="var(--art5)" d="M8 120c2-24 12-32 28-36l1-12h16l1 12c16 4 26 12 28 36z"/><path fill="var(--art2)" d="M45 40c10 0 14 8 14 17s-6 20-14 20-14-11-14-20 4-17 14-17z"/><path fill="var(--art5)" d="M16 46c10-2 14-5 17-12L48 6l10 28c3 6 7 10 16 12-18 6-40 6-58 0z"/>',
  '<path fill="var(--art1)" d="M0 0h90v120H0z"/><path fill="var(--art3)" d="M0 86l24-30 20 22 18-34 28 40v36H0z" opacity=".55"/><path fill="var(--art4)" d="M10 120c2-26 14-34 28-37V72h14v11c14 3 26 11 28 37z"/><path fill="var(--art3)" d="M45 28c11 0 15 9 15 20s-6 26-15 26-15-15-15-26 4-20 15-20z"/><path fill="var(--art5)" d="M28 52l-14-10 15 0c0-14 7-22 17-22s16 8 16 22l14 0-14 10c0-10-6-16-16-16s-18 6-18 16z"/>',
];
// The same character always gets the same one, looking left or right
export function drawnFace(id) {
  const n = [...String(id)].reduce((t, c) => (Math.imul(t, 33) ^ c.charCodeAt(0)) >>> 0, 5381) >>> 3;
  return `<svg viewBox="0 0 90 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g${n & 4 ? ' transform="matrix(-1 0 0 1 90 0)"' : ''}>${FACES[n % 4]}</g></svg>`;
}

export const LANDSCAPE = `<svg viewBox="0 0 1240 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <path fill="var(--art1)" d="M0 0h1240v400H0z"/><circle cx="800" cy="120" r="58" fill="#fff8df"/><circle cx="800" cy="120" r="104" fill="#fff8df" opacity=".25"/>
  <path fill="var(--art2)" d="M0 214l110-54 76 30 96-74 92 60 118-36 110 62 134-40 120 44 116-62 124 40 144-52v268H0z"/>
  <path fill="var(--art3)" d="M0 256l84-36 70 14 60-64 40 6 34 70 130 14 822-6v146H0zM960 262l30-88 42-22 26 38 40-64 54 28 88 16v92z"/>
  <path fill="var(--art4)" d="M560 290v-92l-10-8v-22h12v8h10v-8h12v8h10v-8h12v22l-8 8v30h44v-74l-12-10v-26h14v10h12v-10h14v10h12v-10h14v26l-12 10v74h30v-20l-6-6v-18h10v7h9v-7h9v7h9v-7h10v18l-6 6v84z"/>
  <path fill="var(--art5)" d="M470 306l44-30 50 8 60-14 70 12 62-10 50 34z"/>
  <path fill="var(--art4)" d="M0 296h1240v104H0z"/><path stroke="var(--art1)" stroke-width="2" opacity=".5" d="M560 318h140M590 330h84M540 344h70M660 346h90M610 362h50M120 320h90M260 340h60M940 318h110M1080 336h70M400 330h50"/>
  <path fill="none" stroke="var(--art5)" stroke-width="2.5" d="M330 96q9-9 17 0 8-9 17 0M378 74q7-7 13 0 6-7 13 0M300 130q6-6 11 0 5-6 11 0"/></svg>`;

// A sealed letter. .flap and the halves of .seal move when it is opened (style.css)
const WAX = 'M150 92c10-3 17 4 24 9 9 6 9 14 7 22s-3 18-13 22-14 3-22 1-19-2-22-12-7-16-3-25 10-10 16-14 7-2 13-3z';
const half = (cls, clip) => `<g class="seal ${cls}" style="clip-path:polygon(${clip})"><path fill="var(--accent)" d="${WAX}"/><path fill="none" stroke="#f1e2b9" stroke-width="3" d="M136 140v-20c0-9 6-14 14-14s14 5 14 14v20M145 140v-28M155 140v-28"/></g>`;
export const LETTER = `<svg viewBox="0 0 300 200" aria-hidden="true"><path fill="#ead9ae" stroke="#a98d55" stroke-width="2" d="M2 2h296v196H2z"/><path fill="none" stroke="#a98d55" stroke-width="2" d="M2 198l148-104 148 104"/>
  <path class="flap" fill="#f1e2b9" stroke="#a98d55" stroke-width="2" d="M2 2l148 124L298 2z"/>${half('one', '0 0, 153px 0, 146px 105px, 154px 120px, 147px 200px, 0 200px')}${half('two', '153px 0, 300px 0, 300px 200px, 147px 200px, 154px 120px, 146px 105px')}</svg>`;
