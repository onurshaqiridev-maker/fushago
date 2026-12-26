// Builds one email in the FushaGo look (docs/brand-book.md), in two versions:
// `html` with colours and buttons, and plain `text` for apps that don't show HTML.
//
// const { text, html } = emailLayout({
//   title: "You're booked! ⚽",
//   lines: ['Hi Luan,', 'The pitch is yours.'],
//   facts: [['Where', 'Arena Sport'], ['When', 'Tuesday at 20:00']],
//   buttons: [{ label: 'See your booking', url: 'https://…' }],
//   after: ['A last sentence under the buttons.'],
// });

// Names and reasons are typed by users: never let them become HTML tags.
function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const FONT = 'font-family:Inter,Arial,sans-serif;';
const HEADING = 'font-family:Poppins,Arial,sans-serif;font-weight:700;';

function emailLayout({ title, lines = [], facts = [], buttons = [], after = [] }) {
  const text = [
    title,
    ...lines,
    facts.map(([label, value]) => `${label}: ${value}`).join('\n'),
    buttons.map((b) => `${b.label}:\n${b.url}`).join('\n\n'),
    ...after,
    'FushaGo · Fusha jote, në një klik.',
  ].filter(Boolean).join('\n\n');

  const paragraph = (line) => `<p style="${FONT}font-size:16px;line-height:1.5;margin:0 0 12px">${escapeHtml(line)}</p>`;
  const row = ([label, value]) =>
    `<tr><td style="${FONT}font-size:14px;font-weight:600;padding:6px 16px 6px 0;vertical-align:top">${escapeHtml(label)}</td>` +
    `<td style="${FONT}font-size:15px;padding:6px 0">${escapeHtml(value)}</td></tr>`;
  // The first button is green, the next ones are light.
  const button = (b, i) =>
    `<a href="${escapeHtml(b.url)}" style="${FONT}display:inline-block;font-size:16px;font-weight:600;text-decoration:none;` +
    'padding:12px 20px;border-radius:10px;margin:8px 8px 4px 0;' +
    `${i === 0 ? 'background:#12A150;color:#FFFFFF' : 'background:#F4F7F2;color:#0B1F17'}">${escapeHtml(b.label)}</a>`;

  const html =
    '<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#F4F7F2;color:#0B1F17">' +
    '<div style="max-width:520px;margin:0 auto">' +
    `<div style="${HEADING}font-size:22px;background:#0B1F17;color:#FFFFFF;padding:16px 24px;border-radius:14px 14px 0 0">` +
    'Fusha<span style="color:#C8F31D">Go</span></div>' +
    '<div style="background:#FFFFFF;padding:24px;border-radius:0 0 14px 14px">' +
    `<h1 style="${HEADING}font-size:24px;line-height:1.2;margin:0 0 16px">${escapeHtml(title)}</h1>` +
    lines.map(paragraph).join('') +
    (facts.length ? `<table style="margin:4px 0 12px;border-collapse:collapse">${facts.map(row).join('')}</table>` : '') +
    (buttons.length ? `<div style="margin:0 0 12px">${buttons.map(button).join('')}</div>` : '') +
    after.map(paragraph).join('') +
    `</div><p style="${FONT}font-size:13px;text-align:center;margin:16px 0">Fusha jote, në një klik.</p>` +
    '</div></body></html>';

  return { text, html };
}

module.exports = { emailLayout, escapeHtml };
