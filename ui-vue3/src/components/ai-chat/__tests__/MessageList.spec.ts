/*
 * Licensed to the Apache Software Foundation (ASF) under one or more
 * contributor license agreements.  See the NOTICE file distributed with
 * this work for additional information regarding copyright ownership.
 * The ASF licenses this file to You under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with
 * the License.  You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { mount } from '@vue/test-utils'
import { describe, expect, it, vi, afterEach } from 'vitest'
import MarkdownIt from 'markdown-it'
import MessageList from '../MessageList.vue'
import { DEFAULT_AI_CHAT_LABELS, type ChatMessage } from '../types'

const md = new MarkdownIt({ html: false })

const user = (id: string, content: string): ChatMessage => ({
  id,
  content,
  role: 'user',
  timestamp: Number(id)
})

const assistant = (id: string, content: string, type?: ChatMessage['type']): ChatMessage => ({
  id,
  content,
  role: 'assistant',
  timestamp: Number(id),
  type
})

const mountList = (messages: ChatMessage[], lastUserMessage = '') =>
  mount(MessageList, {
    props: {
      messages,
      isAiThinking: false,
      isLoading: false,
      lastUserMessage,
      md,
      labels: DEFAULT_AI_CHAT_LABELS,
      suggestions: []
    },
    global: {
      stubs: {
        'a-button': { template: '<button class="retry-stub"><slot /></button>' }
      }
    }
  })

describe('MessageList retry affordance', () => {
  it('does not offer retry on a historical error', () => {
    const wrapper = mountList(
      [
        user('1', 'first question'),
        assistant('2', 'first failure', 'error'),
        user('3', 'second question'),
        assistant('4', 'second answer')
      ],
      'second question'
    )

    expect(wrapper.find('.retry-stub').exists()).toBe(false)
  })

  it('offers retry on the trailing error while retry state is available', () => {
    const wrapper = mountList(
      [user('1', 'question'), assistant('2', 'failure', 'error')],
      'question'
    )

    expect(wrapper.find('.retry-stub').exists()).toBe(true)
  })

  it('hides retry when the conversation no longer has retry state', () => {
    const wrapper = mountList([user('1', 'question'), assistant('2', 'failure', 'error')], '')

    expect(wrapper.find('.retry-stub').exists()).toBe(false)
  })
})

describe('MessageList interaction', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lets the user insert and edit a suggested question using a native button', async () => {
    const wrapper = mountList([])
    const content = 'Which instance timed out?'
    await wrapper.setProps({
      suggestions: [{ title: 'Timeouts', content, icon: '?', iconColor: 'teal' }]
    })
    await wrapper.get('button.question').trigger('click')
    expect(wrapper.emitted('suggestionClick')).toEqual([[content]])
  })

  it('renders a JSON code card even when the example contains event field names', () => {
    const source = '{"summary":"sample","usage":12}'
    const wrapper = mountList([assistant('2', '~~~json\n' + source + '\n~~~')])
    expect(wrapper.get('.snippet pre').text()).toBe(source)
    wrapper.unmount()
  })

  it('tracks completed steps locally, preserving formatting and the original answer', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const content = 'Start here\n\n1. **Check** the logs\n2. Compare <i>latency</i>\n\nEnd.'
    const wrapper = mountList([assistant('2', content)])
    await wrapper.setProps({ isAiThinking: true })
    expect(wrapper.find('.checklist').exists()).toBe(false)
    await wrapper.setProps({ isAiThinking: false })
    expect(wrapper.findAll('.checklist input')).toHaveLength(2)
    expect(wrapper.get('.checklist .step-text strong').text()).toBe('Check')
    expect(wrapper.get('.checklist ol').text()).toContain('<i>latency</i>')
    await wrapper.get('.checklist input').setValue(true)
    expect(wrapper.get('.counter').text()).toBe('1 / 2')
    await wrapper.get('.checklist-toggle').trigger('click')
    expect(wrapper.get('.checklist ol').isVisible()).toBe(false)
    await wrapper.get('.checklist-toggle').trigger('click')
    expect(wrapper.get<HTMLInputElement>('.checklist input').element.checked).toBe(true)
    await wrapper.get('.checklist .reset').trigger('click')
    expect(wrapper.get('.counter').text()).toBe('0 / 2')
    await wrapper.get('.byline button').trigger('click')
    expect(writeText).toHaveBeenCalledWith(content)
    wrapper.unmount()
  })

  it('keeps nested lists and lists starting at another number as Markdown', () => {
    const wrapper = mountList([
      assistant('2', '3. Third\n4. Fourth\n\n---\n\n1. One\n   - sub-item\n2. Two')
    ])
    expect(wrapper.find('.checklist').exists()).toBe(false)
    expect(wrapper.get('ol').attributes('start')).toBe('3')
    expect(wrapper.get('ol ul').text()).toContain('sub-item')
  })

  it('copies only code, preserving whitespace and treating HTML as text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const code = '<item>\n  value\n</item>\n'
    const wrapper = mountList([assistant('2', 'Before\n\n~~~xml\n' + code + '~~~\n\nAfter')])
    expect(wrapper.get('.snippet-title').text()).toContain('xml')
    expect(wrapper.find('.snippet item').exists()).toBe(false)
    expect(wrapper.text()).toContain('Before')
    expect(wrapper.text()).toContain('After')
    await wrapper.get('.snippet button').trigger('click')
    expect(writeText).toHaveBeenCalledWith(code)
    wrapper.unmount()
  })

  it('offers shortcuts only for the latest complete answer', async () => {
    const wrapper = mountList([assistant('1', 'answer')])
    await wrapper.setProps({
      followUps: [{ title: 'Verify', content: 'How?', icon: '?' }],
      isAiThinking: true
    })
    expect(wrapper.find('.follow-ups').exists()).toBe(false)
    await wrapper.setProps({ isAiThinking: false })
    expect(wrapper.find('.follow-ups').exists()).toBe(true)
    await wrapper.setProps({
      messages: [assistant('1', 'answer'), assistant('2', 'offline', 'error')]
    })
    expect(wrapper.find('.follow-ups').exists()).toBe(false)
  })

  it('copies the original Markdown only after the response finishes', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const answer = '1. **Check** the provider'
    const wrapper = mountList([user('1', 'question'), assistant('2', answer)])
    await wrapper.setProps({ isAiThinking: true })
    expect(wrapper.find('.byline button').exists()).toBe(false)
    expect(wrapper.find('.progress').exists()).toBe(true)
    await wrapper.setProps({ isAiThinking: false })
    expect(wrapper.get('.markdown-body ol strong').text()).toBe('Check')
    await wrapper.get('.byline button').trigger('click')
    expect(writeText).toHaveBeenCalledWith(answer)
    wrapper.unmount()
  })
})
