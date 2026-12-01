# 基础资料到工程资料与生产版本

这条路径帮助工程、工艺和生产准备角色从基础资料进入工程资料维护，并把可生产的产品版本准备出来。它不承诺完整 PLM/PDM 能力，只覆盖当前 Business Console 已暴露的基础资料、工程资料页面和生产版本窄化工作台。

## 适用角色

- 工程资料维护员：维护工程物料、文档、EBOM 和 ECO/ECN。
- 工艺工程师：维护 MBOM、标准工序和工艺路线。
- 生产准备员：确认生产版本是否可供计划和 MES 使用。

## 前置资料

- 已有组织、环境和登录权限。
- MasterData 中已有 SKU、UOM、工厂、工作中心、设备和必要参考数据。
- 产品图纸、物料清单和工艺资料已经完成业务审核，准备录入系统。

## 页面入口

| 环节           | Business Console 路由              | 当前事实或缺口                                          |
| -------------- | ---------------------------------- | ------------------------------------------------------- |
| 物料与产品     | `/master-data/skus`                | 已在基础数据域暴露，用于确认 SKU、UOM、分类和生命周期。 |
| 计量单位       | `/master-data/units`               | 已在基础数据域暴露，用于确认产品和组件的单位。          |
| 工厂结构       | `/master-data/facilities`          | 已在基础数据域暴露，用于确认工厂、产线和工作中心。      |
| 设备台账       | `/master-data/devices`             | 已在基础数据域暴露，用于确认设备资产。                  |
| 工程资料工作台 | `/engineering`                     | 已有路由就绪的汇总页；顶部导航默认进入生产版本页。      |
| 工程物料       | `/engineering/items`               | 已在产品工程域暴露。                                    |
| 工程文档       | `/engineering/documents`           | 已在产品工程域暴露，可按物料和文档类型过滤。            |
| EBOM           | `/engineering/ebom`                | 已在产品工程域暴露。                                    |
| MBOM           | `/engineering/mbom`                | 已在产品工程域暴露。                                    |
| 标准工序       | `/engineering/standard-operations` | 已在产品工程域暴露。                                    |
| 工艺路线       | `/engineering/routings`            | 已在产品工程域暴露。                                    |
| 生产版本       | `/engineering/production-versions` | 已在产品工程域暴露，是计划和 MES 引用的关键结果。       |
| ECO/ECN        | `/engineering/eco`                 | 已在产品工程域暴露；延迟生效切换仍是缺口。              |

## 操作步骤

1. 在 `/master-data/skus` 确认成品和关键物料 SKU 存在，并检查 UOM、分类和生命周期状态。
2. 在 `/engineering/items` 建立或检查工程物料。当前 `ItemCode` 语义冻结为 MasterData SKU 编码。
3. 在 `/engineering/documents` 点击「登记文档」，选择图纸、作业指导或质量证据文件；上传完成后填写修订、选择文档类型和关联物料并登记。刷新列表，点击「查看」→「打开文件」→文件链接，确认内容。

   ![在「登记工程文档」填写修订号、选择文档类型，上传文件后按需要选择关联物料。](/images/handbook-start/document.webp)

4. 在 `/engineering/ebom` 维护设计结构，确认替代料、虚拟件、位号、得率和损耗。
5. 在 `/engineering/mbom` 将 EBOM 转为制造用料，确保非虚拟件（phantom）的 EBOM 子项 SKU 被 MBOM 物料行覆盖。
6. 在 `/engineering/standard-operations` 准备启用的标准工序，再到 `/engineering/routings` 发布工艺路线。逐工序选择是否「可中断（跨班次续排）」；未勾选的工序按不可中断处理，版本明细可查看该标记。
7. 在 `/engineering/production-versions` 绑定 SKU、MBOM、Routing 和有效日期，形成计划和 MES 可引用的版本。

   ![新建生产版本时先选物料，再选已发布的制造 BOM 和工艺路线，最后核对有效期和批量区间。](/images/handbook-start/production-version.webp)

8. 如需变更，使用 `/engineering/eco` 释放 ECO/ECN；当前归档为即时执行。

## 填写窗口核对

在「发布制造 BOM 新版本」选择已发布的设计 BOM。图中选择成品 `FG-QJ-P1-L` 的设计修订 2，表单带出产出物料和物料行。拟用制造修订 3，生效日为 2026-11-29。逐行核对数量、单位和损耗；可滚动查看下面的物料和配方，再决定是否发布。

[![制造 BOM 草稿，显示来源设计修订、拟发布修订、生效日和物料行](/images/dialog-forms/mbom-draft.png)](/images/dialog-forms/mbom-draft.png '查看完整原图')

工艺路线示例沿用同一产出物料、修订和日期。第一道工序顺序为 10，选择前减装配中心一线和标准工序「总装」，工时填 15 分钟。增加后续工序后，可用上移、下移核对顺序；发布前再确认各步的工作中心和排程方式。

[![工艺路线草稿，显示工序顺序、工作中心、标准工序、工时及发布入口](/images/dialog-forms/routing-draft.png)](/images/dialog-forms/routing-draft.png '查看完整原图')

增加多行后，分别滚到顶部核对版本头、滚到底部核对最后一行、增删按钮和操作栏，再处理校验提示。390 像素宽窗口下，制造 BOM 和设计 BOM 的行字段按单列排列，标题与操作栏保留位置，正文在中间滚动；逐行填写后，可用 Tab 移到末字段并核对增删按钮。制造 BOM 的配方单位下拉列表使用原生滚动条，滚动条显示期间的右缘区域仍有交互边界待核实；请选择选项文字所在的内容区，不把滚动条带当作选项点击区。

## 业务对象/单据流

SKU -> EngineeringItem -> EngineeringDocument -> EBOM -> MBOM -> StandardOperation -> Routing -> ProductionVersion -> ECO/ECN。

## 状态变化

- EBOM、MBOM、Routing 和 ProductionVersion 从 `Draft` 经校验发布为 `Published`，被 ECO/ECN 影响后可归档为 `Archived`。
- ProductionVersion 需要真实 MBOM、Routing、SKU 和有效日期校验；同一 SKU 的 `active` 有效窗不能重叠。
- ECO/ECN 发布会在同一事务内归档受影响版本。

## 结果校验

- 在 `/engineering/production-versions` 能按 SKU 找到 `Published` 生产版本，且版本绑定了有效 MBOM、Routing 和有效日期。
- 在 `/engineering/routings` 能看到 Routing 发布时保存的标准工序快照，后续标准工序名称或工时调整不会直接改写已发布路线。
- 在 `/engineering/mbom` 和 `/engineering/ebom` 能解释关键物料关系，不把设计结构和制造领料结构混为一谈。
- 如果上述结果无法出现，当前卡点通常在基础资料缺失、版本有效期重叠、标准工序未启用或 ECO/ECN 变更规则未补齐。

## 常见失败/空态

- SKU 或 UOM 未准备：先回到 `/master-data/skus`、`/master-data/units` 补齐。
- 标准工序未启用：Routing 发布会拒绝引用。
- 生产版本有效期重叠：调整旧版本归档或修改新版本有效窗。
- 页面列表为空：通常是组织/环境下尚未录入数据，不代表服务不可用。

## 当前限制

- 当前文档只覆盖 Business Console 已暴露的工程资料页面，不描述完整 PLM/PDM。
- ECO 发布当前按即时归档处理；`effectiveDate` 的未来生效延迟切换和更细粒度下游失效事件属于后续加固。
- 工程资料页面是窄化工作台，不承诺完整图纸审批、复杂变更影响分析或高级版本矩阵。

[内部缺口记录](/internal/gaps/engineering-to-production)
