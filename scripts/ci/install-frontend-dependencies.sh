#!/usr/bin/env bash
set -e

# 三次尝试各最多 220 秒，两次等待各 15 秒，合计低于 CI step 的 12 分钟预算。
for pnpm_attempt in 1 2 3; do
    if timeout --kill-after=20 200 pnpm -C frontend install --frozen-lockfile; then
        echo "前端依赖安装成功（第 ${pnpm_attempt} 次尝试）。"
        exit 0
    fi
    if [ "$pnpm_attempt" -lt 3 ]; then
        echo "前端依赖安装第 ${pnpm_attempt} 次尝试失败（超时或网络故障），15 秒后重试。" >&2
        sleep 15
    fi
done

echo "前端依赖安装失败：已连续尝试 3 次仍未成功（多为网络挂死或 registry 不可用），失败退出。" >&2
exit 1
