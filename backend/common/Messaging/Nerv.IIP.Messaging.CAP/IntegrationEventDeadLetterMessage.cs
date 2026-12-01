using System.Text.Json;
using Nerv.IIP.Contracts.IntegrationEvents;

namespace Nerv.IIP.Messaging.CAP;

public sealed record IntegrationEventDeadLetterMessage(
    Guid Id,
    string ConsumerName,
    string? EventId,
    string? EventType,
    int? EventVersion,
    string? SourceService,
    string? IdempotencyKey,
    string EventClrType,
    string EventJson,
    string FailureCode,
    string FailureMessage,
    IntegrationEventDeadLetterStatus Status,
    DateTimeOffset DeadLetteredAtUtc,
    DateTimeOffset? ReplayedAtUtc)
{
    public static IntegrationEventDeadLetterMessage Create<TIntegrationEvent>(
        string consumerName,
        TIntegrationEvent integrationEvent,
        string failureCode,
        string failureMessage)
        where TIntegrationEvent : IIntegrationEventEnvelope
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(consumerName);
        ArgumentException.ThrowIfNullOrWhiteSpace(failureCode);
        ArgumentException.ThrowIfNullOrWhiteSpace(failureMessage);

        return new IntegrationEventDeadLetterMessage(
            Guid.CreateVersion7(),
            consumerName,
            integrationEvent.EventId,
            integrationEvent.EventType,
            integrationEvent.EventVersion,
            integrationEvent.SourceService,
            integrationEvent.IdempotencyKey,
            integrationEvent.GetType().FullName ?? typeof(TIntegrationEvent).FullName ?? typeof(TIntegrationEvent).Name,
            SerializeForForensics(integrationEvent),
            failureCode,
            failureMessage,
            IntegrationEventDeadLetterStatus.Pending,
            DateTimeOffset.UtcNow,
            null);
    }

    /// <summary>
    /// Dead letters must be writable for exactly the objects that violate their own contract. Typed serialization
    /// runs the contract converters (type-level and property-level), and converters in this repository validate on
    /// write too, so an envelope that breaks its wire contract would make <see cref="Create{TIntegrationEvent}"/>
    /// itself throw (#3101). Fall back to <see cref="ForensicJson"/>, which walks the object graph with no converter
    /// at all, so nested property converters cannot re-introduce the failure.
    /// </summary>
    private static string SerializeForForensics(IIntegrationEventEnvelope integrationEvent)
    {
        try
        {
            return JsonSerializer.Serialize(integrationEvent, integrationEvent.GetType());
        }
        catch (Exception typedFailure)
        {
            try
            {
                return ForensicJson.Serialize(integrationEvent);
            }
            catch (Exception forensicFailure)
            {
                // 结构性兜底：无论投影因何失败（含 OutOfMemoryException——这里能捕获且必须捕获，
                // 否则"越该进 DLQ 越写不进"原样复现），死信都以只含信封身份列的字面 JSON 写入。
                return ForensicJson.SerializeIdentityOnly(integrationEvent, typedFailure, forensicFailure);
            }
        }
    }
}
