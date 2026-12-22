import { readFileSync } from 'node:fs';
import * as core from '@actions/core';
import { context, getOctokit } from '@actions/github';
import { type Config, parseConfig } from './config.ts';
import { notify } from './discord.ts';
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

function targetOf(config: Config, to: string): Target {
  if (isShallow()) throw new Error('커밋 이력이 모두 필요합니다. actions/checkout에 `fetch-depth: 0`을 넣으세요.');
  return {
    octokit: getOctokit(core.getInput('token', { required: true })),
    config,
    branches: { ...config.branches, to },
  };
}

/** 발행하고 결과를 출력과 Discord 로 알린다. */
async function release(...args: Parameters<typeof publish>) {
  const { owner, repo } = context.repo;
  const webhook = core.getInput('discord_webhook');
  if (webhook) core.setSecret(webhook);
  try {
    const released = await publish(...args);
    setOutputs(released);
    await notify(webhook, `🚀 **${repo}** \`${released.version}\` 릴리스\n${released.url}`);
  } catch (error) {
    const runUrl = `${context.serverUrl}/${owner}/${repo}/actions/runs/${context.runId}`;
    await notify(webhook, `❌ **${repo}** 릴리스 실패\n${(error as Error).message}\n${runUrl}`);
    throw error;
  }
}

const releaseBranch = (config: Config) =>
  config.branches.to ?? (context.payload.repository?.default_branch as string);

async function onPullRequest(pull: NonNullable<typeof context.payload.pull_request>) {
  const { owner, repo } = context.repo;
  if (pull.head.repo?.full_name !== `${owner}/${repo}`) return core.info('fork에서 온 PR이라 건너뜁니다.');
  const config = readConfig();
  const to = releaseBranch(config);
  if (pull.head.ref !== config.branches.from || pull.base.ref !== to) {
    return core.info('릴리스 PR이 아니라 건너뜁니다.');
  }
  if (context.payload.action !== 'closed') return preview(targetOf(config, to), pull.number);
  if (!pull.merged) return core.info('머지하지 않고 닫아 건너뜁니다.');
  await release(targetOf(config, to), pull.merge_commit_sha as string, { pullNumber: pull.number });
}

async function onButton() {
  const config = readConfig();
  const to = releaseBranch(config);
  if (context.ref !== `refs/heads/${to}`) {
    throw new Error(`\`${to}\` 브랜치에서만 릴리스할 수 있습니다. 실행할 때 브랜치를 \`${to}\`(으)로 고르세요.`);
  }
  // `1.0.0` 처럼 v를 빼고 적어도 받는다.
  const requested = core.getInput('version').replace(/^(?=\d)/, 'v');
  await release(targetOf(config, to), context.sha, requested ? { requested } : {});
}

async function run() {
  if (context.payload.pull_request) return onPullRequest(context.payload.pull_request);
  if (context.eventName === 'workflow_dispatch') return onButton();
  throw new Error(`\`${context.eventName}\` 이벤트는 지원하지 않습니다.`);
}

run().catch((error: unknown) => core.setFailed(error instanceof Error ? error.message : String(error)));
