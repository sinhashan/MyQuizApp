import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const scriptDirectory = fileURLToPath(new URL('.', import.meta.url));
const backendDirectory = resolve(scriptDirectory, '..');
const configPath = join(backendDirectory, 'wrangler.jsonc');
const wranglerPath = join(backendDirectory, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const environment = process.argv[2] ?? 'development';

const categories = [
  { code: 'op', names: ['general', 'open'] },
  { code: 'ew', names: ['ews', 'economically weaker section'] },
  { code: 'bc', names: ['obc (non-creamy layer)', 'obc-ncl'] },
  { code: 'sc', names: ['sc', 'scheduled caste'] },
  { code: 'st', names: ['st', 'scheduled tribe'] },
  { code: 'oppd', names: ['general-pwd', 'open-pwd'] },
  { code: 'ewpd', names: ['ews-pwd'] },
  { code: 'bcpd', names: ['obc (non-creamy layer)-pwd', 'obc-ncl-pwd'] },
  { code: 'scpd', names: ['sc-pwd'] },
  { code: 'stpd', names: ['st-pwd'] },
];
const collegeTypes = ['NIT', 'IIIT', 'IIEST', 'GFTI', 'IIT'];
const specialRoundPattern = /special\s*round/i;

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function getBucketName() {
  const config = readFileSync(configPath, 'utf8');
  const bucketName = config.match(/"bucket_name"\s*:\s*"([^"]+)"/)?.[1];
  if (!bucketName) throw new Error('Could not find the R2 bucket name in wrangler.jsonc.');
  return bucketName;
}

async function runWrangler(args) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await execFileAsync(
        process.execPath,
        [wranglerPath, ...args],
        {
          cwd: backendDirectory,
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
        },
      );
    } catch (error) {
      const stderr = typeof error.stderr === 'string' ? error.stderr.trim() : '';
      const stdout = typeof error.stdout === 'string' ? error.stdout.trim() : '';
      const detail = stderr || stdout || (error instanceof Error ? error.message : 'Unknown Wrangler error.');
      const retryable = /terminated|ECONNRESET|ETIMEDOUT|timed out|socket|fetch failed|connection closed|\b(429|500|502|503|504)\b/i.test(detail);
      if (!retryable || attempt === 3) {
        throw new Error(`Wrangler R2 command failed. Confirm Cloudflare login and ${environment} R2 bindings.\n${detail}`);
      }
      console.warn(`Temporary Cloudflare connection issue; retrying R2 operation (${attempt}/3).`);
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 250 * attempt));
    }
  }
  throw new Error('Wrangler R2 operation did not complete.');
}

function remoteGet(bucketName, key, destination) {
  return runWrangler([
    'r2', 'object', 'get', `${bucketName}/${key}`,
    '--remote', '--env', environment, '--config', configPath, '--file', destination,
  ]);
}

function remotePut(bucketName, key, source) {
  return runWrangler([
    'r2', 'object', 'put', `${bucketName}/${key}`,
    '--remote', '--env', environment, '--config', configPath,
    '--file', source, '--content-type', 'application/json',
    '--cache-control', 'public, max-age=300',
  ]);
}

function rankValue(value) {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replaceAll(',', '');
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function readJsonFile(filePath) {
  const content = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(content);
}

function categoryMatches(group, category) {
  if (group.category_code) return group.category_code === category.code;
  const label = String(group.category ?? '').trim().toLowerCase();
  return category.names.includes(label);
}

function buildPrograms(yearData, category) {
  const latestPrograms = new Map();
  const allCutoffRanksAreCrl = Array.isArray(yearData?.notes) &&
    yearData.notes.some((note) => /all\s+cutoff\s+ranks?\s+are\b.*\bCRL\b/i.test(String(note)));
  const rankType = allCutoffRanksAreCrl || category.code === 'op' ? 'CRL' : 'category';
  for (const group of yearData?.data ?? []) {
    if (!categoryMatches(group, category) || group.seat_pool === 'Both') continue;
    if (!['Gender Neutral', 'Female Only'].includes(group.seat_pool)) continue;

    for (const round of group.rounds ?? []) {
      if (specialRoundPattern.test(String(round.round ?? ''))) continue;
      const roundNumber = /^round\s+(\d+)$/i.exec(String(round.round ?? ''))?.[1];
      if (!roundNumber) continue;

      for (const row of round.rows ?? []) {
        const closingRank = rankValue(row.closing_rank);
        const openingRank = rankValue(row.opening_rank);
        const branch = typeof row.branch === 'string' ? row.branch.trim() : '';
        const quota = typeof row.quota === 'string' ? row.quota.trim() : '';
        const course = typeof row.course === 'string' && row.course.trim()
          ? row.course.trim()
          : 'Undergraduate program';
        if (!branch || !quota || closingRank === null) continue;

        const programKey = JSON.stringify([group.seat_pool, course, quota, branch]);
        const current = latestPrograms.get(programKey);
        if (current && current.roundNumber >= Number(roundNumber)) continue;
        latestPrograms.set(programKey, {
          course,
          branch,
          quota,
          seatPool: group.seat_pool,
          round: `Round ${Number(roundNumber)}`,
          roundNumber: Number(roundNumber),
          rankType,
          openingRank,
          closingRank,
        });
      }
    }
  }
  return [...latestPrograms.values()]
    .map(({ roundNumber: _roundNumber, ...program }) => program)
    .sort((a, b) =>
      a.branch.localeCompare(b.branch) ||
      a.course.localeCompare(b.course) ||
      a.quota.localeCompare(b.quota) ||
      a.seatPool.localeCompare(b.seatPool),
    );
}

function buildCollegeCategory(college, collegeFile, category) {
  if (!collegeFile || collegeFile.id !== college.id || !collegeFile.cutoffs) return null;
  const years = Object.keys(collegeFile.cutoffs)
    .filter((year) => /^\d{4}$/.test(year))
    .sort((a, b) => Number(b) - Number(a));
  const programsByKey = new Map();
  for (const year of years) {
    const yearData = collegeFile.cutoffs[year];
    const notes = Array.isArray(yearData?.notes) ? yearData.notes : [];
    if (notes.some((note) => /iiit\s*delhi.*merit\s*rank|merit\s*ranks?.*iiit\s*delhi/i.test(String(note)))) {
      continue;
    }
    for (const program of buildPrograms(yearData, category)) {
      const key = JSON.stringify([
        program.seatPool,
        program.course,
        program.quota,
        program.branch,
      ]);
      if (!programsByKey.has(key)) programsByKey.set(key, { ...program, cutoffYear: year });
    }
  }
  if (programsByKey.size === 0) return null;

  const state = college.state ?? collegeFile.location?.state;
  const name = college.name ?? college.short_name ?? collegeFile.name;
  if (typeof state !== 'string' || state.trim().length === 0) {
    throw new Error(`State is missing for college ${college.id} in the R2 college catalog.`);
  }
  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new Error(`Name is missing for college ${college.id} in the R2 college catalog.`);
  }

  const programs = [...programsByKey.values()];
  return {
    id: college.id,
    name: name.trim(),
    type: college.type,
    state: state.trim(),
    year: programs.reduce(
      (latest, program) => Number(program.cutoffYear) > Number(latest) ? program.cutoffYear : latest,
      '0000',
    ),
    programs,
  };
}

function getExamForType(type) {
  return type === 'IIT' ? 'jee-advanced' : 'jee-main';
}

function validateCollegeEntry(entry) {
  if (
    !entry ||
    typeof entry.id !== 'string' ||
    !/^[a-z0-9-]+$/.test(entry.id) ||
    !collegeTypes.includes(entry.type) ||
    typeof entry.path !== 'string' ||
    entry.path !== `${entry.type.toLowerCase()}/${entry.id}.json`
  ) {
    throw new Error('The Cloudflare R2 college index contains an unsupported entry.');
  }
}

function assertIndexSize(index, label) {
  const serialized = JSON.stringify(index);
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes > 19 * 1024 * 1024) {
    throw new Error(`${label} is ${bytes} bytes and exceeds the safe R2 index size.`);
  }
  return serialized;
}

async function main() {
  if (!existsSync(wranglerPath)) throw new Error('Wrangler is not installed in Backend/node_modules.');
  const bucketName = getBucketName();
  const tempDirectory = mkdtempSync(join(tmpdir(), 'college-predictor-index-'));

  try {
    const sourceIndexFile = join(tempDirectory, 'college-index.json');
    await remoteGet(bucketName, 'College_Cutoff_Data/index.json', sourceIndexFile);
    const catalog = readJsonFile(sourceIndexFile);
    if (!Array.isArray(catalog) || catalog.length === 0) {
      throw new Error('College_Cutoff_Data/index.json in R2 is missing or empty.');
    }
    for (const entry of catalog) validateCollegeEntry(entry);

    const categoriesByType = new Map();
    for (const type of collegeTypes) {
      for (const category of categories) {
        categoriesByType.set(`${getExamForType(type)}:${type}:${category.code}`, []);
      }
    }

    let completed = 0;
    let cursor = 0;
    const workerCount = Math.min(2, catalog.length);
    async function downloadWorker() {
      while (cursor < catalog.length) {
        const entry = catalog[cursor++];
        const filePath = join(tempDirectory, `${entry.id}.json`);
        await remoteGet(bucketName, `College_Cutoff_Data/${entry.path}`, filePath);
        const collegeFile = readJsonFile(filePath);
        rmSync(filePath, { force: true });

        if (collegeFile.type !== entry.type) {
          throw new Error(`College type mismatch for ${entry.id} in Cloudflare R2.`);
        }
        for (const category of categories) {
          const predictorCollege = buildCollegeCategory(entry, collegeFile, category);
          if (!predictorCollege) continue;
          const key = `${getExamForType(entry.type)}:${entry.type}:${category.code}`;
          categoriesByType.get(key).push(predictorCollege);
        }

        completed += 1;
        console.log(`Read ${completed}/${catalog.length} R2 college files.`);
      }
    }

    const workerResults = await Promise.allSettled(
      Array.from({ length: workerCount }, () => downloadWorker()),
    );
    const failedWorker = workerResults.find((result) => result.status === 'rejected');
    if (failedWorker?.status === 'rejected') throw failedWorker.reason;

    const revision = `build-${new Date().toISOString().replace(/[-:.TZ]/g, '').toLowerCase()}-${randomBytes(3).toString('hex')}`;
    const buildPrefix = `College_Cutoff_Data/predictor/v2/builds/${revision}`;
    const manifestIndexes = [];
    let uploaded = 0;

    for (const [compositeKey, colleges] of categoriesByType) {
      const [exam, collegeType, categoryCode] = compositeKey.split(':');
      colleges.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      const index = {
        schemaVersion: 2,
        exam,
        collegeType,
        categoryCode,
        colleges,
      };
      const serialized = assertIndexSize(index, compositeKey);
      const filename = `${exam}-${collegeType.toLowerCase()}-${categoryCode}.json`;
      const objectKey = `${buildPrefix}/${filename}`;
      const outputFile = join(tempDirectory, filename);
      writeFileSync(outputFile, serialized, 'utf8');
      await remotePut(bucketName, objectKey, outputFile);
      manifestIndexes.push({ exam, collegeType, categoryCode, key: objectKey });
      uploaded += 1;
      console.log(`Uploaded ${uploaded}/${categoriesByType.size} indexes (${compositeKey}, ${Buffer.byteLength(serialized)} bytes).`);
    }

    const manifest = {
      schemaVersion: 2,
      revision,
      indexes: manifestIndexes,
    };
    const manifestFile = join(tempDirectory, 'manifest.json');
    writeFileSync(manifestFile, JSON.stringify(manifest), 'utf8');
    await remotePut(bucketName, 'College_Cutoff_Data/predictor/v2/manifest.json', manifestFile);
    console.log(`Predictor index ${revision} is ready in bucket ${bucketName}.`);
    console.log(`Indexed ${manifestIndexes.length} partitions from ${catalog.length} R2 college files.`);
  } finally {
    rmSync(tempDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : 'Could not build the college predictor index.');
});
