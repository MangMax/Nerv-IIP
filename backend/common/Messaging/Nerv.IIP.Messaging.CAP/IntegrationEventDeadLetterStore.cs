namespace Nerv.IIP.Messaging.CAP;

public interface IIntegrationEventDeadLetterStore
{
    Task<IntegrationEventDeadLetterMessage> AddAsync(
        IntegrationEventDeadLetterMessage message,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<IntegrationEventDeadLetterMessage>> AddRangeAsync(
        IReadOnlyCollection<IntegrationEventDeadLetterMessage> messages,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<IntegrationEventDeadLetterMessage>> ListAsync(
        string? consumerName,
        IntegrationEventDeadLetterStatus? status,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<IntegrationEventDeadLetterMessage>> ListAsync(
        IntegrationEventDeadLetterQuery query,
        CancellationToken cancellationToken);

    Task<IntegrationEventDeadLetterMetrics> GetMetricsAsync(CancellationToken cancellationToken);

    Task<IntegrationEventDeadLetterMessage?> GetAsync(
        Guid id,
        CancellationToken cancellationToken);

    Task MarkReplayedAsync(
        Guid id,
        DateTimeOffset replayedAtUtc,
        CancellationToken cancellationToken);

    Task MarkFailedAsync(
        Guid id,
        string failureCode,
        string failureMessage,
        DateTimeOffset failedAtUtc,
        CancellationToken cancellationToken);

    Task MarkIgnoredAsync(
        Guid id,
        string reason,
        DateTimeOffset ignoredAtUtc,
        CancellationToken cancellationToken);
}

/// <remarks>
/// 过滤条件由**事实所有方**（各服务的 store）执行，不在 Gateway 对已取回的窗口二次筛选：
/// 那会让「按失败码/时间筛选」在用户看来是全量搜索、实际只搜了第一页（#3739）。
/// </remarks>
public sealed record IntegrationEventDeadLetterQuery(
    string? ConsumerName,
    IntegrationEventDeadLetterStatus? Status,
    string? EventType,
    int Skip = 0,
    int Take = 100,
    string? FailureCode = null,
    DateTimeOffset? DeadLetteredFromUtc = null,
    DateTimeOffset? DeadLetteredToUtc = null);

public sealed record IntegrationEventDeadLetterMetrics(
    int PendingCount,
    int FailedCount,
    int IgnoredCount,
    int ReplayedCount,
    IReadOnlyCollection<IntegrationEventDeadLetterEventTypeMetrics> EventTypes)
{
    public int ActionableCount => PendingCount + FailedCount;

    public static IntegrationEventDeadLetterMetrics FromMessages(IEnumerable<IntegrationEventDeadLetterMessage> messages)
    {
        ArgumentNullException.ThrowIfNull(messages);
        return FromRows(messages.Select(message => new IntegrationEventDeadLetterMetricsRow(
            string.IsNullOrWhiteSpace(message.EventType) ? "(unknown)" : message.EventType,
            message.Status)));
    }

    public static IntegrationEventDeadLetterMetrics FromRows(IEnumerable<IntegrationEventDeadLetterMetricsRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var materialized = rows.ToArray();
        return new IntegrationEventDeadLetterMetrics(
            CountStatus(materialized, IntegrationEventDeadLetterStatus.Pending),
            CountStatus(materialized, IntegrationEventDeadLetterStatus.Failed),
            CountStatus(materialized, IntegrationEventDeadLetterStatus.Ignored),
            CountStatus(materialized, IntegrationEventDeadLetterStatus.Replayed),
            materialized
                .GroupBy(row => string.IsNullOrWhiteSpace(row.EventType) ? "(unknown)" : row.EventType, StringComparer.Ordinal)
                .Select(group => IntegrationEventDeadLetterEventTypeMetrics.FromRows(group.Key, group))
                .OrderByDescending(metric => metric.ActionableCount)
                .ThenBy(metric => metric.EventType, StringComparer.Ordinal)
                .ToArray());
    }

    private static int CountStatus(
        IReadOnlyCollection<IntegrationEventDeadLetterMetricsRow> rows,
        IntegrationEventDeadLetterStatus status) =>
        rows.Where(row => row.Status == status).Sum(row => row.Count);
}

public sealed record IntegrationEventDeadLetterEventTypeMetrics(
    string EventType,
    int PendingCount,
    int FailedCount,
    int IgnoredCount,
    int ReplayedCount)
{
    public int ActionableCount => PendingCount + FailedCount;

    public static IntegrationEventDeadLetterEventTypeMetrics FromRows(
        string eventType,
        IEnumerable<IntegrationEventDeadLetterMetricsRow> rows)
    {
        var materialized = rows.ToArray();
        return new IntegrationEventDeadLetterEventTypeMetrics(
            eventType,
            materialized.Where(row => row.Status == IntegrationEventDeadLetterStatus.Pending).Sum(row => row.Count),
            materialized.Where(row => row.Status == IntegrationEventDeadLetterStatus.Failed).Sum(row => row.Count),
            materialized.Where(row => row.Status == IntegrationEventDeadLetterStatus.Ignored).Sum(row => row.Count),
            materialized.Where(row => row.Status == IntegrationEventDeadLetterStatus.Replayed).Sum(row => row.Count));
    }
}

public sealed record IntegrationEventDeadLetterMetricsRow(string EventType, IntegrationEventDeadLetterStatus Status, int Count = 1);

public sealed class InMemoryIntegrationEventDeadLetterStore : IIntegrationEventDeadLetterStore
{
    private readonly Lock syncRoot = new();
    private readonly List<IntegrationEventDeadLetterMessage> messages = [];

    public Task<IntegrationEventDeadLetterMessage> AddAsync(
        IntegrationEventDeadLetterMessage message,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        lock (syncRoot)
        {
            messages.Add(message);
        }

        return Task.FromResult(message);
    }

    public Task<IReadOnlyList<IntegrationEventDeadLetterMessage>> AddRangeAsync(
        IReadOnlyCollection<IntegrationEventDeadLetterMessage> messages,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(messages);
        cancellationToken.ThrowIfCancellationRequested();

        lock (syncRoot)
        {
            this.messages.AddRange(messages);
        }

        return Task.FromResult<IReadOnlyList<IntegrationEventDeadLetterMessage>>(messages.ToArray());
    }

    public Task<IReadOnlyList<IntegrationEventDeadLetterMessage>> ListAsync(
        string? consumerName,
        IntegrationEventDeadLetterStatus? status,
        CancellationToken cancellationToken)
    {
        return ListAsync(new IntegrationEventDeadLetterQuery(consumerName, status, EventType: null), cancellationToken);
    }

    public Task<IReadOnlyList<IntegrationEventDeadLetterMessage>> ListAsync(
        IntegrationEventDeadLetterQuery query,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        ArgumentNullException.ThrowIfNull(query);
        var skip = Math.Max(query.Skip, 0);
        var take = Math.Clamp(query.Take, 1, 500);
        lock (syncRoot)
        {
            return Task.FromResult<IReadOnlyList<IntegrationEventDeadLetterMessage>>(
                messages
                    .Where(message => string.IsNullOrWhiteSpace(query.ConsumerName) || message.ConsumerName == query.ConsumerName)
                    .Where(message => query.Status is null || message.Status == query.Status)
                    .Where(message => string.IsNullOrWhiteSpace(query.EventType) || message.EventType == query.EventType)
                    .Where(message => string.IsNullOrWhiteSpace(query.FailureCode) || message.FailureCode == query.FailureCode)
                    .Where(message => query.DeadLetteredFromUtc is null || message.DeadLetteredAtUtc >= query.DeadLetteredFromUtc)
                    .Where(message => query.DeadLetteredToUtc is null || message.DeadLetteredAtUtc <= query.DeadLetteredToUtc)
                    .OrderBy(message => message.DeadLetteredAtUtc)
                    .Skip(skip)
                    .Take(take)
                    .ToArray());
        }
    }

    public Task<IntegrationEventDeadLetterMetrics> GetMetricsAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (syncRoot)
        {
            return Task.FromResult(IntegrationEventDeadLetterMetrics.FromMessages(messages));
        }
    }

    public Task<IntegrationEventDeadLetterMessage?> GetAsync(
        Guid id,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        lock (syncRoot)
        {
            return Task.FromResult(messages.SingleOrDefault(message => message.Id == id));
        }
    }

    public Task MarkReplayedAsync(
        Guid id,
        DateTimeOffset replayedAtUtc,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        lock (syncRoot)
        {
            var index = messages.FindIndex(message => message.Id == id);
            if (index >= 0)
            {
                messages[index] = messages[index] with
                {
                    Status = IntegrationEventDeadLetterStatus.Replayed,
                    ReplayedAtUtc = replayedAtUtc
                };
            }
        }

        return Task.CompletedTask;
    }

    public Task MarkFailedAsync(
        Guid id,
        string failureCode,
        string failureMessage,
        DateTimeOffset failedAtUtc,
        CancellationToken cancellationToken)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(failureCode);
        ArgumentException.ThrowIfNullOrWhiteSpace(failureMessage);
        cancellationToken.ThrowIfCancellationRequested();

        lock (syncRoot)
        {
            var index = messages.FindIndex(message => message.Id == id);
            if (index >= 0)
            {
                messages[index] = messages[index] with
                {
                    Status = IntegrationEventDeadLetterStatus.Failed,
                    FailureCode = failureCode,
                    FailureMessage = Truncate(failureMessage, 1000),
                    ReplayedAtUtc = failedAtUtc
                };
            }
        }

        return Task.CompletedTask;
    }

    public Task MarkIgnoredAsync(
        Guid id,
        string reason,
        DateTimeOffset ignoredAtUtc,
        CancellationToken cancellationToken)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(reason);
        cancellationToken.ThrowIfCancellationRequested();

        lock (syncRoot)
        {
            var index = messages.FindIndex(message => message.Id == id);
            if (index >= 0)
            {
                messages[index] = messages[index] with
                {
                    Status = IntegrationEventDeadLetterStatus.Ignored,
                    FailureCode = "ignored",
                    FailureMessage = Truncate(reason, 1000),
                    ReplayedAtUtc = ignoredAtUtc
                };
            }
        }

        return Task.CompletedTask;
    }

    private static string Truncate(string value, int maxLength) =>
        value.Length <= maxLength ? value : value[..maxLength];
}
