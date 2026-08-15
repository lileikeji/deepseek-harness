/** Locale bundles for the plugin configuration section and its plugin cards. */

/** Locale keys these surfaces render. */
export type PluginsSettingsLocaleKey =
  | 'nav' | 'title' | 'intro' | 'tabs' | 'configurableTab' | 'empty'
  | 'overridden' | 'reset' | 'readOnly' | 'expand' | 'collapse'
  | 'save' | 'saving' | 'discard' | 'unsaved' | 'saveFailed' | 'invalidNumber'
  | 'bashTitle' | 'bashDescription' | 'bashTimeoutMs' | 'bashTimeoutMsHint'
  | 'bashMaxOutputBytes' | 'bashMaxOutputBytesHint'
  | 'agentLoopTitle' | 'agentLoopDescription' | 'agentLoopMaxParallel' | 'agentLoopMaxParallelHint'
  | 'webSearchTitle' | 'webSearchDescription'
  | 'webSearchApiKey' | 'webSearchApiKeyHint' | 'webSearchApiKeySet' | 'webSearchApiKeyUnset'
  | 'webSearchBaseUrl' | 'webSearchBaseUrlHint' | 'webSearchMaxUses' | 'webSearchMaxUsesHint'
  | 'visionAssistTitle' | 'visionAssistDescription' | 'visionAssistEnabled' | 'visionAssistEnabledHint'
  | 'visionAssistProvider' | 'visionAssistProviderHint' | 'visionAssistModel' | 'visionAssistModelHint'
  | 'visionAssistMaxTokens' | 'visionAssistMaxTokensHint' | 'visionAssistApiKey' | 'visionAssistApiKeyHint'
  | 'visionAssistApiKeySet' | 'visionAssistApiKeyUnset'
  | 'visionAssistRoutes' | 'visionAssistRoutesHint'
  | 'visionAssistAddRoute' | 'visionAssistRemoveRoute'
  | 'visionAssistRouteProviderPlaceholder' | 'visionAssistRouteModelPlaceholder'

/** English copy. */
export const en: Record<PluginsSettingsLocaleKey, string> = {
  nav: 'Plugins',
  title: 'Plugins',
  intro: 'Configure and inspect the plugins installed in this deployment.',
  tabs: 'Plugin views',
  configurableTab: 'Plugin configuration',
  empty: 'This deployment exposes no plugin settings.',
  overridden: 'Overridden',
  reset: 'Reset to default',
  readOnly: 'This deployment stores settings read-only.',
  expand: 'Show settings',
  collapse: 'Hide settings',
  save: 'Save',
  saving: 'Saving…',
  discard: 'Discard',
  unsaved: 'Unsaved',
  saveFailed: 'The deployment did not accept these values; they were left for you to correct.',
  invalidNumber: 'Enter a number, or leave blank to use the default.',
  bashTitle: 'Shell',
  bashDescription: 'Limits every command the agent runs.',
  bashTimeoutMs: 'Command timeout (ms)',
  bashTimeoutMsHint: 'How long one command may run before it is terminated.',
  bashMaxOutputBytes: 'Output cap per stream (bytes)',
  bashMaxOutputBytesHint: 'Output beyond this spills to a temporary file rather than being lost.',
  agentLoopTitle: 'Agent loop',
  agentLoopDescription: 'How the agent dispatches tool calls.',
  agentLoopMaxParallel: 'Parallel tool calls',
  agentLoopMaxParallelHint: 'Upper bound on parallel-safe calls running at once within one step.',
  webSearchTitle: 'Web search',
  webSearchDescription: 'The DeepSeek search provider.',
  webSearchApiKey: 'API key',
  webSearchApiKeyHint: 'Stored outside the settings file. Leave blank to keep the current key.',
  webSearchApiKeySet: 'A key is configured.',
  webSearchApiKeyUnset: 'No key is configured; search is unavailable until one is.',
  webSearchBaseUrl: 'Endpoint',
  webSearchBaseUrlHint: 'Leave blank to use the provider default.',
  webSearchMaxUses: 'Max searches per request',
  webSearchMaxUsesHint: 'How many times one request may search before it must answer.',
  visionAssistTitle: 'Visual assistance',
  visionAssistDescription: 'Analyzes uploaded images for the main conversation; it is not a selectable chat model.',
  visionAssistEnabled: 'Enable automatic image assistance',
  visionAssistEnabledHint: 'When a message includes an image, the helper analyzes it and shares the result with the text model.',
  visionAssistProvider: 'Visual provider route',
  visionAssistProviderHint: 'The auxiliary provider route configured for image analysis.',
  visionAssistModel: 'Visual model',
  visionAssistModelHint: 'The model id used only for visual analysis.',
  visionAssistMaxTokens: 'Analysis token limit',
  visionAssistMaxTokensHint: 'Maximum response tokens reserved for one image analysis.',
  visionAssistApiKey: 'Visual API key',
  visionAssistApiKeyHint: 'Stored outside the settings file and used only by the visual provider route.',
  visionAssistApiKeySet: 'A visual key is configured.',
  visionAssistApiKeyUnset: 'No visual key is configured; image assistance is unavailable until one is set.',
  visionAssistRoutes: 'Visual model routes',
  visionAssistRoutesHint: 'Multiple vision models, tried in order until one answers; a dead route is skipped without error.',
  visionAssistAddRoute: 'Add vision route',
  visionAssistRemoveRoute: 'Remove',
  visionAssistRouteProviderPlaceholder: 'Provider route',
  visionAssistRouteModelPlaceholder: 'Model id',
}

/** Simplified Chinese copy. */
export const zh: Record<PluginsSettingsLocaleKey, string> = {
  nav: '插件',
  title: '插件',
  intro: '配置和查看本部署已安装的插件。',
  tabs: '插件视图',
  configurableTab: '插件配置',
  empty: '本部署没有开放任何插件设置。',
  overridden: '已覆盖',
  reset: '恢复默认',
  readOnly: '本部署的设置为只读。',
  expand: '展开设置',
  collapse: '收起设置',
  save: '保存',
  saving: '保存中…',
  discard: '放弃修改',
  unsaved: '未保存',
  saveFailed: '本部署没有接受这些值，已保留供你修改。',
  invalidNumber: '请填数字；留空表示使用默认值。',
  bashTitle: '终端',
  bashDescription: '限制 agent 运行的每一条命令。',
  bashTimeoutMs: '命令超时（毫秒）',
  bashTimeoutMsHint: '单条命令允许运行多久，超时即终止。',
  bashMaxOutputBytes: '单流输出上限（字节）',
  bashMaxOutputBytesHint: '超出部分会转存到临时文件，而不是被丢弃。',
  agentLoopTitle: 'Agent 循环',
  agentLoopDescription: 'Agent 如何派发工具调用。',
  agentLoopMaxParallel: '并行工具调用数',
  agentLoopMaxParallelHint: '同一步内最多同时运行多少个可并行的调用。',
  webSearchTitle: '网页搜索',
  webSearchDescription: 'DeepSeek 搜索提供方。',
  webSearchApiKey: 'API Key',
  webSearchApiKeyHint: '不写入设置文件。留空表示保持当前密钥。',
  webSearchApiKeySet: '已配置密钥。',
  webSearchApiKeyUnset: '未配置密钥；配置之前搜索不可用。',
  webSearchBaseUrl: '接口地址',
  webSearchBaseUrlHint: '留空则使用提供方默认地址。',
  webSearchMaxUses: '单次请求最多搜索次数',
  webSearchMaxUsesHint: '一次请求在必须作答前最多可以搜索多少次。',
  visionAssistTitle: '视觉辅助',
  visionAssistDescription: '仅在主对话上传图片时辅助分析，不会作为可选聊天模型显示。',
  visionAssistEnabled: '启用自动视觉辅助',
  visionAssistEnabledHint: '消息包含图片时自动分析，并把结果共享给文字模型。',
  visionAssistProvider: '视觉提供方路由',
  visionAssistProviderHint: '用于图像分析的辅助提供方路由。',
  visionAssistModel: '视觉模型',
  visionAssistModelHint: '仅用于视觉分析的模型 ID。',
  visionAssistMaxTokens: '分析 Token 上限',
  visionAssistMaxTokensHint: '单次图片分析最多生成的 Token 数。',
  visionAssistApiKey: '视觉 API 密钥',
  visionAssistApiKeyHint: '密钥独立存储，仅由视觉提供方路由使用。',
  visionAssistApiKeySet: '视觉密钥已配置。',
  visionAssistApiKeyUnset: '尚未配置视觉密钥，图片辅助暂不可用。',
  visionAssistRoutes: '视觉模型路由',
  visionAssistRoutesHint: '可配置多个视觉模型，按顺序尝试直到成功；失效模型会被跳过而不报错。',
  visionAssistAddRoute: '添加视觉路由',
  visionAssistRemoveRoute: '删除',
  visionAssistRouteProviderPlaceholder: '提供方路由',
  visionAssistRouteModelPlaceholder: '模型 ID',
}
