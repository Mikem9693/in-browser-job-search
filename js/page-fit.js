// page-fit.js: checks whether a document fits its page limit when printed,
// and picks the largest text size that makes it fit.
// The CV is limited to two A4 pages and the letter to one.

// Must match print.css: A4 is 210 x 297 mm, less 22 mm side and 20 mm
// top and bottom margins.
const CONTENT_WIDTH_MM = 166;
const CONTENT_HEIGHT_MM = 257;
const PX_PER_MM = 96 / 25.4;
// Text sizes to try, largest first. Below 10pt a CV gets hard to read.
export const PRINT_SIZES = [11, 10.5, 10];
// Page breaks waste a little space (headings are kept with what follows),
// so a document must fill slightly less than the full pages to fit.
const BREAK_ALLOWANCE = 0.97;

export const PAGE_LIMITS = { cv: 2, letter: 1 };

// Pure: given the printed height (in mm) at each size, picks the first
// size that fits. Returns { size, pages, fits, level }:
//   pages: estimated page count at the chosen size
//   level: 'ok' (fits), 'over' (over the limit by up to one page) or
//          'far' (more than one page over: for a CV, over 3 pages).
// Nothing is ever blocked: the level only decides the warning shown.
// A document that does not fit prints at full size, as shrinking the
// text no longer helps it meet the limit.
export function chooseFit(heightsMm, pageLimit) {
  const usable = CONTENT_HEIGHT_MM * BREAK_ALLOWANCE;
  for (let i = 0; i < PRINT_SIZES.length; i += 1) {
    if (heightsMm[i] <= usable * pageLimit) {
      return { size: PRINT_SIZES[i], pages: Math.ceil(heightsMm[i] / usable), fits: true, level: 'ok' };
    }
  }
  // Rounded up to one decimal place, for the "about 2.3 pages" message.
  const pages = Math.ceil((heightsMm[0] / usable) * 10) / 10;
  return { size: PRINT_SIZES[0], pages, fits: false, level: pages > pageLimit + 1 ? 'far' : 'over' };
}

// Measures a copy of the document at print width and at each text size.
// The copy is invisible and removed straight after.
export function measureFit(article, pageLimit) {
  const box = document.createElement('div');
  box.className = 'doc-measure';
  box.setAttribute('aria-hidden', 'true');
  box.style.width = `${CONTENT_WIDTH_MM}mm`;
  const copy = article.cloneNode(true);
  copy.classList.add('doc-print-metrics');
  box.append(copy);
  document.body.append(box);
  const heights = PRINT_SIZES.map((size) => {
    copy.style.fontSize = `${size}pt`;
    return copy.getBoundingClientRect().height / PX_PER_MM;
  });
  box.remove();
  return chooseFit(heights, pageLimit);
}
