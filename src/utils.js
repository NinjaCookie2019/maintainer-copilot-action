import fs from 'node:fs';

export const severityRank = {
  none: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export const severityWeight = {
  low: 1,
  medium: 3,
  high: 8,
  critical: 13,
};

export function asBool(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'n', 'off'].includes(normalized)) return false;
  return defaultValue;
}

export function asInt(value, defaultValue) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export function getActionInput(name, defaultValue = '') {
  const canonical = `INPUT_${name.toUpperCase().replace(/ /g, '_')}`;
  const underscored = `INPUT_${name.toUpperCase().replace(/[ -]/g, '_')}`;
  const hyphenated = `INPUT_${name.toUpperCase().replace(/ /g, '_').replace(/_/g, '-')}`;
  return process.env[canonical] ?? process.env[underscored] ?? process.env[hyphenated] ?? defaultValue;
}

export function setOutput(name, value) {
  const rendered = String(value ?? '');
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${rendered}\n`, 'utf8');
  } else {
    console.log(`::set-output name=${escapeWorkflowCommand(name)}::${escapeWorkflowCommand(rendered)}`);
  }
}

export function warning(message, properties = {}) {
  const props = Object.entries(properties)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${key}=${escapeWorkflowProperty(String(value))}`)
    .join(',');
  console.log(`::warning${props ? ` ${props}` : ''}::${escapeWorkflowCommand(message)}`);
}

export function notice(message) {
  console.log(`::notice::${escapeWorkflowCommand(message)}`);
}

export function escapeWorkflowCommand(value) {
  return String(value).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
}

export function escapeWorkflowProperty(value) {
  return escapeWorkflowCommand(value).replace(/:/g, '%3A').replace(/,/g, '%2C');
}

export function truncate(value, maxChars) {
  const text = String(value ?? '');
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 80))}\n\n[maintainer-copilot: diff truncated to ${maxChars} characters]`;
}

export function uniq(values) {
  return [...new Set(values.filter(Boolean))];
}

export function normalizePath(value) {
  return String(value ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
}

export function globToRegExp(pattern) {
  const normalized = normalizePath(pattern).replace(/^\/+/, '');
  let source = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const char = normalized[i];
    const next = normalized[i + 1];
    if (char === '*' && next === '*') {
      const after = normalized[i + 2];
      if (after === '/') {
        source += '(?:.*/)?';
        i += 2;
      } else {
        source += '.*';
        i += 1;
      }
    } else if (char === '*') {
      source += '[^/]*';
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

export function matchesAny(filePath, patterns = []) {
  const normalized = normalizePath(filePath);
  return patterns.some((pattern) => globToRegExp(pattern).test(normalized));
}

export function compactObject(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined && value !== null));
}

export function safeJsonParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function extractJsonObject(text) {
  const trimmed = String(text ?? '').trim();
  const direct = safeJsonParse(trimmed);
  if (direct) return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const parsed = safeJsonParse(fenced[1].trim());
    if (parsed) return parsed;
  }

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return safeJsonParse(trimmed.slice(start, end + 1));
  }
  return null;
}

export function highestSeverity(findings) {
  let highest = 'none';
  for (const finding of findings) {
    const severity = normalizeSeverity(finding.severity);
    if (severityRank[severity] > severityRank[highest]) highest = severity;
  }
  return highest;
}

export function normalizeSeverity(value) {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (['low', 'medium', 'high', 'critical'].includes(normalized)) return normalized;
  return 'low';
}

export function computeRiskScore(findings) {
  return findings.reduce((score, finding) => score + (severityWeight[normalizeSeverity(finding.severity)] ?? 1), 0);
}

export function summarizeFile(file) {
  const additions = Number(file.additions ?? 0);
  const deletions = Number(file.deletions ?? 0);
  return `${file.filename} (+${additions}/-${deletions})`;
}
