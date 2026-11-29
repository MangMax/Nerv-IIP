---
title: NvTextarea 多行输入
---

# NvTextarea 多行输入

使用 `v-model` 绑定字符串。通过 `id` 关联字段标签，也可传入 `placeholder`、`rows` 或 `disabled`。

```vue
<label for="ignore-reason">忽略原因</label>
<NvTextarea id="ignore-reason" v-model="reason" />
```
