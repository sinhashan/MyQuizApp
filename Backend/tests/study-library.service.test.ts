import assert from 'node:assert/strict';
import test from 'node:test';

import { getStudyChapter, getStudyChapterPdf, getStudyLibrary } from '../src/services/study-library.service.ts';
import { withBindings, type Bindings } from '../src/config/env.ts';
import { verifyBookAssetUrl } from '../src/utils/media.ts';
import type { BucketMetadata, PrivateBucket } from '../src/types/platform.ts';

const physicsManifest = {
  title: 'DC Pandey Mechanics - Volume 1',
  chapters: [{
    id: 'basic-mathematics',
    title: 'Basic Mathematics',
    folder: '1.Basic_Mathematics',
    json: 'Basic_Mathematics.json',
    pdf: 'Basic_Mathematics.pdf',
  }],
};
const biologyManifest = {
  title: 'NCERT Biology',
  chapters: [{
    id: 'the-living-world',
    title: 'The Living World',
    folder: '1.The_Living_World',
    json: 'The_Living_World.json',
    pdf: 'The_Living_World.pdf',
  }],
};
const chapterJson = JSON.stringify({
  sections: {
    Exercises: {
      Basic: {
        'Question 1': {
          question: 'Choose one',
          images: [{ src: 'images/diagram.png', alt: 'Diagram' }],
        },
      },
    },
  },
});

class FakeBucket implements PrivateBucket {
  readonly objects = new Map<string, Uint8Array>([
    ['All_Exam_Data/JEE/Physics_DC_Pandey/index.json', new TextEncoder().encode(JSON.stringify(physicsManifest))],
    ['All_Exam_Data/JEE/Physics_DC_Pandey/1.Basic_Mathematics/Basic_Mathematics.json', new TextEncoder().encode(chapterJson)],
    ['All_Exam_Data/JEE/Physics_DC_Pandey/1.Basic_Mathematics/Basic_Mathematics.pdf', new Uint8Array([37, 80, 68, 70])],
    ['All_Exam_Data/NEET/Biology_NCERT/index.json', new TextEncoder().encode(JSON.stringify(biologyManifest))],
    ['All_Exam_Data/NEET/Biology_NCERT/1.The_Living_World/The_Living_World.json', new TextEncoder().encode(chapterJson)],
    ['All_Exam_Data/NEET/Biology_NCERT/1.The_Living_World/The_Living_World.pdf', new Uint8Array([37, 80, 68, 70])],
  ]);

  async get(key: string) {
    const bytes = this.objects.get(key);
    if (!bytes) return null;
    return {
      key,
      size: bytes.byteLength,
      etag: 'etag',
      version: 'v1',
      body: new ReadableStream<Uint8Array>(),
      async arrayBuffer() {
        return bytes.slice().buffer;
      },
    };
  }

  async head(key: string): Promise<BucketMetadata | null> {
    const bytes = this.objects.get(key);
    return bytes ? { key, size: bytes.byteLength, etag: 'etag', version: 'v1' } : null;
  }

  async put() {
    throw new Error('not used');
  }

  async delete() {
    throw new Error('not used');
  }

  async list(options: { prefix: string; limit: number }) {
    const objects = [...this.objects.entries()]
      .filter(([key]) => key.startsWith(options.prefix))
      .slice(0, options.limit)
      .map(([key, bytes]) => ({
        key,
        size: bytes.byteLength,
        etag: 'etag',
        version: 'v1',
      }));
    return { objects, truncated: false };
  }
}

function bindings(store: FakeBucket): Bindings {
  const limiter = { limit: async () => ({ success: true }) };
  return {
    DB: {} as Bindings['DB'],
    CONTENT_BUCKET: store,
    ALL_BOOKS_BUCKET: store,
    IP_RATE_LIMITER: limiter,
    USER_RATE_LIMITER: limiter,
    ENVIRONMENT: 'development',
    FIREBASE_PROJECT_ID: 'myquizapp-81df3',
    CORS_ORIGINS: 'http://localhost:8081',
    SERVER_URL: 'https://myquizapp-api-development.example.workers.dev',
    R2_BUCKET_NAME: 'quiz-app-all-data',
    ASSET_SIGNING_SECRET: 'test-secret-with-more-than-thirty-two-characters',
  };
}

test('discovers exam-specific book manifests and returns subject tabs', async () => {
  const store = new FakeBucket();
  const library = await withBindings(bindings(store), () => getStudyLibrary('jee-mains'));

  assert.deepEqual(library.subjects.map((subject) => subject.id), ['CHEMISTRY', 'PHYSICS', 'MATHEMATICS']);
  assert.equal(library.subjects[1].books[0].id, 'Physics_DC_Pandey');
  assert.equal(library.subjects[1].books[0].chapters[0].title, 'Basic Mathematics');
  assert.equal(library.subjects[0].books.length, 0);
  // The NEET-only biology book must not leak into the JEE library.
  const neet = await withBindings(bindings(store), () => getStudyLibrary('neet'));
  assert.deepEqual(neet.subjects.map((subject) => subject.id), ['CHEMISTRY', 'PHYSICS', 'BIOLOGY']);
  assert.equal(neet.subjects[2].books[0].id, 'Biology_NCERT');
  assert.equal(neet.subjects[1].books.length, 0);
});

test('jee-advance and bitsat reuse the shared JEE folder', async () => {
  const store = new FakeBucket();
  const library = await withBindings(bindings(store), () => getStudyLibrary('bitsat'));
  assert.equal(library.subjects[1].books[0].id, 'Physics_DC_Pandey');
});

test('loads question totals from Cloudflare chapter JSON for the selected subject', async () => {
  const store = new FakeBucket();
  const library = await withBindings(bindings(store), () =>
    getStudyLibrary('jee-mains', 'PHYSICS'));
  const physics = library.subjects.find((subject) => subject.id === 'PHYSICS');
  assert.equal(physics?.books[0].chapters[0].questionCount, 1);
});

test('loads chapter exercise JSON and signs its private image and PDF assets', async () => {
  const store = new FakeBucket();
  const data = await withBindings(bindings(store), async () => {
    const chapter = await getStudyChapter('jee-mains', 'Physics_DC_Pandey', 'basic-mathematics');
    const pdf = await getStudyChapterPdf('jee-mains', 'Physics_DC_Pandey', 'basic-mathematics');
    return { chapter, pdf };
  });

  const question = (data.chapter.sections.Exercises as Record<string, unknown>).Basic as Record<string, unknown>;
  const entry = question['Question 1'] as { images: { src: string }[] };
  assert.match(entry.images[0].src, /^https:\/\/myquizapp-api-development\.example\.workers\.dev\/api\/book-assets\?/);
  assert.equal(data.pdf.filename, 'Basic_Mathematics.pdf');
  const signedUrl = new URL(data.pdf.url);
  assert.equal(await verifyBookAssetUrl(signedUrl, bindings(store).ASSET_SIGNING_SECRET), 'All_Exam_Data/JEE/Physics_DC_Pandey/1.Basic_Mathematics/Basic_Mathematics.pdf');
});

// Manifest matching the real uploaded index.json: no top-level title, json
// field carries the folder prefix, and pdf is a full public R2 URL.
const realFormatManifest = {
  subject: 'Physics',
  chapter_count: 1,
  chapters: [{
    id: 'basic-mathematics',
    order: 1,
    title: 'Basic Mathematics',
    folder: 'Basic_Mathematics',
    json: 'Basic_Mathematics/Basic_Mathematics.json',
    pdf: 'https://quiz-app-all-data.r2.cloudflarestorage.com/All_Exam_Data/JEE/Physics_DC_Pandey/Basic_Mathematics/Basic_Mathematics.pdf',
    images: 'Basic_Mathematics/images',
  }],
};
const realFormatChapterJson = JSON.stringify({
  sections: {
    Exercises: {
      'Subjective Questions': {
        Trigonometry: {
          'Question 1': {
            question: 'Find the value of cos 120°',
            answer: { '(a)': '-frac{1}{2}' },
            images: [{
              src: 'https://quiz-app-all-data.r2.cloudflarestorage.com/All_Exam_Data/JEE/Physics_DC_Pandey/Basic_Mathematics/images/Basic_Mathematics_afe9be550bd0_01.png',
              alt: 'Graph',
            }],
          },
        },
      },
    },
  },
});

class RealFormatBucket implements PrivateBucket {
  readonly objects = new Map<string, Uint8Array>([
    ['All_Exam_Data/JEE/Physics_DC_Pandey/index.json', new TextEncoder().encode(JSON.stringify(realFormatManifest))],
    ['All_Exam_Data/JEE/Physics_DC_Pandey/Basic_Mathematics/Basic_Mathematics.json', new TextEncoder().encode(realFormatChapterJson)],
    ['All_Exam_Data/JEE/Physics_DC_Pandey/Basic_Mathematics/Basic_Mathematics.pdf', new Uint8Array([37, 80, 68, 70])],
  ]);

  async get(key: string) {
    const bytes = this.objects.get(key);
    if (!bytes) return null;
    return {
      key,
      size: bytes.byteLength,
      etag: 'etag',
      version: 'v1',
      body: new ReadableStream<Uint8Array>(),
      async arrayBuffer() {
        return bytes.slice().buffer;
      },
    };
  }

  async head(key: string): Promise<BucketMetadata | null> {
    const bytes = this.objects.get(key);
    return bytes ? { key, size: bytes.byteLength, etag: 'etag', version: 'v1' } : null;
  }

  async put() {
    throw new Error('not used');
  }

  async delete() {
    throw new Error('not used');
  }

  async list(options: { prefix: string; limit: number }) {
    const objects = [...this.objects.entries()]
      .filter(([key]) => key.startsWith(options.prefix))
      .slice(0, options.limit)
      .map(([key, bytes]) => ({ key, size: bytes.byteLength, etag: 'etag', version: 'v1' }));
    return { objects, truncated: false };
  }
}

test('parses the real index.json format (no title, slash json, full-URL pdf)', async () => {
  const store = new RealFormatBucket();
  const library = await withBindings(bindings(store), () =>
    getStudyLibrary('jee-mains', 'PHYSICS'));
  const physics = library.subjects.find((subject) => subject.id === 'PHYSICS');
  assert.equal(physics?.books.length, 1);
  assert.equal(physics?.books[0].id, 'Physics_DC_Pandey');
  // Title is derived from the book id because the manifest has no top-level title.
  assert.equal(physics?.books[0].title, 'Physics DC Pandey');
  assert.equal(physics?.books[0].chapters[0].id, 'basic-mathematics');
  assert.equal(physics?.books[0].chapters[0].questionCount, 1);
});

test('resolves full-URL pdf and image keys to signed book-asset links', async () => {
  const store = new RealFormatBucket();
  const data = await withBindings(bindings(store), async () => {
    const chapter = await getStudyChapter('jee-mains', 'Physics_DC_Pandey', 'basic-mathematics');
    const pdf = await getStudyChapterPdf('jee-mains', 'Physics_DC_Pandey', 'basic-mathematics');
    return { chapter, pdf };
  });

  const trig = (data.chapter.sections.Exercises as Record<string, unknown>)
    ['Subjective Questions'] as Record<string, unknown>;
  const question = (trig.Trigonometry as Record<string, unknown>)['Question 1'] as { images: { src: string }[] };
  assert.match(question.images[0].src, /^https:\/\/myquizapp-api-development\.example\.workers\.dev\/api\/book-assets\?/);
  assert.equal(await verifyBookAssetUrl(new URL(question.images[0].src), bindings(store).ASSET_SIGNING_SECRET),
    'All_Exam_Data/JEE/Physics_DC_Pandey/Basic_Mathematics/images/Basic_Mathematics_afe9be550bd0_01.png');

  assert.equal(data.pdf.filename, 'Basic_Mathematics.pdf');
  assert.equal(await verifyBookAssetUrl(new URL(data.pdf.url), bindings(store).ASSET_SIGNING_SECRET),
    'All_Exam_Data/JEE/Physics_DC_Pandey/Basic_Mathematics/Basic_Mathematics.pdf');
});

test('rejects unknown chapter ids rather than reading arbitrary R2 paths', async () => {
  const store = new FakeBucket();
  await assert.rejects(
    withBindings(bindings(store), () => getStudyChapter('jee-mains', 'Physics_DC_Pandey', '../private')),
    { status: 404 },
  );
});

test('rejects unsupported exams', async () => {
  const store = new FakeBucket();
  await assert.rejects(
    withBindings(bindings(store), () => getStudyLibrary('unknown-exam')),
    { status: 400 },
  );
});
