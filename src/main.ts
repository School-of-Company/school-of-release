import { readFileSync } from 'node:fs';
import * as core from '@actions/core';
import { context, getOctokit } from '@actions/github';
import { isReleaseDeploy, workflowRunKind } from './checks.ts';
import { commentOnPulls } from './comment.ts';
import { CONFIG_PATH, type Config, parseConfig } from './config.ts';
import { deployMessage, notify, targetName, unhealthyMessage } from './discord.ts';
import { commitAt, isShallow, tagsAt } from './git.ts';
import { isPullRefused } from './github.ts';
import { isHealthy } from './health.ts';
import { openedPull, openPull, publish, refresh, type Released, schemeOf, type Target } from './release.ts';
import { findReminder, scheduledTasks } from './remind.ts';
import { findNewer, openRevert } from './revert.ts';
import { latestTag } from './scheme.ts';
import { TEXTS, type Texts } from './texts.ts';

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
  if (isShallow()) throw new Error(TEXTS[config.language].errors.shallow);
  return {
    octokit: getOctokit(core.getInput('token', { required: true })),
    config,
    branches: { ...config.branches, to },
  };
}

function webhookUrl(config: Config) {
  const webhook = core.getInput('discord_webhook');
  if (webhook) core.setSecret(webhook);
  return config.discord ? webhook : '';
}

const discordTexts = (config: Config): Texts['discord'] => TEXTS[config.language].discord;
const runUrl = () => `${context.serverUrl}/${context.repo.owner}/${context.repo.repo}/actions/runs/${context.runId}`;

type FailureTitle = 'releaseFailed' | 'openFailed' | 'remindFailed';

/** 실패하면 Discord 로 알리고 다시 던진다. */
async function notifyFailure<T>(config: Config, title: FailureTitle, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    await notify(webhookUrl(config), `${discordTexts(config)[title](targetName(context.repo.repo))}\n${(error as Error).message}\n${runUrl()}`);
    throw error;
  }
}

/** 발행하고 결과를 출력과 Discord, PR 댓글로 알린다. */
const release = (...[target, sha, source]: Parameters<typeof publish>) =>
  notifyFailure(target.config, 'releaseFailed', async () => {
    const released = await publish(target, sha, source);
    setOutputs(released);
    const title = discordTexts(target.config).released(targetName(context.repo.repo, released.version));
    await notify(webhookUrl(target.config), `${title}\n${released.url}`);
    if (target.config.comment) await commentOnPulls(target.octokit, released, TEXTS[target.config.language]);
  });

/** 릴리스 PR을 새로 열었으면 주소를 돌려준다. */
const openReleasePull = (config: Config) =>
  notifyFailure(config, 'openFailed', async () => {
    const url = await openPull(targetOf(config, releaseBranch(config)));
    if (url) await notify(webhookUrl(config), `${discordTexts(config).opened(targetName(context.repo.repo))}\n${url}`);
    return url;
  });

/** 릴리스가 밀렸으면 Discord 로 알린다. */
const remind = (config: Config, limits: NonNullable<Config['remind']>) =>
  notifyFailure(config, 'remindFailed', async () => {
    const message = await findReminder(targetOf(config, releaseBranch(config)), limits);
    if (!message) return;
    const webhook = webhookUrl(config);
    if (!webhook) return core.warning('릴리스가 밀렸지만 Discord 웹훅이 없어 알리지 못했습니다.');
    await notify(webhook, message);
  });

async function onSchedule() {
  const config = readConfig();
  const tasks = scheduledTasks(config);
  if (tasks.length === 0) core.info('일정에 할 일이 설정에 없어 건너뜁니다. 필요하면 `open`이나 `remind`를 적으세요.');
  for (const task of tasks) {
    if (task === 'open' && (await openReleasePull(config))) return;
    if (task === 'remind' && config.remind) await remind(config, config.remind);
  }
}

// 일정으로 실행하면 이벤트에 레포 정보가 없을 수 있다. 일정은 늘 기본 브랜치에서 실행된다.
const releaseBranch = (config: Config): string =>
  config.branches.to ?? context.payload.repository?.default_branch ?? context.ref.replace('refs/heads/', '');

async function onPullRequest(pull: NonNullable<typeof context.payload.pull_request>) {
  const { owner, repo } = context.repo;
  if (pull.head.repo?.full_name !== `${owner}/${repo}`) return core.info('fork에서 온 PR이라 건너뜁니다.');
  const config = readConfig();
  const to = releaseBranch(config);
  if (pull.head.ref !== config.branches.from || pull.base.ref !== to) {
    return core.info('릴리스 PR이 아니라 건너뜁니다.');
  }
  if (context.payload.action !== 'closed') return refresh(targetOf(config, to), pull.number);
  if (!pull.merged) return core.info('머지하지 않고 닫아 건너뜁니다.');
  await release(targetOf(config, to), pull.merge_commit_sha as string, { pullNumber: pull.number });
}

async function onButton() {
  const config = readConfig();
  const to = releaseBranch(config);
  const { from } = config.branches;
  if (from && context.ref === `refs/heads/${from}`) {
    // 버전은 PR 제목이나 파일로 정한다. 조용히 버리면 적은 버전으로 릴리스된다고 오해한다.
    if (core.getInput('version')) {
      const how = config.file ? `\`${config.file}\`의 버전을 고치세요` : 'PR 제목을 원하는 버전으로 바꾸세요';
      throw new Error(`릴리스 PR을 열 때는 버전을 비우고, ${how}.`);
    }
    await openReleasePull(config);
    return;
  }
  if (context.ref !== `refs/heads/${to}`) {
    const open = from ? ` 릴리스 PR을 열려면 \`${from}\`을(를) 고르세요.` : '';
    throw new Error(`\`${to}\` 브랜치에서만 릴리스할 수 있습니다. 실행할 때 브랜치를 \`${to}\`(으)로 고르세요.${open}`);
  }
  // `1.0.0` 처럼 v를 빼고 적어도 받는다.
  const requested = core.getInput('version').replace(/^(?=\d)/, 'v');
  await release(targetOf(config, to), context.sha, requested ? { requested } : {});
}

type DeployRun = Parameters<typeof deployMessage>[2] & Parameters<typeof isReleaseDeploy>[0] & { event: string };

/** 다른 workflow 로 하는 배포가 끝나면 그 커밋의 버전과 결과를 알린다. */
async function onDeploy(config: Config, run: DeployRun) {
  if (run.conclusion === 'skipped') return core.info('건너뛴 배포라 알리지 않습니다.');
  // 다른 workflow 뒤에 시작한 실행의 `head_sha` 는 배포한 커밋이 아니라 기본 브랜치의 최신 커밋이다.
  const isChained = run.event === 'workflow_run';
  const to = releaseBranch(config);
  const sha = isChained ? commitAt(`origin/${to}`) : run.head_sha;
  const version = latestTag(schemeOf(config), tagsAt(sha));
  if (!version) {
    return core.info(
      isChained
        ? `\`${to}\`의 최신 커밋에 버전이 없어, 어느 버전의 배포인지 알 수 없습니다. 알리지 않습니다.`
        : '릴리스하지 않은 커밋의 배포라 알리지 않습니다.',
    );
  }
  if (isChained && !(await isReleaseDeploy(run, { sha, refs: [to, version] }))) {
    return core.info(`\`${version}\`의 workflow가 끝나고 바로 시작한 배포인지 확실하지 않아 알리지 않습니다.`);
  }
  await notify(webhookUrl(config), deployMessage(context.repo.repo, version, run, TEXTS[config.language]));
  if (config.health && run.conclusion === 'success') await checkHealth(config, config.health, version, sha);
}

/** 배포한 서버가 비정상이면 되돌리기 PR을 열고 알린다. 머지와 배포는 사람이 한다. */
async function checkHealth(config: Config, health: NonNullable<Config['health']>, version: string, sha: string) {
  if (await isHealthy(health)) return core.info(`\`${version}\` 배포 후 상태가 정상입니다.`);
  core.warning(`\`${version}\` 배포 후 상태 확인에 실패했습니다.`);
  const result: Parameters<typeof unhealthyMessage>[3] = {};
  try {
    const target = targetOf(config, releaseBranch(config));
    const newer = await findNewer(target, version);
    if (newer) {
      result.newer = newer;
      core.info(`더 높은 버전 \`${newer}\`이(가) 있어 되돌리기 PR을 열지 않습니다.`);
    } else {
      result.pullUrl = await openRevert(target, version, sha);
    }
  } catch (error) {
    core.warning(`되돌리기 PR을 열지 못했습니다: ${(error as Error).message}`);
    if (isPullRefused(error)) result.reason = TEXTS[config.language].errors.notPermitted;
  }
  const message = unhealthyMessage(context.repo.repo, version, runUrl(), result, TEXTS[config.language]);
  await notify(webhookUrl(config), message);
}

/** CI가 끝나면 릴리스 PR의 체크 결과를 고친다. */
async function onCi(config: Config, headSha: string) {
  if (!config.risk || !config.checks) return core.info('설정에서 `risk`나 `checks`가 꺼져 있어 건너뜁니다.');
  const target = targetOf(config, releaseBranch(config));
  const pull = await openedPull(target);
  if (pull?.head.sha !== headSha) return core.info('열린 릴리스 PR의 최신 커밋이 아니라 건너뜁니다.');
  await refresh(target, pull.number);
}

/** `to` 브랜치가 바뀌면 열린 릴리스 PR을 다시 확인한다. 릴리스 PR을 머지해도 실행된다. */
async function onPush() {
  const config = readConfig();
  const target = targetOf(config, releaseBranch(config));
  const pull = await openedPull(target);
  if (!pull) return core.info('열린 릴리스 PR이 없어 건너뜁니다.');
  await refresh(target, pull.number);
}

type WorkflowRun = DeployRun & Parameters<typeof workflowRunKind>[0];

async function onWorkflowRun(run: WorkflowRun) {
  const config = readConfig();
  const kind = workflowRunKind(run, config, `${context.repo.owner}/${context.repo.repo}`);
  if (kind === 'ci') return onCi(config, run.head_sha);
  if (kind === 'deploy') return onDeploy(config, run);
  core.info(`\`${run.name}\`은(는) 설정의 \`ci\`와 \`deploy\`에 없거나, fork 또는 PR에서 실행되어 건너뜁니다.`);
}

async function run() {
  if (context.payload.pull_request) return onPullRequest(context.payload.pull_request);
  if (context.eventName === 'workflow_dispatch') return onButton();
  if (context.eventName === 'workflow_run') return onWorkflowRun(context.payload.workflow_run);
  if (context.eventName === 'schedule') return onSchedule();
  if (context.eventName === 'push') return onPush();
  throw new Error(`\`${context.eventName}\` 이벤트는 지원하지 않습니다.`);
}

run().catch((error: unknown) => core.setFailed(error instanceof Error ? error.message : String(error)));
