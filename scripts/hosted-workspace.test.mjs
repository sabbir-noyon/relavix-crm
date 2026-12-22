import assert from 'node:assert/strict';
import test from 'node:test';
import { readHostedFixtureEnvironment } from './hosted-workspace.mjs';

const fixtureConnection =
  'postgresql://relavix_runtime:placeholder@ep-fictional.region.aws.neon.tech/relavix_crm_hosted?sslmode=verify-full';
const env = {
  RELAVIX_HOSTED_FIXTURE_DATABASE_URL: fixtureConnection,
  RELAVIX_HOSTED_OWNER_PASSWORD: 'fictional-owner-placeholder',
  RELAVIX_HOSTED_REVIEWER_PASSWORD: 'fictional-reviewer-placeholder',
};

test('hosted fixture requires an explicit certificate-verified direct runtime connection', () => {
  assert.equal(
    readHostedFixtureEnvironment(env).databaseUrl,
    fixtureConnection,
  );
  const rejected = [
    fixtureConnection.replace('ep-fictional.region.aws.neon.tech', '127.0.0.1'),
    fixtureConnection.replace('ep-fictional.', 'ep-fictional-pooler.'),
    fixtureConnection.replace('relavix_crm_hosted', 'relavix_crm_owner_qa'),
    fixtureConnection.replace('relavix_runtime', 'neon_owner'),
    fixtureConnection.replace('verify-full', 'require'),
    `${fixtureConnection}&sslmode=disable`,
    `${fixtureConnection}&uselibpqcompat=true`,
    `${fixtureConnection}&host=127.0.0.1`,
  ];
  for (const databaseUrl of rejected) {
    assert.throws(
      () =>
        readHostedFixtureEnvironment({
          ...env,
          RELAVIX_HOSTED_FIXTURE_DATABASE_URL: databaseUrl,
        }),
      /certificate-verified Neon connection/,
    );
  }
  assert.throws(
    () =>
      readHostedFixtureEnvironment({
        DATABASE_URL: fixtureConnection,
      }),
    /certificate-verified Neon connection/,
  );
});

test('hosted fixture requires separate long operator and reviewer passphrases', () => {
  for (const reviewerPassword of [
    'too-short',
    'whitespace is rejected by policy',
    env.RELAVIX_HOSTED_OWNER_PASSWORD,
  ]) {
    assert.throws(
      () =>
        readHostedFixtureEnvironment({
          ...env,
          RELAVIX_HOSTED_REVIEWER_PASSWORD: reviewerPassword,
        }),
      /distinct owner and reviewer passphrases/,
    );
  }
});
