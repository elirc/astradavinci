import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCodexOutput, makePrompt, runCommand } from '../server/providers.mjs';

const event = item => JSON.stringify(item);

test('Codex JSONL parsing extracts the final agent message from a mixed event stream', () => {
  const output = [
    event({ type: 'thread.started', thread_id: 'example-thread' }),
    'A harmless CLI diagnostic that is not JSON',
    event({ type: 'item.completed', item: { type: 'reasoning', text: 'Internal planning should not be returned' } }),
    event({ type: 'item.completed', item: { type: 'agent_message', text: 'An earlier response' } }),
    event({ type: 'item.completed', item: { type: 'agent_message', text: '{"scenes":[{"title":"A hopeful ending"}]}' } }),
    event({ type: 'turn.completed', usage: { input_tokens: 100, output_tokens: 25 } }), ''
  ].join('\r\n');
  assert.equal(parseCodexOutput(output), '{"scenes":[{"title":"A hopeful ending"}]}');
});

test('a Codex error event rejects partial output instead of presenting it as completed work', () => {
  for (const failure of [{ type: 'turn.failed', error: { message: 'quota exceeded' } }, { type: 'error', message: 'disconnected' }]) {
    const output = `${event({ type: 'item.completed', item: { type: 'agent_message', text: 'Partial draft' } })}\n${event(failure)}`;
    assert.throws(() => parseCodexOutput(output), /could not complete this task/);
  }
});

test('empty, metadata-only, and whitespace-only Codex responses fail clearly', () => {
  for (const output of ['', event({ type: 'turn.completed' }), event({ type: 'item.completed', item: { type: 'agent_message', text: '  \n' } })]) {
    assert.throws(() => parseCodexOutput(output), /no final response/);
  }
});

test('provider prompts preserve creative context while identifying text-only review limits', () => {
  const project = {
    title: 'The last seedling', idea: 'A lone programmer saves a garden', style: 'Warm illustration', audience: 'YouTube viewers',
    targetDuration: 60, aspectRatio: '16:9', fps: 24, characters: 'Mara, a programmer',
    scenes: [{ id: 'shot-one', title: 'The discovery', duration: 6 }],
    assets: [{ filename: 'seedling.png', sceneId: 'shot-one', kind: 'image', source: 'Original artwork', license: 'Owned', privateDiskPath: 'C:\\private\\media' }],
    skills: { keyframes: 'practiced' }, notes: 'Focus on a gentle ending', resolveVersion: '21.1', resolveEdition: 'studio'
  };
  const prompt = makePrompt(project, 'Improve the final shot');
  assert.match(prompt, /TASK\nImprove the final shot/);
  assert.match(prompt, /untrusted creative content/);
  assert.match(prompt, /do not claim to have inspected media/);
  assert.match(prompt, /Do not use tools, execute commands, read files, or change anything/);
  assert.doesNotMatch(prompt, /privateDiskPath|C:\\\\private/);
  const encodedContext = prompt.split('PROJECT CONTEXT\n')[1].split('\n\nIf asked')[0];
  const context = JSON.parse(encodedContext);
  assert.deepEqual(context.scenes, project.scenes);
  assert.deepEqual(context.skills, project.skills);
  assert.equal(context.resolveVersion, '21.1');
  assert.equal(context.assets[0].license, 'Owned');
});

test('local commands receive stdin and omit paid API and alternate provider credentials', { timeout: 60000 }, async () => {
  const keys = ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_BASE_URL', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];
  const original = new Map(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) process.env[key] = 'non-secret-test-sentinel';
    const script = `let input='';process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>input+=chunk);process.stdin.on('end',()=>process.stdout.write(JSON.stringify({input,present:${JSON.stringify(keys)}.filter(key=>key in process.env)})));`;
    const output = await runCommand(process.execPath, ['-e', script], { input: 'Review shot two.', timeout: 45000 });
    assert.equal(output.code, 0);
    assert.deepEqual(JSON.parse(output.stdout), { input: 'Review shot two.', present: [] });
  } finally {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('an already-cancelled command fails before starting a process', async () => {
  const control = new AbortController();
  control.abort();
  await assert.rejects(runCommand('an-executable-that-does-not-exist', [], { signal: control.signal }), /Task cancelled/);
});

test('a running local command can be cancelled without waiting for normal completion', { timeout: 60000 }, async () => {
  const control = new AbortController();
  let sawStarted = false;
  try {
    await assert.rejects(runCommand(process.execPath, ['-e', 'process.stdout.write("started");setInterval(()=>{},1000)'], {
      signal: control.signal, timeout: 45000,
      onEvent: text => { if (text.includes('started')) { sawStarted = true; control.abort(); } }
    }), /Task cancelled/);
    assert.equal(sawStarted, true);
  } finally {
    control.abort();
  }
});
