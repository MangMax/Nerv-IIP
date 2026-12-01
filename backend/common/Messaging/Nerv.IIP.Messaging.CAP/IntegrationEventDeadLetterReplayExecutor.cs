namespace Nerv.IIP.Messaging.CAP;

public sealed record IntegrationEventDeadLetterReplayResult(
    Guid Id,
    bool Succeeded,
    IntegrationEventDeadLetterReplayStatus Status,
    string? Message);

public interface IIntegrationEventDeadLetterReplayHandler
{
    bool CanReplay(IntegrationEventDeadLetterMessage message);

    Task ReplayAsync(IntegrationEventDeadLetterMessage message, CancellationToken cancellationToken);
}

public sealed class IntegrationEventDeadLetterReplayExecutor(
    IIntegrationEventDeadLetterStore deadLetterStore,
    IEnumerable<IIntegrationEventDeadLetterReplayHandler> handlers,
    TimeProvider timeProvider)
{
    private const string ReplayHandlerFailedCode = "replay-handler-failed";
    private readonly IReadOnlyList<IIntegrationEventDeadLetterReplayHandler> handlers = handlers.ToArray();

    public async Task<IntegrationEventDeadLetterReplayResult> ReplayAsync(Guid id, CancellationToken cancellationToken)
    {
        var message = await deadLetterStore.GetAsync(id, cancellationToken);
        if (message is null)
        {
            return new IntegrationEventDeadLetterReplayResult(
                id,
                false,
                IntegrationEventDeadLetterReplayStatus.NotFound,
                "Dead-letter message was not found.");
        }

        try
        {
            var handler = handlers.FirstOrDefault(handler => handler.CanReplay(message));
            if (handler is null)
            {
                // 没有可用 handler = 一次都没有尝试过，因此**不得改写原行**。写 Failed 会做两件不可逆的事：
                // 把 Pending 挤出可重放集合（store 没有任何回到 Pending 的方法），并用
                // "replay-handler-not-found" 覆盖掉原始 FailureCode/FailureMessage——那是这条死信仅存的取证。
                // 一次无参的批量重放会对整批 Pending 同时做这件事（#3738 审核规格轴阻断）。
                return new IntegrationEventDeadLetterReplayResult(
                    id,
                    false,
                    IntegrationEventDeadLetterReplayStatus.NoHandler,
                    $"No replay handler is registered for '{message.EventClrType}'.");
            }

            await handler.ReplayAsync(message, cancellationToken);
            await deadLetterStore.MarkReplayedAsync(id, timeProvider.GetUtcNow(), cancellationToken);
            return new IntegrationEventDeadLetterReplayResult(id, true, IntegrationEventDeadLetterReplayStatus.Replayed, null);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            await deadLetterStore.MarkFailedAsync(
                id,
                ReplayHandlerFailedCode,
                ex.Message,
                timeProvider.GetUtcNow(),
                cancellationToken);
            return new IntegrationEventDeadLetterReplayResult(id, false, IntegrationEventDeadLetterReplayStatus.Failed, ex.Message);
        }
    }

    public async Task<IReadOnlyList<IntegrationEventDeadLetterReplayResult>> ReplayBatchAsync(
        IntegrationEventDeadLetterQuery query,
        CancellationToken cancellationToken)
    {
        var candidates = await deadLetterStore.ListAsync(
            query with { Status = query.Status ?? IntegrationEventDeadLetterStatus.Pending },
            cancellationToken);
        var results = new List<IntegrationEventDeadLetterReplayResult>(candidates.Count);
        foreach (var candidate in candidates)
        {
            results.Add(await ReplayAsync(candidate.Id, cancellationToken));
        }

        return results;
    }
}
