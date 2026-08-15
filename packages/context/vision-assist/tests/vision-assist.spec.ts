import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { AttachmentId } from '@deepseek-ai/dsh-attachment'
import LlmRuntime, { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, LlmModelInfo, StreamChunk } from '@deepseek-ai/dsh-llm'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as VisionAssist from '../src/index.ts'

class ScriptedAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []

  constructor(
    private readonly response: StreamChunk[] | Error,
    private readonly catalog: LlmModelInfo[] = [],
  ) { super() }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    if (this.response instanceof Error) throw this.response
    yield* this.response
  }

  override listModels(_provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.catalog)
  }
}

function textResponse(text: string): StreamChunk[] {
  return [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text },
    { type: 'block-end', index: 0, block: { type: 'text', text } },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
}

async function harness(
  vision: ScriptedAdapter,
  primary: ScriptedAdapter,
  config: Record<string, unknown> = { enabled: true, provider: 'vision', model: 'vision-model', maxTokens: 200 },
) {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, { agents: [] })
  ctx.llm.registerAdapter(['vision'], vision)
  ctx.llm.registerAdapter(['primary'], primary)
  await ctx.plugin(VisionAssist, config)
  return ctx
}

function imagePrompt() {
  return createUserMessage({
    content: [
      { type: 'text', text: 'What is shown?' },
      {
        type: 'image',
        attachment: {
          attachmentId: AttachmentId('image-1'),
          mediaType: 'image/png',
          bytes: 4,
          width: 1,
          height: 1,
        },
      },
    ],
    source: { kind: 'user' },
  })
}

describe('vision-assist', () => {
  it('persists visual analysis while sending an image-free shared history to the primary model', async () => {
    const vision = new ScriptedAdapter(textResponse('A terminal shows a build failure.'))
    const primary = new ScriptedAdapter(textResponse('I can help fix that.'))
    const ctx = await harness(vision, primary)
    const agent = ctx.agentLoop.create(SessionId('vision-shared-history'), { provider: 'primary', model: 'text-model' })

    agent.followup(imagePrompt())
    await agent.whenIdle()

    expect(vision.requests).toHaveLength(1)
    expect(vision.requests[0]!.messages.some(message => message.content.some(block => block.type === 'image'))).toBe(true)
    expect(vision.requests[0]!.system).toContain('USER INTENT:\nWhat is shown?')
    expect(primary.requests).toHaveLength(1)
    expect(primary.requests[0]!.messages.some(message => message.content.some(block => block.type === 'image'))).toBe(false)
    expect(JSON.stringify(primary.requests[0]!.messages)).toContain('A terminal shows a build failure.')
    const logged = agent.session.events.filter(event => event.type === 'user/message')
    expect(logged.some(event => event.type === 'user/message' && event.data.content.some(block => block.type === 'image'))).toBe(true)
    expect(logged.some(event => event.type === 'user/message'
      && event.data.source.kind === 'plugin'
      && event.data.source.plugin === 'vision-assist'
      && JSON.stringify(event.data.content).includes('A terminal shows a build failure.'))).toBe(true)
  })

  it('records an unavailable notice and keeps the primary request text-only when the visual route fails', async () => {
    const vision = new ScriptedAdapter(new Error('vision offline'))
    const primary = new ScriptedAdapter(textResponse('I only received the text context.'))
    const ctx = await harness(vision, primary)
    const agent = ctx.agentLoop.create(SessionId('vision-fallback'), { provider: 'primary', model: 'text-model' })

    agent.followup(imagePrompt())
    await agent.whenIdle()

    expect(primary.requests).toHaveLength(1)
    expect(primary.requests[0]!.messages.some(message => message.content.some(block => block.type === 'image'))).toBe(false)
    expect(JSON.stringify(primary.requests[0]!.messages)).toContain('Visual analysis was unavailable for this image.')
  })

  it('uses a trusted provider\'s undeclared model for vision', async () => {
    const vision = new ScriptedAdapter(textResponse('A chart shows rising sales.'), [
      { provider: 'vision', id: 'opencode-model', name: 'Opencode' },
    ])
    const primary = new ScriptedAdapter(textResponse('ok'))
    const ctx = await harness(vision, primary, { enabled: true, maxTokens: 200, visionProviders: ['vision'] })
    const agent = ctx.agentLoop.create(SessionId('vision-trust'), { provider: 'primary', model: 'text-model' })

    agent.followup(imagePrompt())
    await agent.whenIdle()

    expect(vision.requests).toHaveLength(1)
    expect(vision.requests[0]!.provider).toBe('vision')
    expect(vision.requests[0]!.model).toBe('opencode-model')
    expect(JSON.stringify(primary.requests[0]!.messages)).toContain('A chart shows rising sales.')
  })

  it('auto-discovers an image-capable model when no provider/model is configured', async () => {
    const vision = new ScriptedAdapter(textResponse('A chart shows rising sales.'), [
      { provider: 'vision', id: 'multi-model', name: 'Multi', inputModalities: ['text', 'image'] },
    ])
    const primary = new ScriptedAdapter(textResponse('ok'))
    const ctx = await harness(vision, primary, { enabled: true, maxTokens: 200 })
    const agent = ctx.agentLoop.create(SessionId('vision-auto-discover'), { provider: 'primary', model: 'text-model' })

    agent.followup(imagePrompt())
    await agent.whenIdle()

    expect(vision.requests).toHaveLength(1)
    expect(vision.requests[0]!.provider).toBe('vision')
    expect(vision.requests[0]!.model).toBe('multi-model')
    expect(JSON.stringify(primary.requests[0]!.messages)).toContain('A chart shows rising sales.')
  })

  it('fails over to the next configured route when the first fails', async () => {
    const first = new ScriptedAdapter(new Error('route down'))
    const second = new ScriptedAdapter(textResponse('A terminal shows a build failure.'))
    const primary = new ScriptedAdapter(textResponse('ok'))
    const ctx = new Context()
    await ctx.plugin(LlmRuntime)
    await ctx.plugin(SessionStore)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(AgentRegistry)
    await ctx.plugin(AgentLoop, { agents: [] })
    ctx.llm.registerAdapter(['vision'], first)
    ctx.llm.registerAdapter(['vision2'], second)
    ctx.llm.registerAdapter(['primary'], primary)
    await ctx.plugin(VisionAssist, {
      enabled: true,
      routes: [{ provider: 'vision', model: 'a' }, { provider: 'vision2', model: 'b' }],
      maxTokens: 200,
    })
    const agent = ctx.agentLoop.create(SessionId('vision-multi-route'), { provider: 'primary', model: 'text-model' })

    agent.followup(imagePrompt())
    await agent.whenIdle()

    expect(first.requests).toHaveLength(1)
    expect(second.requests).toHaveLength(1)
    expect(JSON.stringify(primary.requests[0]!.messages)).toContain('A terminal shows a build failure.')
  })
})
