import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROGRESS_PATH = path.resolve('PROGRESS.md');
const SRC_DIR = path.resolve('src');
const BUNDLE_PATH = path.resolve('dist/main.js');
const SCREEPS_LIMIT_KB = 2048;
const MAX_COMMITS = 10;

function getGitBranch() {
  try {
    return execSync('git branch --show-current', { encoding: 'utf-8' }).trim() || 'detached';
  } catch {
    return 'unknown';
  }
}

function getProjectStats(srcDir, bundlePath) {
  let tsFileCount = 0;
  let totalLines = 0;

  if (fs.existsSync(srcDir)) {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(fullPath);
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
          tsFileCount++;
          const content = fs.readFileSync(fullPath, 'utf-8');
          totalLines += content.split(/\r?\n/).length;
        }
      }
    };
    walk(srcDir);
  }

  let bundleInfo = '_Δεν βρέθηκε bundle (`dist/main.js`)._';
  if (fs.existsSync(bundlePath)) {
    const stats = fs.statSync(bundlePath);
    const sizeKb = (stats.size / 1024).toFixed(2);
    const usagePct = ((stats.size / 1024 / SCREEPS_LIMIT_KB) * 100).toFixed(1);
    bundleInfo = `**${sizeKb} KB** / ${SCREEPS_LIMIT_KB} KB (${usagePct}% του ορίου Screeps)`;
  }

  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const branch = getGitBranch();

  return [
    `- **Branch:** \`${branch}\``,
    `- **Τελευταίο Build:** \`${now} UTC\``,
    `- **Μέγεθος Bundle:** ${bundleInfo}`,
    `- **Αρχεία TypeScript:** \`${tsFileCount}\` αρχεία (\`${totalLines.toLocaleString('en-US')}\` γραμμές κώδικα)`,
  ].join('\n');
}

function getRecentCommits(limit) {
  try {
    const output = execSync(
      `git log -n ${limit} --pretty=format:"- \`%h\` (%ad) — %s" --date=short`,
      { encoding: 'utf-8' }
    );
    return output.trim() || '_Δεν βρέθηκαν commits._';
  } catch {
    return '_Το Git history δεν είναι διαθέσιμο._';
  }
}

function scanCodeTasks(dir) {
  if (!fs.existsSync(dir)) return '_Ο φάκελος src δεν βρέθηκε._';

  const results = [];
  // Πιάνει σχόλια // TODO, // FIXME (με ή χωρίς scope/άνω-κάτω τελεία)
  const todoRegex = /\/\/\s*(TODO|FIXME)(?:\(([^)]+)\))?:?\s*(.+)/i;
  // Πιάνει μεθόδους που πετάνε "not implemented" error
  const notImplRegex = /throw\s+new\s+Error\(\s*['"`].*(?:not?\s+implement|unimplemented).*['"`]\s*\)/i;

  function walk(currentDir) {
    for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (/\.(ts|js)$/.test(entry.name)) {
        const lines = fs.readFileSync(fullPath, 'utf-8').split(/\r?\n/);
        const relPath = path.relative(process.cwd(), fullPath).replace(/\\/g, '/');

        lines.forEach((line, idx) => {
          const todoMatch = line.match(todoRegex);
          if (todoMatch) {
            const [, tag, scope, text] = todoMatch;
            const scopeLabel = scope ? `**[${scope}]** ` : '';
            results.push(`- [ ] \`${tag.toUpperCase()}\` ${scopeLabel}${text.trim()} (\`${relPath}:${idx + 1}\`)`);
            return;
          }

          if (notImplRegex.test(line)) {
            // Ψάχνει 1-3 γραμμές πιο πάνω για να βρει το όνομα της μεθόδου
            const headerSlice = lines.slice(Math.max(0, idx - 3), idx).join(' ');
            const methodMatch = headerSlice.match(/(?:public|private|protected)?\s*(?:async\s+)?([a-zA-Z0-9_]+)\s*\(/);
            const methodName = methodMatch ? `\`${methodMatch[1]}()\`` : 'Μέθοδος';
            results.push(`- [ ] \`STUB\` ${methodName} — εκκρεμεί υλοποίηση (\`${relPath}:${idx + 1}\`)`);
          }
        });
      }
    }
  }

  walk(dir);
  return results.length > 0 ? results.join('\n') : '_Καμία ενεργή εκκρεμότητα στον κώδικα._';
}

function replaceSection(content, startMarker, endMarker, newBody) {
  const regex = new RegExp(
    `(${escapeRegExp(startMarker)})([\\s\\S]*?)(${escapeRegExp(endMarker)})`
  );
  if (!regex.test(content)) return content;
  return content.replace(regex, `$1\n${newBody}\n$3`);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function main() {
  if (!fs.existsSync(PROGRESS_PATH)) {
    console.warn('⚠️ Το PROGRESS.md δεν βρέθηκε, παράλειψη ενημέρωσης.');
    return;
  }

  let content = fs.readFileSync(PROGRESS_PATH, 'utf-8');
  content = replaceSection(content, '<!-- STATS_START -->', '<!-- STATS_END -->', getProjectStats(SRC_DIR, BUNDLE_PATH));
  content = replaceSection(content, '<!-- GIT_LOG_START -->', '<!-- GIT_LOG_END -->', getRecentCommits(MAX_COMMITS));
  content = replaceSection(content, '<!-- TODO_START -->', '<!-- TODO_END -->', scanCodeTasks(SRC_DIR));

  fs.writeFileSync(PROGRESS_PATH, content, 'utf-8');
  console.log('✅ Το PROGRESS.md ενημερώθηκε.');
}

main();