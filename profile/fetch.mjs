// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without it, prints a message and exits without an error.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN: skipping fetch, the cards will use sample data.');
  process.exit(0);
}

const query = `query($login: String!, $after: String) {
  user(login: $login) {
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(ownerAffiliations: OWNER, first: 100, after: $after, isFork: false, privacy: PUBLIC) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

async function gql(variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data.user;
}

let after = null;
let first = null;
const repos = [];
do {
  const user = await gql({ login: config.username, after });
  first ??= user;
  repos.push(...user.repositories.nodes);
  after = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
} while (after);

const languages = {};
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    const l = (languages[edge.node.name] ??= { size: 0, color: edge.node.color });
    l.size += edge.size;
  }
}

const c = first.contributionsCollection;
const days = c.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
const data = {
  fetchedAt: new Date().toISOString(),
  stats: {
    commits: c.totalCommitContributions + c.restrictedContributionsCount,
    prs: first.pullRequests.totalCount,
    issues: first.issues.totalCount,
    stars: repos.reduce((s, r) => s + r.stargazerCount, 0),
    repos: first.repositories.totalCount,
    followers: first.followers.totalCount,
  },
  languages,
  calendar: { total: c.contributionCalendar.totalContributions, days },
};

await mkdir(join(here, 'data'), { recursive: true });
await writeFile(join(here, 'data', 'github.json'), JSON.stringify(data, null, 2));
console.log(`Saved data for ${config.username}: ${days.length} days, ${repos.length} repos.`);
