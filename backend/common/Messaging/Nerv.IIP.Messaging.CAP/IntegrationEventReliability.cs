using Nerv.IIP.Contracts.IntegrationEvents;

namespace Nerv.IIP.Messaging.CAP;

public sealed record IntegrationEventConsumerOptions(
    string ConsumerName,
    string ExpectedEventType,
    int SupportedEventVersion)
{
    public IReadOnlyCollection<string> SupportedEventTypes { get; init; } = [ExpectedEventType];
    public bool IgnoreUnsupportedEventTypes { get; init; }

    /// <summary>
    /// Accept an empty <see cref="IIntegrationEventEnvelope.CausationId"/> as a legal value. Wire contracts that
    /// normalise a missing causation to the empty string (Maintenance AssetUnavailable v2) opt in per consumer;
    /// a <c>null</c> or whitespace-only causation is still rejected as a missing envelope field.
    /// </summary>
    public bool AllowEmptyCausationId { get; init; }

    public IntegrationEventConsumerOptions(
        string consumerName,
        IReadOnlyCollection<string> supportedEventTypes,
        int supportedEventVersion)
        : this(
            consumerName,
            supportedEventTypes.FirstOrDefault() ?? throw new ArgumentException("At least one supported event type is required.", nameof(supportedEventTypes)),
            supportedEventVersion)
    {
        SupportedEventTypes = supportedEventTypes
            .Where(eventType => !string.IsNullOrWhiteSpace(eventType))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
        if (SupportedEventTypes.Count == 0)
        {
            throw new ArgumentException("At least one supported event type is required.", nameof(supportedEventTypes));
        }
    }
}

public sealed record IntegrationEventEnvelopeValidationResult(
    bool IsValid,
    string FailureCode,
    string Message)
{
    public static readonly IntegrationEventEnvelopeValidationResult Valid = new(
        true,
        string.Empty,
        string.Empty);

    public static IntegrationEventEnvelopeValidationResult Invalid(string failureCode, string message)
    {
        return new IntegrationEventEnvelopeValidationResult(false, failureCode, message);
    }
}

public sealed class IntegrationEventEnvelopeValidator
{
    public const string MissingEnvelopeFailureCode = "missing-envelope";
    public const string MissingEnvelopeFieldFailureCode = "missing-envelope-field";
    public const string MissingPayloadFailureCode = "missing-payload";
    public const string UnexpectedEventTypeFailureCode = "unexpected-event-type";
    public const string UnsupportedVersionFailureCode = "unsupported-version";

    /// <summary>
    /// 信封字段超过 <see cref="IntegrationEventEnvelopeFieldBudget"/> 时的失败码（#3360）。
    /// 走这条码的事件**落死信、可重放**，而不是在 inbox 落库时抛 22001 逃逸成 poison。
    /// </summary>
    public const string OversizedEnvelopeFieldFailureCode = "oversized-envelope-field";

    public IntegrationEventEnvelopeValidationResult Validate<TIntegrationEvent>(
        TIntegrationEvent integrationEvent,
        IntegrationEventConsumerOptions options)
        where TIntegrationEvent : IIntegrationEventEnvelope
    {
        ArgumentNullException.ThrowIfNull(options);

        if (integrationEvent is null)
        {
            return IntegrationEventEnvelopeValidationResult.Invalid(
                MissingEnvelopeFailureCode,
                "Integration event envelope is required.");
        }

        foreach (var (fieldName, value) in GetRequiredStringFields(integrationEvent))
        {
            if (options.AllowEmptyCausationId &&
                fieldName == nameof(IIntegrationEventEnvelope.CausationId) &&
                value is { Length: 0 })
            {
                continue;
            }

            if (string.IsNullOrWhiteSpace(value))
            {
                return IntegrationEventEnvelopeValidationResult.Invalid(
                    MissingEnvelopeFieldFailureCode,
                    $"Integration event envelope field '{fieldName}' is required.");
            }
        }

        // 长度闸单独一轮：先把「字段缺失」判完，再判「字段超界」，
        // 这样同一条事件同时缺一个字段又超另一个字段时，诊断恒定报缺失（更靠前的因）。
        foreach (var (fieldName, value) in GetRequiredStringFields(integrationEvent))
        {
            if (value is null ||
                !IntegrationEventEnvelopeFieldBudget.ByFieldName.TryGetValue(fieldName, out var maxLength) ||
                value.Length <= maxLength)
            {
                continue;
            }

            return IntegrationEventEnvelopeValidationResult.Invalid(
                OversizedEnvelopeFieldFailureCode,
                $"Integration event envelope field '{fieldName}' is {value.Length} characters, "
                + $"which exceeds the platform inbox column budget of {maxLength}.");
        }

        if (integrationEvent.OccurredAtUtc == default)
        {
            return IntegrationEventEnvelopeValidationResult.Invalid(
                MissingEnvelopeFieldFailureCode,
                "Integration event envelope field 'OccurredAtUtc' is required.");
        }

        if (integrationEvent.PayloadObject is null)
        {
            return IntegrationEventEnvelopeValidationResult.Invalid(
                MissingPayloadFailureCode,
                "Integration event payload is required.");
        }

        if (!options.SupportedEventTypes.Contains(integrationEvent.EventType, StringComparer.Ordinal))
        {
            return IntegrationEventEnvelopeValidationResult.Invalid(
                UnexpectedEventTypeFailureCode,
                $"Integration event type '{integrationEvent.EventType}' is not supported by consumer '{options.ConsumerName}'.");
        }

        if (integrationEvent.EventVersion <= 0)
        {
            return IntegrationEventEnvelopeValidationResult.Invalid(
                MissingEnvelopeFieldFailureCode,
                "Integration event envelope field 'EventVersion' is required.");
        }

        if (integrationEvent.EventVersion != options.SupportedEventVersion)
        {
            return IntegrationEventEnvelopeValidationResult.Invalid(
                UnsupportedVersionFailureCode,
                $"Integration event version '{integrationEvent.EventVersion}' is not supported by consumer '{options.ConsumerName}'.");
        }

        return IntegrationEventEnvelopeValidationResult.Valid;
    }

    private static (string FieldName, string? Value)[] GetRequiredStringFields(IIntegrationEventEnvelope integrationEvent) =>
    [
        (nameof(IIntegrationEventEnvelope.EventId), integrationEvent.EventId),
        (nameof(IIntegrationEventEnvelope.EventType), integrationEvent.EventType),
        (nameof(IIntegrationEventEnvelope.SourceService), integrationEvent.SourceService),
        (nameof(IIntegrationEventEnvelope.CorrelationId), integrationEvent.CorrelationId),
        (nameof(IIntegrationEventEnvelope.CausationId), integrationEvent.CausationId),
        (nameof(IIntegrationEventEnvelope.OrganizationId), integrationEvent.OrganizationId),
        (nameof(IIntegrationEventEnvelope.EnvironmentId), integrationEvent.EnvironmentId),
        (nameof(IIntegrationEventEnvelope.Actor), integrationEvent.Actor),
        (nameof(IIntegrationEventEnvelope.IdempotencyKey), integrationEvent.IdempotencyKey)
    ];
}

public sealed class IntegrationEventConsumerGuard<TIntegrationEvent>(
    IntegrationEventEnvelopeValidator validator,
    IIntegrationEventDeadLetterStore deadLetterStore,
    IntegrationEventConsumerOptions options)
    where TIntegrationEvent : IIntegrationEventEnvelope
{
    public async Task HandleAsync(
        TIntegrationEvent integrationEvent,
        Func<TIntegrationEvent, CancellationToken, Task> handler,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(handler);

        if (ShouldIgnoreUnsupportedEventType(integrationEvent))
        {
            return;
        }

        var validation = validator.Validate(integrationEvent, options);
        if (!validation.IsValid)
        {
            await deadLetterStore.AddAsync(
                IntegrationEventDeadLetterMessage.Create(
                    options.ConsumerName,
                    integrationEvent,
                    validation.FailureCode,
                    validation.Message),
                cancellationToken);
            return;
        }

        await handler(integrationEvent, cancellationToken);
    }

    private bool ShouldIgnoreUnsupportedEventType(TIntegrationEvent integrationEvent)
    {
        return options.IgnoreUnsupportedEventTypes
            && integrationEvent is not null
            && !string.IsNullOrWhiteSpace(integrationEvent.EventType)
            && !options.SupportedEventTypes.Contains(integrationEvent.EventType, StringComparer.Ordinal);
    }
}
