import fs from 'node:fs';

const API_VERSION = '2022-11-28';
const DEFAULT_API_URL = 'https://api.github.com';

export function readGitHubEvent(eventPath = process.env.GITHUB_EVENT_PATH) {
  if (!eventPath || !fs.existsSync(eventPath)) {
    throw new Error('GITHUB_EVENT_PATH is not available; this action must run inside GitHub Actions.');
  }
  return JSON.parse(fs.readFileSync(eventPath, 'utf8'));
}

export function getRepositoryParts(repository = process.env.GITHUB_REPOSITORY) {
  if (!repository || !repository.includes('/')) {
    throw new Error('GITHUB_REPOSITORY must be in owner/repo format.');
  }
  const [owner, repo] = repository.split('/');
  return { owner, repo };
}

export function getPullRequestNumber(event) {
  return event?.pull_request?.number ?? event?.number;
}

export function createGitHubClient({ token, apiUrl = process.env.GITHUB_API_URL || DEFAULT_API_URL, owner, repo }) {
  if (!token) {
    throw new Error('A GitHub token is required. Pass github-token or set GITHUB_TOKEN.');
  }

  async function request(route, options = {}) {
    const url = route.startsWith('http') ? route : `${apiUrl}${route}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': API_VERSION,
        'User-Agent': 'maintainer-copilot-action',
        ...(options.headers || {}),
      },
    });

    const contentType = response.headers.get('content-type') || '';
    const body = contentType.includes('application/json') ? await response.json() : await response.text();
    if (!response.ok) {
      const message = typeof body === 'string' ? body : body?.message || JSON.stringify(body);
      throw new Error(`GitHub API ${response.status} ${response.statusText}: ${message}`);
    }
    return body;
  }

  async function listPullRequestFiles(pullNumber) {
    const files = [];
    for (let page = 1; page <= 10; page += 1) {
      const batch = await request(`/repos/${owner}/${repo}/pulls/${pullNumber}/files?per_page=100&page=${page}`);
      files.push(...batch);
      if (!Array.isArray(batch) || batch.length < 100) break;
    }
    return files;
  }

  async function getPullRequestDiff(pullNumber) {
    return request(`/repos/${owner}/${repo}/pulls/${pullNumber}`, {
      headers: {
        Accept: 'application/vnd.github.v3.diff',
      },
    });
  }

  async function listIssueComments(issueNumber) {
    const comments = [];
    for (let page = 1; page <= 10; page += 1) {
      const batch = await request(`/repos/${owner}/${repo}/issues/${issueNumber}/comments?per_page=100&page=${page}`);
      comments.push(...batch);
      if (!Array.isArray(batch) || batch.length < 100) break;
    }
    return comments;
  }

  async function createIssueComment(issueNumber, body) {
    return request(`/repos/${owner}/${repo}/issues/${issueNumber}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
  }

  async function updateIssueComment(commentId, body) {
    return request(`/repos/${owner}/${repo}/issues/comments/${commentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
  }

  async function upsertIssueComment(issueNumber, marker, body) {
    const comments = await listIssueComments(issueNumber);
    const existing = comments.find((comment) => comment?.body?.includes(marker));
    if (existing) {
      return updateIssueComment(existing.id, body);
    }
    return createIssueComment(issueNumber, body);
  }

  return {
    request,
    listPullRequestFiles,
    getPullRequestDiff,
    listIssueComments,
    createIssueComment,
    updateIssueComment,
    upsertIssueComment,
  };
}
