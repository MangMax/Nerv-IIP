# @nerv-iip/scheduling

工单甘特 `GanttChart`、资源排产板 `ResourceSchedulerBoard` 和组合工作台
`SchedulingWorkbench` 共用原生排程引擎 `NativeSchedulingEngine`。
`toModel` 将 APS 方案归一化为 `ScheduleModel`，组件通过 `SchedulingEngine` 发送命令和接收事件。

引擎对行和时间区间建索引，按滚动视口绘制双层刻度、任务、依赖、班次和资源时间块。
资源泳道支持工作中心及模型声明的分组维度和排序口径。

可编辑视图支持移动、端点调整与跨泳道改派，并以 `taskDragEnd` 发出标准负载。
草案消费方负责校验及更新模型。锁定工序发出 `lockedDragAttempt`；多段工序保留各生产段。
只读视图允许选择、查找、缩放和定位。可编辑资源板只在目标泳道能明确对应单一资源时改派。
画布在挂载并接收当前模型后执行暂存的 `command`，因此初始化期间发出的查找、定位及选中命令也能生效。

`toModel` 保留方案冻结的 `validationContext`。草案变更时，上层调用 `evaluateDraft(model)`，
根据该上下文计算逐工序的班次、容量、前序和交期反馈。容量按半开区间、实际生产段与固定占用核对。
稳定窗口由服务端提供，画布按工作中心展示。

```sh
pnpm --filter @nerv-iip/scheduling test
```

`engine/conformance.ts` 校验公共引擎契约。
