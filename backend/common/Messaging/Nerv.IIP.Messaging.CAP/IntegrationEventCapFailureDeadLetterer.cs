using System.Text;
using System.Text.Json;
using DotNetCore.CAP;
using DotNetCore.CAP.Messages;
using Microsoft.Extensions.DependencyInjection;
using Nerv.IIP.Contracts.IntegrationEvents;

namespace Nerv.IIP.Messaging.CAP;

public sealed class IntegrationEventCapFailureDeadLetterer(IIntegrationEventDeadLetterStore deadLetterStore)
{
    public const string HandlerRetryExhaustedFailureCode = "handler-retry-exhausted";

    /// <summary>
    /// The transport delivered a message that the typed contract rejected before any handler ran (for example a
    /// wire-contract <see cref="JsonException"/> thrown by a contract converter on read). The original wire body is
    /// preserved verbatim: re-serialising through the same contract is exactly what cannot work for it (#3101).
    /// </summary>
    public const string ContractRejectedFailureCode = "contract-rejected";

    /// <summary>
    /// Wrapper property used when the wire body is not JSON at all; <c>EventJson</c> is stored in a JSON column on
    /// PostgreSQL, so a non-JSON body is kept verbatim as a string inside a JSON object instead of being dropped.
    /// </summary>
    public const string RawBodyPropertyName = "rawBody";

    private const string DataUriBase64Marker = ";base64,";
    private static readonly JsonSerializerOptions SerializerOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };

    public async Task HandleAsync(FailedInfo failedInfo, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(failedInfo);
        if (failedInfo.MessageType != MessageType.Subscribe)
        {
            return;
        }

        var consumerName = ReadHeader(failedInfo.Message, Headers.Group)
            ?? ReadHeader(failedInfo.Message, Headers.MessageName)
            ?? "unknown.consumer";
        var failureMessage = ReadHeader(failedInfo.Message, Headers.Exception)
            ?? "CAP subscriber exhausted retry attempts.";

        if (failedInfo.Message.Value is IIntegrationEventEnvelope typedValue)
        {
            await deadLetterStore.AddAsync(
                IntegrationEventDeadLetterMessage.Create(consumerName, typedValue, HandlerRetryExhaustedFailureCode, failureMessage),
                cancellationToken);
            return;
        }

        var json = ExtractJson(failedInfo.Message.Value);
        if (string.IsNullOrWhiteSpace(json))
        {
            return;
        }

        var eventType = ResolveEventType(ReadHeader(failedInfo.Message, Headers.Type))
            ?? ResolveEventType(ReadHeader(failedInfo.Message, Headers.MessageName));
        JsonException? contractRejection = null;
        if (eventType is not null)
        {
            try
            {
                if (JsonSerializer.Deserialize(json, eventType, SerializerOptions) is IIntegrationEventEnvelope integrationEvent)
                {
                    await deadLetterStore.AddAsync(
                        IntegrationEventDeadLetterMessage.Create(consumerName, integrationEvent, HandlerRetryExhaustedFailureCode, failureMessage),
                        cancellationToken);
                    return;
                }
            }
            catch (JsonException exception)
            {
                contractRejection = exception;
            }
        }

        var eventClrType = eventType?.FullName
            ?? ReadHeader(failedInfo.Message, Headers.Type)
            ?? ReadHeader(failedInfo.Message, Headers.MessageName)
            ?? "unknown";
        await deadLetterStore.AddAsync(
            CreateRawDeadLetter(consumerName, eventClrType, json, contractRejection, failureMessage),
            cancellationToken);
    }

    /// <summary>
    /// Builds a dead letter for a body the typed contract refused: identity columns are read leniently from the raw
    /// JSON (missing ones stay <c>null</c>) and <see cref="IntegrationEventDeadLetterMessage.EventJson"/> is the
    /// original wire body, so replay tooling and operators see exactly what the transport delivered.
    /// </summary>
    private static IntegrationEventDeadLetterMessage CreateRawDeadLetter(
        string consumerName,
        string eventClrType,
        string json,
        JsonException? contractRejection,
        string transportFailureMessage)
    {
        string? eventId = null, eventTypeName = null, sourceService = null, idempotencyKey = null;
        int? eventVersion = null;
        string eventJson;
        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind == JsonValueKind.Object)
            {
                eventId = ReadString(document.RootElement, nameof(IIntegrationEventEnvelope.EventId));
                eventTypeName = ReadString(document.RootElement, nameof(IIntegrationEventEnvelope.EventType));
                sourceService = ReadString(document.RootElement, nameof(IIntegrationEventEnvelope.SourceService));
                idempotencyKey = ReadString(document.RootElement, nameof(IIntegrationEventEnvelope.IdempotencyKey));
                eventVersion = ReadInt32(document.RootElement, nameof(IIntegrationEventEnvelope.EventVersion));
            }

            eventJson = json;
        }
        catch (JsonException)
        {
            // Not JSON at all: keep the body verbatim inside a JSON wrapper so the JSON column still accepts it.
            eventJson = JsonSerializer.Serialize(new Dictionary<string, string> { [RawBodyPropertyName] = json });
        }

        var failureMessage = contractRejection is null
            ? transportFailureMessage
            : $"{contractRejection.Message} ({transportFailureMessage})";
        return new IntegrationEventDeadLetterMessage(
            Guid.CreateVersion7(),
            consumerName,
            eventId,
            eventTypeName,
            eventVersion,
            sourceService,
            idempotencyKey,
            eventClrType,
            eventJson,
            ContractRejectedFailureCode,
            failureMessage,
            IntegrationEventDeadLetterStatus.Pending,
            DateTimeOffset.UtcNow,
            null);
    }

    private static string? ReadString(JsonElement element, string propertyName)
    {
        foreach (var property in element.EnumerateObject())
        {
            if (string.Equals(property.Name, propertyName, StringComparison.OrdinalIgnoreCase))
            {
                return property.Value.ValueKind == JsonValueKind.String ? property.Value.GetString() : property.Value.ToString();
            }
        }

        return null;
    }

    private static int? ReadInt32(JsonElement element, string propertyName)
    {
        foreach (var property in element.EnumerateObject())
        {
            if (string.Equals(property.Name, propertyName, StringComparison.OrdinalIgnoreCase))
            {
                return property.Value.ValueKind == JsonValueKind.Number && property.Value.TryGetInt32(out var value)
                    ? value
                    : null;
            }
        }

        return null;
    }

    private static Type? ResolveEventType(string? eventTypeName)
    {
        if (string.IsNullOrWhiteSpace(eventTypeName))
        {
            return null;
        }

        return AsIntegrationEventEnvelope(Type.GetType(eventTypeName, throwOnError: false))
            ?? AppDomain.CurrentDomain
                .GetAssemblies()
                .SelectMany(GetTypesSafely)
                .Select(type => AsIntegrationEventEnvelope(type))
                .FirstOrDefault(type =>
                    type is not null
                    && (string.Equals(type.FullName, eventTypeName, StringComparison.Ordinal)
                        || string.Equals(type.Name, eventTypeName, StringComparison.Ordinal)));
    }

    private static IEnumerable<Type> GetTypesSafely(System.Reflection.Assembly assembly)
    {
        try
        {
            return assembly.GetTypes();
        }
        catch (System.Reflection.ReflectionTypeLoadException ex)
        {
            return ex.Types.OfType<Type>();
        }
    }

    private static Type? AsIntegrationEventEnvelope(Type? type)
    {
        return type is not null
            && !type.IsAbstract
            && !type.IsInterface
            && typeof(IIntegrationEventEnvelope).IsAssignableFrom(type)
                ? type
                : null;
    }

    /// <summary>
    /// CAP persists a received message whose body could not be bound to the subscriber parameter as a
    /// <c>data:&lt;name&gt;;base64,&lt;payload&gt;</c> string. Decode it so the dead letter carries the wire JSON, not the
    /// storage encoding.
    /// </summary>
    private static string? ExtractJson(object? value)
    {
        return value switch
        {
            null => null,
            string text => DecodeDataUri(text),
            JsonElement element => element.GetRawText(),
            byte[] bytes => Encoding.UTF8.GetString(bytes),
            IIntegrationEventEnvelope envelope => JsonSerializer.Serialize(envelope, envelope.GetType(), SerializerOptions),
            _ => JsonSerializer.Serialize(value, value.GetType(), SerializerOptions)
        };
    }

    private static string DecodeDataUri(string text)
    {
        if (!text.StartsWith("data:", StringComparison.Ordinal))
        {
            return text;
        }

        var marker = text.IndexOf(DataUriBase64Marker, StringComparison.Ordinal);
        if (marker < 0)
        {
            return text;
        }

        try
        {
            return Encoding.UTF8.GetString(Convert.FromBase64String(text[(marker + DataUriBase64Marker.Length)..]));
        }
        catch (FormatException)
        {
            return text;
        }
    }

    private static string? ReadHeader(Message message, string name)
    {
        return message.Headers.TryGetValue(name, out var value) && !string.IsNullOrWhiteSpace(value)
            ? value
            : null;
    }
}

public static class CapDeadLetterOptionsExtensions
{
    public static CapOptions UseIntegrationEventDeadLetterOnFailedThreshold(this CapOptions options)
    {
        ArgumentNullException.ThrowIfNull(options);
        var previous = options.FailedThresholdCallback;
        options.FailedThresholdCallback = failedInfo =>
        {
            previous?.Invoke(failedInfo);
            using var scope = failedInfo.ServiceProvider.CreateScope();
            var deadLetterer = scope.ServiceProvider.GetRequiredService<IntegrationEventCapFailureDeadLetterer>();
            deadLetterer.HandleAsync(failedInfo, CancellationToken.None).GetAwaiter().GetResult();
        };
        return options;
    }
}
