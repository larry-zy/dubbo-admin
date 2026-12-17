<!--
  ~ Licensed to the Apache Software Foundation (ASF) under one or more
  ~ contributor license agreements.  See the NOTICE file distributed with
  ~ this work for additional information regarding copyright ownership.
  ~ The ASF licenses this file to You under the Apache License, Version 2.0
  ~ (the "License"); you may not use this file except in compliance with
  ~ the License.  You may obtain a copy of the License at
  ~
  ~     http://www.apache.org/licenses/LICENSE-2.0
  ~
  ~ Unless required by applicable law or agreed to in writing, software
  ~ distributed under the License is distributed on an "AS IS" BASIS,
  ~ WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  ~ See the License for the specific language governing permissions and
  ~ limitations under the License.
-->

<template>
  <AiChatDrawer
    v-model:open="localOpen"
    :service="aiService"
    :collect-context="collectMatchContext"
    :format-error="formatError"
    :labels="localizedLabels"
    :suggestions="suggestions"
    :follow-ups="followUps"
    @request-accepted="consumeAcceptedMatchContext"
    @session-changed="matchContext = {}"
  >
    <template #context>
      <MemoryMatchSelector v-model="matchContext" :active="localOpen" />
    </template>
  </AiChatDrawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ApiOutlined,
  BranchesOutlined,
  ClockCircleOutlined,
  ControlOutlined,
  DeploymentUnitOutlined,
  SyncOutlined,
  RocketOutlined,
  DashboardOutlined,
  CheckCircleOutlined,
  FileSearchOutlined,
  CodeOutlined
} from '@ant-design/icons-vue'
import { aiService } from '@/api/service/ai'
import { type AIChatRequestContext, type MatchContext } from '@/api/service/aiMemory'
import { chatErrorKey } from './ai-chat/errors'
import MemoryMatchSelector from './ai-memory/MemoryMatchSelector.vue'
import {
  AiChatDrawer,
  DEFAULT_AI_CHAT_LABELS,
  type AIChatLabels,
  type ChatSuggestion
} from './ai-chat'

const props = withDefaults(
  defineProps<{
    agentDrawerOpen?: boolean
  }>(),
  {
    agentDrawerOpen: false
  }
)

const emit = defineEmits<{
  (event: 'update:agentDrawerOpen', value: boolean): void
}>()

const localOpen = ref(props.agentDrawerOpen)
const { t, te, locale } = useI18n()
const formatError = (error: unknown) => {
  const key = chatErrorKey(error)
  return key ? t(key) : undefined
}
const matchContext = ref<MatchContext>({})

const labels = computed<Partial<AIChatLabels>>(() => ({
  title: 'Dubbo Admin AI',
  inputTokens: '输入 Tokens',
  outputTokens: '输出 Tokens',
  totalTokens: '总 Tokens',
  newChat: '新对话',
  history: '对话历史',
  clearHistory: t('aiChat.clearHistory'),
  clearHistoryConfirm: t('aiChat.clearHistoryConfirm'),
  deleteConversation: t('aiChat.deleteConversation'),
  cancel: t('aiChat.cancel'),
  placeholder: '输入你的问题，Shift + Enter 换行',
  thinking: '正在思考...',
  errorTitle: '出现错误',
  retry: '重试',
  historyTitle: '对话历史',
  emptyHistory: '暂无对话历史',
  session: '会话',
  messageCount: '消息数',
  newSession: '新会话',
  delete: '删除',
  createSessionFailed: '创建会话失败',
  createSessionUnavailable: '无法创建会话，请稍后再试',
  sessionDeleted: '会话已删除',
  deleteSessionFailed: '删除会话失败',
  noRetryMessage: '没有可重试的消息',
  waitForResponse: '请等待当前消息处理完成',
  messageTooLarge: '消息不能超过 8 MiB，请缩短内容或拆分后发送。',
  unknownStreamError: '处理消息时发生未知错误',
  parseStreamError: '解析服务器响应时发生错误',
  requestFailed: '发送消息失败，请稍后重试',
  networkError: '网络连接失败，请检查网络后重试',
  serverError: '服务器响应错误，请稍后重试',
  persistenceDegraded: '回答已生成，但保存过程中发生异常。请核对历史记录后继续。',
  processingError: '抱歉，处理消息时发生错误，请稍后再试。',
  historyCleared: t('aiChat.historyCleared'),
  newChatCreated: '已创建新对话',
  loadSessionFailed: '加载会话失败'
}))

const localizedLabels = computed(() => {
  const translated: Partial<AIChatLabels> = locale.value.startsWith('zh') ? { ...labels.value } : {}
  for (const key of Object.keys(DEFAULT_AI_CHAT_LABELS) as (keyof AIChatLabels)[]) {
    const path = 'aiChat.' + key
    if (te(path)) translated[key] = t(path)
  }
  return translated
})

const examples = [
  { key: 'timeout', icon: ClockCircleOutlined, iconColor: 'teal' },
  { key: 'discovery', icon: ApiOutlined, iconColor: 'blue' },
  { key: 'routing', icon: BranchesOutlined, iconColor: 'purple' },
  { key: 'config', icon: ControlOutlined, iconColor: 'amber' },
  { key: 'distribution', icon: DeploymentUnitOutlined, iconColor: 'blue' },
  { key: 'retry', icon: SyncOutlined, iconColor: 'purple' },
  { key: 'rollout', icon: RocketOutlined, iconColor: 'amber' },
  { key: 'pool', icon: DashboardOutlined, iconColor: 'teal' }
]
const followUpExamples = [
  { key: 'verify', icon: CheckCircleOutlined },
  { key: 'logs', icon: FileSearchOutlined },
  { key: 'example', icon: CodeOutlined }
]

function prompts(
  group: string,
  items: (Pick<ChatSuggestion, 'icon' | 'iconColor'> & { key: string })[]
) {
  return computed<ChatSuggestion[]>(() =>
    items.map(({ key, ...icon }) => ({
      ...icon,
      title: t('aiChat.' + group + '.' + key + '.title'),
      content: t('aiChat.' + group + '.' + key + '.content')
    }))
  )
}
const suggestions = prompts('suggestions', examples)
const followUps = prompts('followUps', followUpExamples)

const collectMatchContext = (): AIChatRequestContext => ({
  matchContext: { ...matchContext.value }
})
const consumeAcceptedMatchContext = (context: unknown) => {
  const accepted = (context as AIChatRequestContext | undefined)?.matchContext
  if (!accepted) return
  if (
    accepted.projectRef === matchContext.value.projectRef &&
    accepted.taskType === matchContext.value.taskType
  ) {
    matchContext.value = {}
  }
}

watch(
  () => props.agentDrawerOpen,
  (open) => {
    localOpen.value = open
    if (!open) matchContext.value = {}
  },
  { immediate: true }
)

watch(localOpen, (open) => {
  emit('update:agentDrawerOpen', open)
})
</script>
