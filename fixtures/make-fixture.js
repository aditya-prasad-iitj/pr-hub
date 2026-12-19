// Fake, messy calling sheets for tests. Every name and number is invented.
// Phone numbers are generated from a seeded counter, so no real contact ever appears here.
const FIRST = ['Riya', 'Karan', 'Sneha', 'Vikram', 'Pooja', 'Arjun', 'Neha', 'Rahul', 'Isha', 'Dev', 'Tanya', 'Kabir', 'Mira', 'Yash', 'Anaya'];
const LAST = ['Shah', 'Verma', 'Nair', 'Gupta', 'Iyer', 'Reddy', 'Khan', 'Das', 'Bose', 'Menon'];
const STATUS_VARIANTS = ['', '', '', '', 'Interested', 'interested ', 'Intrested', 'Not interested', 'not intrested ', 'Follow up', 'follow-up', 'Busy/not answering', 'Busy', 'not answering'];

function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

/**
 * Returns rows for one messy tab: a title row, a header with typos, then n data rows.
 * opts.prefilled: how many leading rows already have an AH name; opts.volRows: first rows also have a volunteer name.
 */
function messyTab(college, n, seed, opts = {}) {
  const r = rng(seed);
  const rows = [[college + ' calling sheet'], ['S.No', 'Name', 'Contcat', 'Email', 'College', 'Status', 'Remakrs', 'Volunteer', 'AH']];
  for (let i = 1; i <= n; i++) {
    const name = FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)];
    let phone = '9' + String(Math.floor(r() * 1e9)).padStart(9, '0');
    const f = i % 7;
    let contact = f === 0 ? Number(phone) : f === 1 ? '+91 ' + phone.slice(0, 5) + '-' + phone.slice(5) : f === 2 ? '0' + phone : phone;
    if (i % 19 === 0) contact = '12345';                         // bad phone
    if (i % 23 === 0 && rows.length > 6) contact = rows[5][2];  // duplicate of an earlier row (may be bad)
    const status = opts.noStatus ? '' : STATUS_VARIANTS[Math.floor(r() * STATUS_VARIANTS.length)];
    const ah = i <= (opts.prefilled || 0) ? 'Aditya' : '';
    const vol = i <= (opts.volRows || 0) ? 'Manish' : '';
    rows.push([i, i % 29 === 0 ? '' : name, contact, i % 3 === 0 ? 'x' + i + '@example.com' : '', college, status, i % 5 === 0 ? 'call after 5' : '', vol, ah]);
    if (i % 41 === 0) rows.push(['', '', '', '', '', '', '', '', '']); // stray blank row
  }
  return rows;
}

module.exports = { messyTab };
