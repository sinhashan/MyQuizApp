import assert from 'node:assert/strict';
import test from 'node:test';

import { withBindings, type Bindings } from '../src/config/env.ts';
import {
  getNcertExerciseIndex,
  getNcertExercisePdf,
  getNcertExerciseQuestion,
} from '../src/services/ncert-books.service.ts';
import { verifyAssetUrl } from '../src/utils/media.ts';
import type { BucketMetadata, PrivateBucket } from '../src/types/platform.ts';

const chapter = {
  class_number: 11,
  chapter_number: 1,
  chapter_name: 'Some Basic Concepts of Chemistry',
  questions: [
    { number: '1.1', question_html: '<p>Question <sub>one</sub></p>', solution_html: '<p>Solution one</p>' },
    { number: '1.2', question_html: '<p>Question two</p>', solution_html: '<p>Solution two</p>' },
  ],
};

class FakeBucket implements PrivateBucket {
  readonly objects = new Map<string, Uint8Array>([
    [
      'NCERT_Data/NCERT_Exercise_Questions/Chemistry/class-11/chapter-01.json',
      new TextEncoder().encode(JSON.stringify(chapter)),
    ],
    [
      'NCERT_Data/NCERT_Exercise_Questions/Chemistry/class-11/chapter-01.pdf',
      new Uint8Array([37, 80, 68, 70]),
    ],
    [
      'NCERT_Data/NCERT_Exercise_Questions/physics/class-11/chapter-01.json',
      new TextEncoder().encode(JSON.stringify({
        ...chapter,
        chapter_name: 'Physical World',
      })),
    ],
    [
      'NCERT_Data/NCERT_Exercise_Questions/physics/class-11/chapter-01.pdf',
      new Uint8Array([37, 80, 68, 70]),
    ],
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

test('lists NCERT chemistry chapters and preserves the source question HTML', async () => {
  const store = new FakeBucket();
  const data = await withBindings(bindings(store), async () => {
    const index = await getNcertExerciseIndex('CHEMISTRY');
    const question = await getNcertExerciseQuestion('CHEMISTRY', '11', 'chapter-01.json', 2);
    return { index, question };
  });

  assert.equal(data.index.classes[0].chapters[0].code, 'CH-01');
  assert.equal(data.index.classes[0].chapters[0].title, chapter.chapter_name);
  assert.equal(data.index.classes[0].chapters[0].questionCount, 2);
  assert.equal(data.question.question.number, '1.2');
  assert.equal(data.question.question.question_html, chapter.questions[1].question_html);
  assert.equal(data.question.question.solution_html, chapter.questions[1].solution_html);
  assert.equal(data.question.hasMore, false);
});

test('signs an available chapter PDF and rejects an unlisted chapter', async () => {
  const store = new FakeBucket();
  const result = await withBindings(bindings(store), () =>
    getNcertExercisePdf('CHEMISTRY', '11', 'chapter-01.pdf'));
  const signedUrl = new URL(result.url);
  assert.equal(result.title, chapter.chapter_name);
  assert.equal(
    await verifyAssetUrl(signedUrl, bindings(store).ASSET_SIGNING_SECRET),
    'NCERT_Data/NCERT_Exercise_Questions/Chemistry/class-11/chapter-01.pdf',
  );
  await assert.rejects(
    withBindings(bindings(store), () =>
      getNcertExerciseQuestion('CHEMISTRY', '11', 'chapter-99.json', 1)),
    { status: 404 },
  );
});

test('a forced NCERT refresh bypasses the five-minute catalog cache', async () => {
  const store = new FakeBucket();
  const chapterTwo = {
    class_number: 11,
    chapter_number: 2,
    chapter_name: 'Newly uploaded chapter',
    questions: [
      { number: '2.1', question_html: '<p>Question two</p>', solution_html: '<p>Solution two</p>' },
    ],
  };
  await withBindings(bindings(store), async () => {
    await getNcertExerciseIndex('CHEMISTRY');
    store.objects.set(
      'NCERT_Data/NCERT_Exercise_Questions/Chemistry/class-11/chapter-02.json',
      new TextEncoder().encode(JSON.stringify(chapterTwo)),
    );
    const refreshed = await getNcertExerciseIndex('CHEMISTRY', true);
    assert.equal(refreshed.classes[0].chapters.length, 2);
    assert.equal(refreshed.classes[0].chapters[1].title, chapterTwo.chapter_name);
  });

  test('lists lowercase physics R2 folders and signs their lowercase PDF key', async () => {
    const store = new FakeBucket();
    const result = await withBindings(bindings(store), async () => {
      const index = await getNcertExerciseIndex('PHYSICS');
      const pdf = await getNcertExercisePdf('PHYSICS', '11', 'chapter-01.pdf');
      return { index, pdf };
    });
    assert.equal(result.index.classes[0].chapters[0].title, 'Physical World');
    assert.equal(result.index.classes[0].chapters[0].pdfAvailable, true);
    assert.equal(
      await verifyAssetUrl(new URL(result.pdf.url), bindings(store).ASSET_SIGNING_SECRET),
      'NCERT_Data/NCERT_Exercise_Questions/physics/class-11/chapter-01.pdf',
    );
  });
});
