import { readFileSync } from 'node:fs';
import * as core from '@actions/core';
import { context, getOctokit } from '@actions/github';
import { parseConfig } from './config.ts';
import { isShallow } from './git.ts';
import { preview, publish, type Released, type Target } from './release.ts';

const CONFIG_PATH = '.github/school-of-release.yml';

function readConfig() {
  try {
    return parseConfig(readFileSync(CONFIG_PATH, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`\`${CONFIG_PATH}\` 파일이 없습니다. actions/checkout을 먼저 실행했는지도 확인하세요.`);
    }
    throw error;
  }
}

function setOutputs(released: Released) {
  core.setOutput('version', released.version.replace(/^v/, ''));
  core.setOutput('tag', released.version);
  core.setOutput('previous_tag', released.previous ?? '');
  core.setOutput('result', JSON.stringify(released));
}

async function run() {
  const pull = context.payload.pull_request;
  if (!pull) throw new Error(`\`${context.eventName}\` 이벤트는 지원하지 않습니다.`);
  const { owner, repo } = context.repo;
  if (pull.head.repo?.full_name !== `${owner}/${repo}`) return core.info('fork에서 온 PR이라 건너뜁니다.');

  const config = readConfig();
  const to = config.branches.to ?? (context.payload.repository?.default_branch as string);
  if (pull.head.ref !== config.branches.from || pull.base.ref !== to) {
    return core.info('릴리스 PR이 아니라 건너뜁니다.');
  }
  if (context.payload.action === 'closed' && !pull.merged) return core.info('머지하지 않고 닫아 건너뜁니다.');
  if (isShallow()) throw new Error('커밋 이력이 모두 필요합니다. actions/checkout에 `fetch-depth: 0`을 넣으세요.');

  const target: Target = {
    octokit: getOctokit(core.getInput('token', { required: true })),
    config,
    branches: { ...config.branches, to },
  };
  if (context.payload.action !== 'closed') return preview(target, pull.number);
  setOutputs(await publish(target, pull.merge_commit_sha as string, pull.number));
}

run().catch((error: unknown) => core.setFailed(error instanceof Error ? error.message : String(error)));
