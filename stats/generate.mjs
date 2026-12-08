// Builds stats/overview.svg, stats/languages.svg and stats/activity.svg from live GitHub data.
// Runs daily in .github/workflows/stats.yml. Needs GITHUB_TOKEN. No dependencies (Node 20+).
import { writeFileSync, mkdirSync } from 'node:fs';

const LOGIN = process.env.STATS_USER || 'rizkan-jpeg';
const TOKEN = process.env.GITHUB_TOKEN;
const C = { bg: '#0D1117', card: '#161B22', bd: '#30363D', fg: '#F0F6FC', mu: '#8B949E', bl: '#58A6FF' };
const LANG = { PHP: '#777BB4', JavaScript: '#F1E05A', CSS: '#663399', HTML: '#E34C26', Blade: '#F7523F', Python: '#3572A5', EJS: '#A91E50', Shell: '#89E051' };
const HEAT = ['#21262D', '#0C2D6B', '#1F6FEB', '#58A6FF', '#A5D6FF'];
const FONT = "font-family=\"-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif\"";

const gql = async (query) => {
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST', headers: { Authorization: `bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
};

const { user } = await gql(`{ user(login:"${LOGIN}") {
  followers { totalCount }
  contributionsCollection { totalCommitContributions contributionCalendar { totalContributions weeks { contributionDays { contributionCount date } } } }
  repositories(first:100, ownerAffiliations:OWNER, isFork:false, privacy:PUBLIC) { totalCount nodes { name stargazerCount homepageUrl
    languages(first:10, orderBy:{field:SIZE, direction:DESC}) { edges { size node { name } } } } } } }`);

const repos = user.repositories.nodes.filter(r => r.name !== LOGIN);
const stars = repos.reduce((s, r) => s + r.stargazerCount, 0);
const live = repos.filter(r => r.homepageUrl).length;
const cc = user.contributionsCollection;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const card = (w, h, title, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="12" fill="${C.card}" stroke="${C.bd}"/>
<rect x="24" y="26" width="4" height="16" rx="2" fill="${C.bl}"/>
<text x="38" y="39" ${FONT} font-size="15" font-weight="600" fill="${C.fg}">${esc(title)}</text>${body}</svg>`;

// Overview
const days = cc.contributionCalendar.weeks.flatMap(w => w.contributionDays);
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount ? run + 1 : 0; longest = Math.max(longest, run); }
let current = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount) current++;
  else if (i === days.length - 1) continue; // today may still be empty
  else break;
}
const rows = [['Public repositories', repos.length], ['Live demos', live], ['Contributions (last year)', cc.contributionCalendar.totalContributions],
  ['Commits (last year)', cc.totalCommitContributions], ['Current streak (days)', current], ['Longest streak (days)', longest]];
const ov = rows.map(([k, v], i) => {
  const x = i % 2 ? 230 : 24, y = 78 + Math.floor(i / 2) * 44;
  return `<text x="${x}" y="${y}" ${FONT} font-size="22" font-weight="700" fill="${C.fg}">${v}</text>
<text x="${x}" y="${y + 17}" ${FONT} font-size="12" fill="${C.mu}">${esc(k)}</text>`;
}).join('');
writeFileSync('stats/overview.svg', card(420, 210, 'GitHub overview', ov));

// Languages (bytes across public, non-fork repositories)
const tot = {};
for (const r of repos) for (const e of r.languages.edges) tot[e.node.name] = (tot[e.node.name] || 0) + e.size;
const sum = Object.values(tot).reduce((a, b) => a + b, 0) || 1;
const top = Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, 6);
let x = 24;
const bar = top.map(([n, s]) => { const w = Math.max(2, (s / sum) * 372); const r = `<rect x="${x}" y="62" width="${w}" height="10" fill="${LANG[n] || C.mu}"/>`; x += w; return r; }).join('');
const legend = top.map(([n, s], i) => {
  const lx = i % 2 ? 230 : 24, ly = 110 + Math.floor(i / 2) * 32;
  return `<circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${LANG[n] || C.mu}"/><text x="${lx + 16}" y="${ly}" ${FONT} font-size="13" fill="${C.fg}">${esc(n)} <tspan fill="${C.mu}">${((s / sum) * 100).toFixed(1)}%</tspan></text>`;
}).join('');
writeFileSync('stats/languages.svg', card(420, 210, 'Most used languages', `<clipPath id="c"><rect x="24" y="62" width="372" height="10" rx="5"/></clipPath><g clip-path="url(#c)">${bar}</g>${legend}`));

// Activity heatmap (last 53 weeks)
const weeks = cc.contributionCalendar.weeks;
const max = Math.max(1, ...weeks.flatMap(w => w.contributionDays.map(d => d.contributionCount)));
const lvl = n => n === 0 ? 0 : Math.min(4, Math.ceil((n / max) * 4));
const cells = weeks.map((w, i) => w.contributionDays.map(d => {
  const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
  return `<rect x="${24 + i * 15}" y="${60 + dow * 15}" width="11" height="11" rx="2.5" fill="${HEAT[lvl(d.contributionCount)]}"><title>${d.date}: ${d.contributionCount}</title></rect>`;
}).join('')).join('');
const W = 24 * 2 + weeks.length * 15 - 4;
const leg = HEAT.map((c, i) => `<rect x="${W - 24 - 5 * 15 + i * 15 + 4}" y="178" width="11" height="11" rx="2.5" fill="${c}"/>`).join('');
writeFileSync('stats/activity.svg', card(W, 206, `${cc.contributionCalendar.totalContributions} contributions in the last year`,
  `${cells}${leg}<text x="24" y="188" ${FONT} font-size="11" fill="${C.mu}">Updated ${new Date().toISOString().slice(0, 10)} · real data from the GitHub API</text>`));
console.log('stats written', { repos: repos.length, live, stars, contributions: cc.contributionCalendar.totalContributions });
