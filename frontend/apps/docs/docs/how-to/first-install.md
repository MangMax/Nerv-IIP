# 首次安装与空白业务账套初始化

已有系统地址和岗位账号的用户，从[角色手册](/roles/)进入。首次搭建环境的实施人员需要完成两次检查：管理员能登录管理台，各岗位能在自己的工厂找到第一笔业务需要的资料。

## 安装本地环境（macOS、Linux、Windows）

1. 准备 Git、PowerShell 7（`pwsh`）、.NET 10 SDK、Node.js 26.x（最低版本见仓库根目录 `.node-version`）、pnpm（版本见 `frontend/package.json` 的 `packageManager`）、Aspire CLI，以及能够启动 Linux 容器的 Docker 引擎。在 macOS 或 Linux 终端输入 `pwsh`，接下来的示例在这个 PowerShell 窗口执行。在 Windows 打开 PowerShell 7。已有交付包时打开解压后的仓库根目录；从 GitHub 获取时，运行下面的命令，然后按交付清单检出指定版本。确认目录内有 `nerv.ps1`。

   ```powershell
   git clone https://github.com/MangMax/Nerv-IIP.git
   Set-Location Nerv-IIP
   git rev-parse --short HEAD
   ```

   在仓库根目录运行 `dotnet --list-sdks`、`node --version`、`pnpm --version`、`aspire --version` 和 `docker info`。如果 Docker 没有输出 Server 信息，先启动 Docker 引擎。运行 `dotnet dev-certs https --check --trust` 核对本机证书；需要信任时运行 `dotnet dev-certs https --trust` 并按平台提示处理。

   在精简版 Ubuntu 24.04 ARM64 上使用 Node.js 官方 Linux 二进制包时，先运行 `sudo apt-get update && sudo apt-get install -y libatomic1 libnss3-tools`。缺少 `libatomic.so.1` 会让 `node`、`npm` 和 `pnpm` 在启动前报错。安装 Docker 后，以日常运行平台的账号运行 `docker info`；若刚为该账号授予 Docker 权限，重新登录再检查。

   Ubuntu 上若 `dotnet dev-certs https --trust` 提示 OpenSSL 只信任了部分客户端，在准备运行平台的 **PowerShell 7 窗口**先加入开发证书目录，再复查。后续执行 `bootstrap` 和 `dev` 时沿用这一环境；新开终端后也需设置：

   ```powershell
   $env:SSL_CERT_DIR = "$HOME/.aspnet/dev-certs/trust:/usr/lib/ssl/certs" + $(if ($env:SSL_CERT_DIR) { ":$env:SSL_CERT_DIR" })
   dotnet dev-certs https --trust
   dotnet dev-certs https --check --trust
   ```

   规划本地全栈运行资源时可参考本次 Ubuntu ARM64 实测：4 vCPU、11 GiB 内存、3 GiB 交换空间的虚拟机能够同时打开两个控制台并完成管理员认证。2 vCPU、4 GiB 能完成依赖还原和构建，启动全部服务后出现持续换页；4 vCPU、7 GiB 在首次打开控制台时也出现登录超时。24 GiB 测试磁盘只用于空白环境，正式使用时还需为单据、日志和附件预留空间。

2. 仅在首次安装、业务库尚未初始化时，使用下面的命令设置本机初始管理员口令。用密码管理器生成并保存符合登录策略的口令。在提示符中输入，命令历史只保存变量名。

   ```powershell
   $initialPassword = Read-Host '本机初始管理员口令' -MaskInput
   ./nerv.ps1 bootstrap -LocalAdminPassword $initialPassword
   Remove-Variable initialPassword
   ```

   在已有 Git、PowerShell 7 和 winget 的联网 Windows 机器上，需要脚本代装缺失工具时，可以在上述 bootstrap 命令加 `-InstallMissing`。macOS 和 Linux 先安装本机所缺工具，再运行上述命令。

   此步检查 .NET SDK、Node.js、pnpm、Docker 和 Aspire，准备 HTTPS 证书、开发密钥、依赖并构建 AppHost。看到安装或构建错误时，先修复提示的工具并重跑同一入口。已有环境的账号密码另由 IAM 管理，重新运行安装脚本不会重置用户密码。

3. 需要从空白业务资料开始时，使用新数据库和全新的部署范围，在**首次启动前**关闭本地走查资料。在同一个 PowerShell 窗口运行：

   ```powershell
   $env:NERV_IIP_WALKTHROUGH_SEED = 'false'
   ./nerv.ps1 dev
   ```

   这个开关控制本地走查数据，包括 ERP 演示销售订单。系统仍会建立运行必需的身份、角色等基础记录。已有数据库中的工厂和单据会保留。请给培训环境准备独立存储，避免为了重新练习而清空业务数据库。

4. 在第二个 PowerShell 窗口、同一源码目录查看服务和地址：

   ```powershell
   ./nerv.ps1 status
   ./nerv.ps1 describe console
   ./nerv.ps1 describe business-console
   ./nerv.ps1 describe business-gateway
   ```

   打开 `console` URL 进入平台管理台，把 `business-console` URL 发给业务人员。地址以本次输出为准。页面能打开却持续读不到数据时，运行 `./nerv.ps1 logs business-gateway` 并检查 `status` 中的 IAM、PostgreSQL 和对应业务服务。

## 登录、分配岗位与验证范围

1. 用部署设置的管理员登录名和初始密码进入平台管理台。默认登录名为 `admin`，收到首次改密提示时先完成改密。在默认本地配置中，组织是 Nerv IIP（`org-001`），环境是 Development（`env-dev`）。客户部署采用实施人员交付的组织和环境。

   ![在平台控制台首次登录时使用部署生成的管理员凭据。](/images/roles/first-install.webp)

2. 在平台管理台的「角色」核对采购、销售、财务岗位对本模块的读权限和办理权限，再到「用户」新建实名用户。在用户行的「分配角色」中确认该用户在当前组织和环境中的角色。不同范围需分别检查。岗位具体权限见各角色手册。

   ![在「新建用户」填写登录名、邮箱与初始密码，并在下方勾选当前组织环境的岗位角色。](/images/handbook-start/iam-users.webp)

3. 换用该岗位自己的账号登录业务工作台，确认当前范围及相应菜单。只能查数据的岗位应能打开台账；负责办理的岗位应能看到新建或登记按钮。看不到菜单时，先让管理员核对刚才分配角色的范围。

## 按依赖录入第一批资料

### 1. 建计量单位

打开「计量单位」，点「新建计量单位」，填现场使用的名称，例如“件”。如需整箱收货、按件发料，先建箱和件，再维护换算关系。保存后在新建物料时检查基本单位能否选到。

![新建计量单位时，选量纲、取整方式与小数精度。同一量纲内才能维护换算。](/images/handbook-start/unit.webp)

### 2. 建工厂和收货库位

到「工厂结构」新建工厂。需要生产的站点先准备工作日历，再建车间、产线和工作中心。具体表单见下方「建立实际员工能使用的工厂」。到「库位」为该工厂新建实际收货库位，在该工厂的收货单中重新打开库位选择器核对。

### 3. 建分类和物料

在「产品分类」建立分类，再到「物料」点「新建物料」。填写物料名称，选择分类和基本单位，按现场业务设置追踪方式。保存后用物料编码在询价明细中核对物料与单位。

![先选产品分类和基本单位，再核对质检、批次与序列号追踪设置。](/images/handbook-start/sku.webp)

### 4. 建供应商和客户

到「业务伙伴」点「新建伙伴」，输入名称，分别维护实际的供应商和客户。保存后分别在采购和销售单据中搜索，核对伙伴是否出现在相应的选择器。

![新建业务伙伴时，核对主角色和附加角色；需要赊销的客户还要维护信用额度与币种。](/images/handbook-start/partner.webp)

### 5. 准备财务期间和生产资料

请财务先开目标期间，在生产用工作中心核对人工和机器费用率的当前修订。需要制造业务时再建立工程资料并发布生产版本，之后才能排产。

依次使用「计量单位」 `/master-data/units`、「工厂结构」 `/master-data/facilities`、「库位」 `/inventory/locations`、「产品分类」 `/master-data/product-categories`、「物料」 `/master-data/skus` 和「业务伙伴」 `/master-data/partners`。选项为空时先回对应目录，核对启用状态、伙伴角色、工厂与当前组织环境。业务人员没有建档按钮时，由主数据维护员完成建档，再重新打开原表单。

## 记录空账套的起点

在实施人员确认本次部署使用独立新数据库后，保持走查资料关闭，从上面的 `dev` 入口启动。用于演示的 `fullstack start` 会主动启用走查资料，请留给带示例数据的培训环境。

首次录入前，用能查看目标组织全范围的管理员登录，记下组织、环境和工厂范围。在「询价 RFQ」清空筛选，核对总数；在「物料」「业务伙伴」「工厂结构」分别记录已有数据。基础字典、计量单位和预置角色可能已有记录。若已有询价或演示物料，先核对部署连接的新数据库与走查开关，保留原记录。只读或数据范围受限的岗位所见空列表，不能用来认定账套为空。

## 核对首笔业务

管理员在目标组织和环境中创建采购用户后，先分配含采购读取、采购办理、物料读取及主数据资源读取权限的角色，再让采购员首次登录并按提示改密。分配成员身份前登录可能提示没有可用成员身份，此时回到管理员的用户行核对角色。

采购员进入「询价 RFQ」点击「新建 RFQ」，选择刚建立的供应商、工厂、物料和单位，填写正数数量及需求日期，提交一次。在列表中按该供应商检索，记下新单号，展开核对工厂、物料、单位、数量及交期。生产环境请以真实询价验证。随后各岗位按[采购](/roles/procurement)、[销售](/roles/sales)、[财务](/roles/finance)或[工程资料到生产版本](/getting-started/engineering-to-production)继续。

![新建 RFQ：上方先添加供应商，下方按行选工厂、物料和单位。检查合计行数与询价数量后点「发起询价」。](/images/handbook-start/rfq.webp)

## 客户现场安装

使用 Aspire 生成 Compose 的现场，实施人员在交付版本的仓库根目录执行 `./nerv.ps1 publish-compose -EnvironmentName Production`，检查产物、卷和目标环境，再用 `./nerv.ps1 prepare-compose -EnvironmentName Production` 准备配置。确认数据库迁移、服务凭据、文件卷标识和对外网关均已就绪后，使用 `./nerv.ps1 deploy-compose -EnvironmentName Production` 部署。使用 release-install 的现场，从交付包中的 `scripts/install/start-nerv-iip-apphost.ps1` 和相应迁移入口执行，运行前用 `Get-Help` 核对该版本的入参。

实施负责人按目标版本选择交付方式、配置对外域名和密钥，核对数据库目标和备份，完成平台与业务数据库迁移，再启动服务。Compose 发布的 Business Console 生产代理还需按部署说明验证。交接时应提供两个控制台的可访问地址、组织和环境、首次管理员登录方式以及负责备份和恢复的人员。完整安装参数、文件卷初始化、数据库迁移与回滚操作见[部署与交付运行手册](https://github.com/MangMax/Nerv-IIP/blob/main/docs/runbooks/deployment.md)和[数据库发布手册](https://github.com/MangMax/Nerv-IIP/blob/main/docs/runbooks/database-release.md)。

## 新站点的组织和环境从哪里来

客户首次部署时，先请实施负责人确定组织标识、组织名、环境标识和环境名。组织标识用于隔离企业数据，环境标识用于区分同一组织的不同运行环境；工厂、车间和部门在业务台另行建档。平台控制台当前提供角色、用户和会话维护入口，新组织随服务的首次引导建立。把新工厂录成新组织会使跨工厂岗位无法沿原组织查单。

1. 在启动新库前，将组织和环境交给实施负责人配置。AppHost 可在启动进程设置 `Iam__Seed__OrganizationId`、`Iam__Seed__EnvironmentId` 和 `Iam__Seed__AdminUserId`。非默认租户需让 IAM、Approval、Inventory、Quality、MasterData、Maintenance 取得相同标识；Compose 要将变量传入服务容器。名称和初始化口令参数见[数据库发布手册](https://github.com/MangMax/Nerv-IIP/blob/main/docs/runbooks/database-release.md)。账号和角色在引导完成后由管理员维护。
2. 用管理员完成首次登录和改密。在管理台为一名实际员工建用户并授予岗位角色，按实际工厂或工作中心编码设置数据范围。生产部署需自行配置采购、销售、财务及 PDA 岗位。可使用系统预置的生产计划员角色，另行分配成员和范围。
3. 用业务管理员核对已有计量单位、工作日历、部门、原因目录和审批模板。首次部署会补齐基础目录；看到已有单位时可直接选用。核对现场开工日期、班次、假期、收货库位及审批责任人后，再使用这些目录建第一张业务单。

## 建立实际员工能使用的工厂

1. 在「工厂结构」先建工厂，选现场时区，展开工厂新建车间，在车间下建立产线。需要排程的产线先准备工作日历，再在产线下建工作中心，选择所属工厂、产线、默认日历，填写每日正数产能分钟。到树中重新选中工作中心，核对所属产线与日历。

   ![新建工厂时填工厂名称与现场时区，再点「保存工厂」。](/images/handbook-start/factory.webp)

2. 在「组织与班组」新建顶级部门，再选中它建立子部门。选执行部门新增班组，选择所属班次；班组承担车间派工时绑定对应车间。进入「员工」，填写姓名、部门和在岗状态。需本人登录执行任务时，在新建员工时选择该人的平台账号。让组长回查班组和人员归属。

   ![在「新增员工」选择部门；员工需要登录 PDA 执行任务时，在「关联登录账号」选择其本人账号。](/images/handbook-start/worker.webp)

3. 分别用采购员和班组长登录。采购员在询价明细中选到实际供应商和物料。班组长能看到对应工厂或中心的工单，派工选择器能找到负责班组。验证时记录账号、范围编码、业务单号和结果；空账套还没有工单时，先按[计划员手册](/roles/planner)准备第一张工单。

## 定位首次启动故障

| 现象                             | 检查方法                                                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 控制台无法打开                   | 在仓库根目录运行 `./nerv.ps1 describe console` 核对本次地址，再运行 `./nerv.ps1 logs console -Tail 80`。证书问题可用 `dotnet dev-certs https --check --trust` 检查。             |
| 控制台能开，业务列表报服务错误   | 运行 `./nerv.ps1 describe business-gateway` 和 `./nerv.ps1 logs business-gateway -Tail 80`。若日志指向下游服务，用同样命令读取该服务日志。数据库缺表时按目标环境的迁移步骤处理。 |
| 新用户能登录，目标单据始终查不到 | 在管理员端查看该用户的有效权限、组织环境和数据范围，逐项比对同一单据的工厂、工作中心、班组。账号还需能读该业务对象。                                                             |
| 新环境能看到演练工单或旧单       | 核对服务连接的数据库和首次启动配置。关闭走查资料只影响后续初始化。保留原库，由实施负责人另行准备独立的新环境。                                                                   |
