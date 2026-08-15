# @deepseek-ai/dsh-vision-assist

[English](README.md) | 中文

为主模型仅接受文本的会话提供的可选视觉分析。

当输入的用户消息包含图像时，插件把该消息发送给配置的视觉模型。其文本结果作为插件归属的消息存入同一会话，随后只从主模型请求中移除图像块。持久转录仍保留原图与视觉结果，因此后续轮次可使用同一上下文。

辅助调用是意图感知的：用户文本被提取为 `USER INTENT` 焦点提示，视觉模型据此作答，因此询问“显示什么错误”的轮次会报告该错误，而非泛泛的场景描述。

## 设置

```yaml
vision-assist:
  enabled: true
  routes:
    - provider: <vision-provider-a>
      model: <vision-model-a>
    - provider: <vision-provider-b>
      model: <vision-model-b>
  maxTokens: 1200
  autoDiscover: true
```

provider 与凭据在 Models 设置页管理。视觉模型必须接受图像输入。routes 按首个成功 failover 运行：第一个能回答的路由胜出，因此失效模型会被跳过而不报错。autoDiscover 开启（默认）时，模型列表中的多模态模型会追加在显式路由之后。visionProviders 信任整个 provider 路由：列入名单的 provider 其全部模型都算视觉候选，即使目录未声明图像模态（例如 opencode-go 这类提供视觉模型但不带模态元数据的网关或 CLI）。视觉请求失败时记录一条不可用分析通知；主请求仍收到纯文本历史。

## 模型体验

### 图像分析结果

#### 模型看到的内容

一条插件归属的用户消息，前缀为辅助 provider 与 model，承载视觉模型的纯文本分析，追加到共享会话上下文。

#### Token 影响

每个带图用户轮次一条文本消息，保留到后续轮次直至压缩。

#### KV Cache 影响

仅追加；分析跟随可复用的请求前缀，不会使已有 KV 缓存条目失效。

### 辅助视觉调用

#### 模型看到的内容

配置的辅助视觉模型收到意图感知的系统提示词（含 `USER INTENT` 焦点提示），加上用户文本与图像；主模型永远看不到图像。

#### Token 影响

每个带图用户轮次一次独立辅助请求，受 maxTokens 封顶。

#### KV Cache 影响

辅助路由上的独立请求；它不共享主请求前缀。

## 已知限制与后续工作

- **仅被动** — vision-assist 把上传图像转为共享文本上下文，但不提供定位、裁剪或差异对比的主动工具；这些由姊妹包 vision-toolkit 负责。
- **主模型仅文本输出** — 主模型收到分析文本，永远收不到图像本身。
