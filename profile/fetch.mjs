import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, "config.json");
const outDir = path.join(__dirname, "data");
const outFile = path.join(outDir, "github.json");

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

if (!token) {
  console.log(
    "No GITHUB_TOKEN found. Skipping GitHub API fetch (cards will use sample data where needed)."
  );
  process.exit(0);
}

const config = JSON.parse(await readFile(configPath, "utf8"));
const login = config.username;

async function graphql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${login}-profile-cards`,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub API HTTP ${res.status}: ${body}`);
  }

  const json = await res.json();
  if (json.errors && json.errors.length > 0) {
    throw new Error(
      `GitHub GraphQL error: ${json.errors.map((e) => e.message).join("; ")}`
    );
  }
  return json.data;
}

const OVERVIEW_QUERY = `
  query($login: String!) {
    user(login: $login) {
      login
      name
      followers { totalCount }
      pullRequests(first: 1) { totalCount }
      issues(first: 1) { totalCount }
      repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
        totalCount
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }
`;

const REPOS_QUERY = `
  query($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(
        ownerAffiliations: OWNER
        isFork: false
        privacy: PUBLIC
        first: 100
        after: $cursor
        orderBy: { field: PUSHED_AT, direction: DESC }
      ) {
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          description
          stargazerCount
          forkCount
          primaryLanguage { name color }
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node { name color }
            }
          }
        }
      }
    }
  }
`;

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

function computeStreaks(days) {
  let longest = { count: 0, start: null, end: null };
  let run = { count: 0, start: null, end: null };

  for (const day of days) {
    if (day.count > 0) {
      if (run.count === 0) {
        run = { count: 1, start: day.date, end: day.date };
      } else {
        run.count += 1;
        run.end = day.date;
      }
      if (run.count > longest.count) {
        longest = { ...run };
      }
    } else {
      run = { count: 0, start: null, end: null };
    }
  }

  // Current streak: walk backwards from the last day (allow today to be 0 if yesterday had a contribution)
  let current = { count: 0, start: null, end: null };
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0) {
    idx -= 1;
  }
  while (idx >= 0 && days[idx].count > 0) {
    if (current.count === 0) {
      current = { count: 1, start: days[idx].date, end: days[idx].date };
    } else {
      current.count += 1;
      current.start = days[idx].date;
    }
    idx -= 1;
  }

  return { current, longest };
}

console.log(`Fetching public GitHub data for ${login}...`);

const overview = await graphql(OVERVIEW_QUERY, { login });
const user = overview.user;
if (!user) {
  throw new Error(`GitHub user "${login}" not found.`);
}

let allRepos = [];
let cursor = null;
let hasNextPage = true;
while (hasNextPage) {
  const page = await graphql(REPOS_QUERY, { login, cursor });
  const conn = page.user.repositories;
  allRepos = allRepos.concat(conn.nodes.filter(Boolean));
  hasNextPage = conn.pageInfo.hasNextPage;
  cursor = conn.pageInfo.endCursor;
}

const langTotals = new Map();
const excludedLanguages = new Set(
  (config.excludeLanguages || []).map((name) => name.toLowerCase())
);
let totalStars = 0;
const repoMeta = {};

for (const repo of allRepos) {
  totalStars += repo.stargazerCount || 0;
  repoMeta[repo.name] = {
    description: repo.description || null,
    stars: repo.stargazerCount || 0,
    forks: repo.forkCount || 0,
    language: repo.primaryLanguage?.name || null,
    languageColor: repo.primaryLanguage?.color || null,
  };
  for (const edge of repo.languages?.edges || []) {
    const langName = edge.node?.name;
    if (!langName || excludedLanguages.has(langName.toLowerCase())) continue;
    const prev = langTotals.get(langName) || {
      name: langName,
      size: 0,
      color: edge.node.color || null,
    };
    prev.size += edge.size || 0;
    langTotals.set(langName, prev);
  }
}

const totalBytes = [...langTotals.values()].reduce((s, l) => s + l.size, 0);
const languages = [...langTotals.values()]
  .sort((a, b) => b.size - a.size)
  .map((l) => ({
    name: l.name,
    bytes: l.size,
    percent: totalBytes > 0 ? (l.size / totalBytes) * 100 : 0,
    color: l.color,
  }));

const cc = user.contributionsCollection;
const weeks = cc.contributionCalendar.weeks.map((week) =>
  week.contributionDays.map((d) => ({
    date: d.date,
    count: d.contributionCount,
    level: LEVEL_MAP[d.contributionLevel] ?? 0,
  }))
);

const flatDays = weeks.flat();
const streaks = computeStreaks(flatDays);

const output = {
  isSample: false,
  fetchedAt: new Date().toISOString(),
  username: user.login,
  stats: {
    commits:
      (cc.totalCommitContributions || 0) +
      (cc.restrictedContributionsCount || 0),
    prs: user.pullRequests?.totalCount ?? cc.totalPullRequestContributions ?? 0,
    issues: user.issues?.totalCount ?? cc.totalIssueContributions ?? 0,
    stars: totalStars,
    repos: user.repositories?.totalCount ?? allRepos.length,
    followers: user.followers?.totalCount ?? 0,
  },
  languages,
  calendar: {
    totalContributions: cc.contributionCalendar.totalContributions || 0,
    from: flatDays[0]?.date || null,
    to: flatDays[flatDays.length - 1]?.date || null,
    weeks,
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
  },
  repos: repoMeta,
};

await mkdir(outDir, { recursive: true });
await writeFile(outFile, `${JSON.stringify(output, null, 2)}\n`, "utf8");
console.log(
  `Saved GitHub data to ${path.relative(process.cwd(), outFile)} (${allRepos.length} repos, ${output.calendar.totalContributions} contributions).`
);
