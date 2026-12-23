import * as core from '@actions/core';
import { context, getOctokit } from '@actions/github';
import type { Config } from './config.ts';
import type { Texts } from './texts.ts';

export interface CheckRun {
  name: string;
  status: string;
  conclusion: string | null;
  app: { id: number } | null;
  check_suite: { id: number } | null;
}

export interface CheckSummary {
  hasFailed: boolean;
  reasons: string[];
}

const FAILED = ['failure', 'timed_out', 'startup_failure', 'action_required'];
const PASSED = ['success', 'neutral', 'skipped'];
const MAX_NAMES = 10;
const MAX_NAME_LENGTH = 80;
/** 한 이벤트로 함께 시작한 workflow 의 시각 차이. 이보다 늦으면 다시 실행한 것으로 본다. */
const SAME_EVENT_MS = 5_000;
/** workflow 가 끝난 뒤 `workflow_run` 실행이 만들어질 때까지의 시간. 실제로는 2~3초다. */
const CHAIN_MS = 5_000;

const isSame = (a: CheckRun, b: CheckRun) => a.name === b.name && a.app?.id === b.app?.id;

/** 봇 자신의 체크와, 나중에 다시 실행해 낡은 체크를 뺀다. */
export function latestChecks(runs: CheckRun[], suites: { id: number; created_at: string }[], own: CheckRun): CheckRun[] {
  const createdAt = new Map(suites.map((suite) => [suite.id, Date.parse(suite.created_at)]));
  const timeOf = (run: CheckRun) => createdAt.get(run.check_suite?.id ?? 0) ?? 0;
  // 다른 workflow 에 이름이 같은 체크가 있을 수 있어, 함께 시작한 것은 모두 남긴다.
  return runs.filter(
    (run) =>
      !isSame(run, own) && !runs.some((other) => isSame(run, other) && timeOf(other) - timeOf(run) > SAME_EVENT_MS),
  );
}

/** 코드 표시로 감싸 Markdown 이나 멘션으로 읽히지 않게 한다. */
function nameList(checks: string[], t: Texts): string {
  const names = checks.map((name) => {
    const letters = [...name.replaceAll('`', "'").replace(/\s+/g, ' ')];
    return `\`${letters.slice(0, MAX_NAME_LENGTH).join('')}${letters.length > MAX_NAME_LENGTH ? '…' : ''}\``;
  });
  const rest = names.length - MAX_NAMES;
  return names.slice(0, MAX_NAMES).join(', ') + (rest > 0 ? ` ${t.more(rest)}` : '');
}

/** 체크 결과를 위험도의 이유로 바꾼다. 모두 통과했으면 이유가 없다. */
export function summarizeChecks(runs: CheckRun[], t: Texts): CheckSummary {
  if (runs.every(({ conclusion }) => conclusion === 'skipped')) {
    return { hasFailed: false, reasons: [t.checks.none] };
  }
  const running = runs.filter(({ status }) => status !== 'completed');
  const completed = runs.filter(({ status }) => status === 'completed');
  const failed = completed.filter(({ conclusion }) => FAILED.includes(conclusion ?? ''));
  // 취소는 실패가 아니지만 결과가 없다. 모르는 결과도 통과로 보지 않는다.
  const stopped = completed.filter(({ conclusion }) => ![...FAILED, ...PASSED].includes(conclusion ?? ''));
  const reason = (label: 'failed' | 'running' | 'stopped', group: CheckRun[]) => {
    const names = [...new Set(group.map(({ name }) => name))];
    return names.length > 0 ? [t.checks[label](nameList(names, t), names.length)] : [];
  };
  return {
    hasFailed: failed.length > 0,
    reasons: [
      ...reason('failed', failed),
      ...reason('running', running),
      ...reason('stopped', stopped),
    ],
  };
}

/** 커밋의 체크 결과를 읽는다. 읽지 못해도 미리보기는 계속한다. */
export async function readChecks(sha: string, t: Texts): Promise<CheckSummary> {
  try {
    // App 에 권한을 더하지 않게 기본 토큰으로 읽는다.
    const octokit = getOctokit(core.getInput('check_token', { required: true }));
    const commit = { ...context.repo, ref: sha, per_page: 100 };
    const [runs, suites, { data: own }] = await Promise.all([
      octokit.paginate(octokit.rest.checks.listForRef, { ...commit, filter: 'latest' }),
      octokit.paginate(octokit.rest.checks.listSuitesForRef, commit),
      octokit.rest.checks.get({ ...context.repo, check_run_id: Number(core.getInput('check_run_id')) }),
    ]);
    return summarizeChecks(latestChecks(runs, suites as { id: number; created_at: string }[], own), t);
  } catch (error) {
    core.warning(`체크 결과를 읽지 못했습니다: ${(error as Error).message}`);
    return { hasFailed: false, reasons: [t.checks.unread] };
  }
}

/** 끝난 workflow 가 릴리스 PR에 반영할 CI인지, 알릴 배포인지 정한다. 설정에 없는 이름이면 비운다. */
export function workflowRunKind(
  run: { name: string; event: string; head_repository: { full_name: string } | null },
  { ci, deploy }: Pick<Config, 'ci' | 'deploy'>,
  repo: string,
): 'ci' | 'deploy' | undefined {
  if (ci.includes(run.name)) return run.head_repository?.full_name === repo ? 'ci' : undefined;
  return deploy.includes(run.name) && run.event !== 'pull_request' ? 'deploy' : undefined;
}

interface Suite {
  head_sha: string;
  head_branch: string | null;
  status: string | null;
  updated_at: string | null;
  app: { slug?: string } | null;
}

/** `createdAt` 직전에 끝난 workflow 가 모두 `release` 의 것인지. 다른 커밋이나 브랜치의 것이 섞이면 알 수 없다. */
export function isStartedBy(suites: Suite[], createdAt: string, release: { sha: string; refs: string[] }): boolean {
  const ended = suites.filter(({ app, status, updated_at }) => {
    const elapsed = Date.parse(createdAt) - Date.parse(updated_at ?? '');
    return app?.slug === 'github-actions' && status === 'completed' && elapsed >= 0 && elapsed <= CHAIN_MS;
  });
  return (
    ended.length > 0 &&
    ended.every(({ head_sha, head_branch }) => head_sha === release.sha && release.refs.includes(head_branch ?? ''))
  );
}

/** `workflow_run` 으로 시작한 배포가 릴리스한 커밋의 것인지. 이벤트에 배포한 커밋이 없어 시각으로 확인한다. */
export async function isReleaseDeploy(
  run: { head_sha: string; created_at: string },
  release: { sha: string; refs: string[] },
): Promise<boolean> {
  try {
    const octokit = getOctokit(core.getInput('check_token', { required: true }));
    const suites = await Promise.all(
      [...new Set([release.sha, run.head_sha])].map((ref) =>
        octokit.paginate(octokit.rest.checks.listSuitesForRef, { ...context.repo, ref, per_page: 100 }),
      ),
    );
    return isStartedBy(suites.flat() as Suite[], run.created_at, release);
  } catch (error) {
    core.warning(`배포를 시작한 workflow를 확인하지 못했습니다: ${(error as Error).message}`);
    return false;
  }
}
